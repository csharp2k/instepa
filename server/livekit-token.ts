import { createHmac } from 'node:crypto';
import type { Store } from './store';

/**
 * LiveKit token issuance + room admin — real JWT logic, local test secret.
 * Production: set LIVEKIT_API_KEY / LIVEKIT_API_SECRET / LIVEKIT_URL from a
 * LiveKit Cloud project (or self-hosted server); token format is the same
 * HS256 JWT LiveKit expects (iss=api key, sub=identity, video grants).
 * Rules: tokens ONLY for joined attendees or the host; attendee AV is read
 * from server-side room controls (set by the host), never trusted from the
 * attendee's request; texting/data always allowed for members.
 */
export interface TokenRequest { userId: string; activityId: string; sessionDay?: number }
export interface TokenResult {
  token: string; room: string; url: string; role: 'host' | 'attendee';
  attendeeAvAllowed: boolean;
}

const b64url = (input: string | Buffer) =>
  Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

export function signJwt(payload: Record<string, unknown>, secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function roomName(activityId: string, sessionDay: number): string {
  return `instepa-${activityId}-day${sessionDay}`;
}

export function issueClassroomToken(store: Store, req: TokenRequest, env: Record<string, string | undefined> = process.env): TokenResult {
  const activity = store.activity(req.activityId);
  if (!activity) throw Object.assign(new Error('Activity not found'), { status: 404 });
  const host = store.isHost(req.activityId, req.userId);
  if (!host && !store.isJoined(req.activityId, req.userId))
    throw Object.assign(new Error('Join this activity first — classroom is for joined attendees and the host'), { status: 403 });

  const room = roomName(req.activityId, req.sessionDay ?? activity.currentDay ?? 1);
  const attendeeAvAllowed = store.roomControls.get(req.activityId)?.attendeeAvAllowed ?? true;
  const avAllowed = host || attendeeAvAllowed;
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({
    iss: env.LIVEKIT_API_KEY || 'devkey',
    sub: req.userId,
    name: store.users.get(req.userId)?.name ?? req.userId,
    metadata: JSON.stringify({ role: host ? 'host' : 'attendee', activityId: req.activityId }),
    nbf: now, exp: now + 2 * 60 * 60,
    video: {
      room, roomJoin: true,
      canPublish: avAllowed,
      canPublishSources: host ? ['camera', 'microphone', 'screen_share'] : avAllowed ? ['camera', 'microphone'] : [],
      canSubscribe: true,
      canPublishData: true, // texting/pictures always allowed for members
      roomAdmin: host,      // host can mute/remove, toggle attendee AV
    },
  }, env.LIVEKIT_API_SECRET || 'dev-secret-change-me');
  return { token, room, url: env.LIVEKIT_URL || 'ws://localhost:7880', role: host ? 'host' : 'attendee', attendeeAvAllowed };
}

/** Short-lived roomAdmin JWT for LiveKit RoomService (Twirp) calls. */
export function adminToken(room: string, env: Record<string, string | undefined> = process.env): string {
  const now = Math.floor(Date.now() / 1000);
  return signJwt({
    iss: env.LIVEKIT_API_KEY || 'devkey', sub: 'instepa-server',
    nbf: now, exp: now + 5 * 60,
    video: { room, roomAdmin: true },
  }, env.LIVEKIT_API_SECRET || 'dev-secret-change-me');
}

function livekitHttpBase(env: Record<string, string | undefined>): string | undefined {
  const url = env.LIVEKIT_URL?.trim();
  if (!url) return undefined;
  return url.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:').replace(/\/$/, '');
}

type FetchFn = typeof fetch;

/**
 * Host moderation against a real LiveKit server: mute/unmute a published
 * track, or update a participant's publish permission (AV toggle takes
 * effect immediately, not just on next token). Without LIVEKIT_URL this
 * returns { applied: false } so local preview keeps working.
 */
export async function livekitRoomService(
  method: 'MutePublishedTrack' | 'UpdateParticipant',
  payload: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  fetchFn: FetchFn = fetch,
): Promise<{ applied: boolean; reason?: string }> {
  const base = livekitHttpBase(env);
  if (!base) return { applied: false, reason: 'LIVEKIT_URL not configured (local preview)' };
  const room = String(payload.room ?? '');
  const res = await fetchFn(`${base}/twirp/livekit.RoomService/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken(room, env)}` },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw Object.assign(new Error(`LiveKit ${method} failed: ${res.status}`), { status: 502 });
  return { applied: true };
}
