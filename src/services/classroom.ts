/**
 * Classroom media client: talks to the local backend (server/) for LiveKit
 * tokens, host AV control, room messages and auto check-in. Every call is
 * best-effort — when no backend is configured the app stays in local
 * preview and nothing here is required for the UI to work.
 */
export interface ClassroomToken {
  token: string; room: string; url: string;
  role: 'host' | 'attendee'; attendeeAvAllowed: boolean;
}

const apiUrl = () => process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');

async function post(path: string, body: unknown): Promise<any | undefined> {
  const base = apiUrl();
  if (!base) return undefined;
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'me' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return res.json();
}

export async function fetchClassroomToken(activityId: string, sessionDay?: number): Promise<ClassroomToken> {
  const data = await post('/livekit/token', { activityId, sessionDay });
  if (!data?.token) throw new Error('No token backend configured');
  // App env URL wins (phone-reachable), backend URL is the fallback.
  return { ...data, url: process.env.EXPO_PUBLIC_LIVEKIT_URL || data.url };
}

export async function setAttendeeAv(activityId: string, attendeeAvAllowed: boolean, identity?: string) {
  return post('/livekit/attendee-av', { activityId, attendeeAvAllowed, identity }).catch(() => undefined);
}

export async function muteAttendee(activityId: string, identity: string, trackSid: string, muted = true) {
  return post('/livekit/mute', { activityId, identity, trackSid, muted }).catch(() => undefined);
}

export async function autoCheckin(activityId: string, day: number) {
  return post('/checkins', { activityId, day }).catch(() => undefined);
}

export async function postRoomMessage(activityId: string, text: string, kind: 'text' | 'picture' | 'voice', attachment?: import('../types').Attachment) {
  return post(`/series/${activityId}/room/messages`, { text, kind, attachment }).catch(() => undefined);
}

export function badgePngUrl(activityId: string, format: 'square' | 'story' = 'square', day?: number): string | undefined {
  const base = apiUrl();
  if (!base) return undefined;
  return `${base}/series/${activityId}/badge.png?format=${format}${day ? `&day=${day}` : ''}`;
}
