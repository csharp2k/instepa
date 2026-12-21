import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { badgeProgress, validateSeriesPricing } from '../src/domain/rules';
import { materializeSessions } from '../src/domain/schedule';
import type { Activity } from '../src/types';
import { generateBadgePng, generateBadgeSvg, type BadgeFormat } from './badge-image';
import { issueClassroomToken, livekitRoomService, roomName } from './livekit-token';
import { dueReminders } from './reminders';
import { activityLandingHtml, hostLandingHtml } from './landing';
import { Store } from './store';
import { handleStripeWebhook, refundOnExit } from './stripe-webhook';

/**
 * Local backend API — no external services. In-memory store.
 * Auth stub: `x-user-id` header (default "me"); production = Supabase Auth JWT.
 * Run: npm run server   (PORT env, default 8787)
 */
export function createApp(store = new Store()) {
  return createServer(async (req, res) => {
    try { await route(store, req, res); }
    catch (err: any) { send(res, err.status ?? 500, { error: err.message ?? 'Internal error' }); }
  });
}

async function route(store: Store, req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  const method = req.method ?? 'GET';
  const userId = (req.headers['x-user-id'] as string) || 'me';
  if (!store.users.has(userId)) store.users.set(userId, { id: userId, name: userId, membership: 'free', lang: 'en', timezone: 'America/Vancouver' });
  const body = method === 'POST' ? await readBody(req) : '';
  const json = body ? safeJson(body) : {};

  if (method === 'GET' && path === '/health') return send(res, 200, { ok: true, service: 'instepa-local' });

  if (method === 'POST' && path === '/auth/local') {
    const user = store.users.get(userId)!;
    if (json.name) user.name = json.name;
    if (json.lang) user.lang = json.lang;
    if (json.timezone) user.timezone = json.timezone;
    return send(res, 200, { user, token: `local-${userId}` }); // stub token; prod = Supabase Auth
  }

  if (method === 'GET' && path === '/activities') return send(res, 200, { activities: store.activities });

  if (method === 'POST' && path === '/series') {
    const user = store.users.get(userId)!;
    const check = validateSeriesPricing(Number(json.price ?? 0), user.membership);
    if (!check.ok) return send(res, 403, { error: check.reason });
    const a: Activity = {
      id: json.id || `s${Date.now()}`, title: json.title, host: user.name, hostId: userId,
      emoji: json.emoji ?? '🌿', color: json.color ?? '#FFE9B8', minutes: json.minutes ?? 15,
      days: json.days ?? 7, timeLabel: json.timeLabel ?? '6:00 PM', mode: json.mode ?? 'local',
      language: json.language ?? 'en', price: Number(json.price ?? 0), firstFree: !!json.firstFree,
      guidance: json.guidance ?? 'audio', attendees: 0, likes: 0,
      description: json.description ?? '', instructions: json.instructions ?? '',
      mine: userId === 'me', doneDays: 0, currentDay: 1,
    };
    store.activities.unshift(a);
    const sessions = materializeSessions(
      { startDate: json.startDate ?? new Date().toISOString().slice(0, 10), timeLabel: a.timeLabel, minutes: a.minutes, days: a.days, mode: a.mode, hostTimezone: user.timezone },
      user.timezone,
    );
    return send(res, 201, { ...a, sessions });
  }

  if (method === 'POST' && path === '/enrollments') {
    const a = mustActivity(store, json.activityId);
    let e = store.enrollment(a.id, userId);
    if (!e) {
      e = { activityId: a.id, userId, status: 'joined',
        paymentStatus: a.price === 0 ? 'free' : a.firstFree ? 'trial_first_free' : 'paid' };
      store.enrollments.push(e);
    } else e.status = 'joined';
    return send(res, 200, { enrollment: e });
  }

  if (method === 'POST' && path === '/enrollments/exit') {
    const a = mustActivity(store, json.activityId);
    const refund = refundOnExit(store, a.id, userId);
    const e = store.enrollment(a.id, userId);
    if (e) e.status = 'exited';
    // Badge retained: check-in days are never deleted on Exit.
    return send(res, 200, { refund, badgeRetained: true, checkinDays: store.checkinDays(a.id, userId) });
  }

  if (method === 'POST' && path === '/checkins') {
    const a = mustActivity(store, json.activityId);
    if (!store.canEnterClassroom(a.id, userId)) return send(res, 403, { error: 'Join first' });
    const day = Number(json.day ?? a.currentDay ?? 1);
    if (!store.checkins.some(c => c.activityId === a.id && c.userId === userId && c.day === day))
      store.checkins.push({ activityId: a.id, userId, day, at: new Date().toISOString() });
    return send(res, 200, { progress: badgeProgress(store.checkinDays(a.id, userId), a.days, a.currentDay ?? day) });
  }

  const disc = path.match(/^\/series\/([^/]+)\/discussion$/);
  if (disc) {
    const a = mustActivity(store, disc[1]);
    if (method === 'GET') return send(res, 200, { posts: store.discussion.get(a.id) ?? [] });
    if (method === 'POST') { // open to everyone, joined or not
      const post = { id: `p${Date.now()}`, from: store.users.get(userId)!.name, text: String(json.text ?? ''), likes: 0, host: store.isHost(a.id, userId) };
      store.discussion.set(a.id, [...(store.discussion.get(a.id) ?? []), post]);
      return send(res, 201, post);
    }
  }

  const room = path.match(/^\/series\/([^/]+)\/room\/messages$/);
  if (room) {
    const a = mustActivity(store, room[1]);
    if (!store.canEnterClassroom(a.id, userId))
      return send(res, 403, { error: 'Classroom is for joined attendees and the host' });
    if (method === 'GET') return send(res, 200, { messages: store.roomMessages.get(a.id) ?? [] });
    if (method === 'POST') { // texting/pictures/voice always allowed for members
      const msg = { id: `c${Date.now()}`, from: store.users.get(userId)!.name, text: String(json.text ?? ''), kind: json.kind ?? 'text' };
      store.roomMessages.set(a.id, [...(store.roomMessages.get(a.id) ?? []), msg]);
      return send(res, 201, msg);
    }
  }

  if (method === 'POST' && path === '/livekit/token') {
    return send(res, 200, issueClassroomToken(store, {
      userId, activityId: json.activityId, sessionDay: json.sessionDay,
    }));
  }

  // Host-only: enable/disable attendee audio/video. Stored server-side so
  // new tokens carry the right grants; also pushed to the live room when
  // a real LiveKit server is configured. Texting stays always allowed.
  if (method === 'POST' && path === '/livekit/attendee-av') {
    const a = mustActivity(store, json.activityId);
    if (!store.isHost(a.id, userId)) return send(res, 403, { error: 'Only the host can change attendee audio/video' });
    const attendeeAvAllowed = json.attendeeAvAllowed !== false;
    store.roomControls.set(a.id, { attendeeAvAllowed });
    let live: unknown = { applied: false, reason: 'no participant identity supplied' };
    if (json.identity) {
      live = await livekitRoomService('UpdateParticipant', {
        room: roomName(a.id, Number(json.sessionDay ?? a.currentDay ?? 1)),
        identity: String(json.identity),
        permission: {
          can_subscribe: true, can_publish_data: true,
          can_publish: attendeeAvAllowed,
          can_publish_sources: attendeeAvAllowed ? ['camera', 'microphone'] : [],
        },
      }).catch((e: any) => ({ applied: false, reason: e.message }));
    }
    return send(res, 200, { attendeeAvAllowed, live });
  }

  // Host-only: mute/unmute one attendee's published track in the live room.
  if (method === 'POST' && path === '/livekit/mute') {
    const a = mustActivity(store, json.activityId);
    if (!store.isHost(a.id, userId)) return send(res, 403, { error: 'Only the host can mute attendees' });
    const live = await livekitRoomService('MutePublishedTrack', {
      room: roomName(a.id, Number(json.sessionDay ?? a.currentDay ?? 1)),
      identity: String(json.identity ?? ''), track_sid: String(json.trackSid ?? ''),
      muted: json.muted !== false,
    }).catch((e: any) => ({ applied: false, reason: e.message }));
    return send(res, 200, { live });
  }

  if (method === 'POST' && path === '/stripe/webhook') {
    return send(res, 200, await handleStripeWebhook(store, body, (req.headers['stripe-signature'] as string) ?? ''));
  }

  if (method === 'GET' && path === '/reminders/due') return send(res, 200, { reminders: dueReminders(store) });

  // Alias: /badge.png?activityId=med&format=square|story (& /badge.svg)
  if (method === 'GET' && (path === '/badge.png' || path === '/badge.svg')) {
    const a = mustActivity(store, url.searchParams.get('activityId') ?? '');
    const format: BadgeFormat = url.searchParams.get('format') === 'story' ? 'story' : 'square';
    const day = Number(url.searchParams.get('day') ?? a.currentDay ?? 1);
    const days = store.checkinDays(a.id, userId);
    if (path.endsWith('.png')) {
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' });
      return res.end(generateBadgePng(a, days, day, { format }));
    }
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    return res.end(generateBadgeSvg(a, days, day, { format }));
  }

  const badge = path.match(/^\/series\/([^/]+)\/badge\.(svg|png)$/);
  if (method === 'GET' && badge) {
    const a = mustActivity(store, badge[1]);
    const format: BadgeFormat = url.searchParams.get('format') === 'story' ? 'story' : 'square';
    const day = Number(url.searchParams.get('day') ?? a.currentDay ?? 1);
    const days = store.checkinDays(a.id, userId);
    if (badge[2] === 'png') {
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' });
      return res.end(generateBadgePng(a, days, day, { format }));
    }
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    return res.end(generateBadgeSvg(a, days, day, { format }));
  }


  // Share landing pages (rich preview for social/email + deep-link CTA).
  const landing = path.match(/^\/a\/([^/]+)$/);
  if (method === 'GET' && landing) {
    const a = mustActivity(store, decodeURIComponent(landing[1]));
    const origin = process.env.INSTEPA_WEB_URL || `http://${req.headers.host ?? 'localhost:8787'}`;
    const badgeDay = Number(url.searchParams.get('badge') ?? 0) || undefined;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' });
    return res.end(activityLandingHtml(a, { origin, badgeDay }));
  }
  const hostPage = path.match(/^\/host\/([^/]+)$/);
  if (method === 'GET' && hostPage) {
    const hostId = decodeURIComponent(hostPage[1]);
    const acts = store.activities.filter(x => x.hostId === hostId);
    if (!acts.length) return send(res, 404, { error: 'Host not found' });
    const origin = process.env.INSTEPA_WEB_URL || `http://${req.headers.host ?? 'localhost:8787'}`;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' });
    return res.end(hostLandingHtml(hostId, acts[0].host, acts, { origin }));
  }

  return send(res, 404, { error: `No route ${method} ${path}` });
}

function mustActivity(store: Store, id: string): Activity {
  const a = store.activity(id);
  if (!a) throw Object.assign(new Error('Activity not found'), { status: 404 });
  return a;
}
function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
}
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise(resolve => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => resolve(b)); });
}
function safeJson(s: string) { try { return JSON.parse(s); } catch { return {}; } }
