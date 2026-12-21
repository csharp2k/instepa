import { createHmac } from 'node:crypto';
import type { Store } from './store';

/**
 * LiveKit token issuance — real JWT logic, local test secret.
 * Production: set LIVEKIT_API_KEY / LIVEKIT_API_SECRET / LIVEKIT_URL from a
 * LiveKit Cloud project (or self-hosted server); token format is the same
 * HS256 JWT LiveKit expects (iss=api key, sub=identity, video grants).
 * Rule: tokens ONLY for joined attendees or the host; grants server-enforced.
 */
export interface TokenRequest { userId: string; activityId: string; sessionDay?: number; attendeeAvAllowed?: boolean }
export interface TokenResult { token: string; room: string; url: string; role: 'host' | 'attendee' }

const b64url = (input: string | Buffer) =>
  Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

export function signJwt(payload: Record<string, unknown>, secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function issueClassroomToken(store: Store, req: TokenRequest, env: Record<string, string | undefined> = process.env): TokenResult {
  const activity = store.activity(req.activityId);
  if (!activity) throw Object.assign(new Error('Activity not found'), { status: 404 });
  const host = store.isHost(req.activityId, req.userId);
  if (!host && !store.isJoined(req.activityId, req.userId))
    throw Object.assign(new Error('Join this activity first — classroom is for joined attendees and the host'), { status: 403 });

  const room = `instepa-${req.activityId}-day${req.sessionDay ?? activity.currentDay ?? 1}`;
  const avAllowed = host || req.attendeeAvAllowed !== false;
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({
    iss: env.LIVEKIT_API_KEY || 'devkey',
    sub: req.userId,
    name: store.users.get(req.userId)?.name ?? req.userId,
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
  return { token, room, url: env.LIVEKIT_URL || 'ws://localhost:7880', role: host ? 'host' : 'attendee' };
}
