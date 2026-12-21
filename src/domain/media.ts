import type { Guidance } from '../types';

/**
 * Classroom media state logic (pure, unit-tested; shared by app + tests).
 * Live media activates only when BOTH a LiveKit URL and the token-issuing
 * backend are configured; otherwise the classroom is a local preview and
 * text/pictures/voice notes keep working. Texting is always allowed.
 */
export type MediaMode = 'live' | 'preview';
export type MediaStatus = 'preview' | 'connecting' | 'live' | 'error';

export interface MediaConfig { mode: MediaMode; livekitUrl?: string; apiUrl?: string; reason: string }

export function mediaConfig(env: Record<string, string | undefined>): MediaConfig {
  const livekitUrl = env.EXPO_PUBLIC_LIVEKIT_URL?.trim() || undefined;
  const apiUrl = env.EXPO_PUBLIC_API_URL?.trim() || undefined;
  if (livekitUrl && apiUrl)
    return { mode: 'live', livekitUrl, apiUrl, reason: 'LiveKit URL + token backend configured' };
  return {
    mode: 'preview', livekitUrl, apiUrl,
    reason: !livekitUrl && !apiUrl
      ? 'Set EXPO_PUBLIC_LIVEKIT_URL and EXPO_PUBLIC_API_URL to enable live media'
      : !livekitUrl ? 'Set EXPO_PUBLIC_LIVEKIT_URL to enable live media'
      : 'Set EXPO_PUBLIC_API_URL (token backend) to enable live media',
  };
}

export interface PublishPlan {
  publishAudio: boolean;
  publishVideo: boolean;
  canPublishData: true; // texting/pictures always allowed for joined members
}

/** What this participant should publish, given host controls + guidance. */
export function publishPlan(opts: {
  isHost: boolean;
  guidance: Guidance;
  attendeeAvAllowed: boolean;
  micOn: boolean;
  camOn: boolean;
}): PublishPlan {
  const avAllowed = opts.isHost || opts.attendeeAvAllowed;
  return {
    // Host leads by voice unless step-instructions only; attendees speak
    // only when host allows AV and their own mic toggle is on.
    publishAudio: avAllowed && opts.micOn && (opts.isHost ? opts.guidance !== 'steps' : true),
    // Video only for video-guidance series (audio-first keeps costs tiny),
    // host stage first; attendees optional when allowed.
    publishVideo: avAllowed && opts.camOn && opts.guidance === 'video',
    canPublishData: true,
  };
}

/** Auto check-in fires once, when the session starts and user is present. */
export function shouldAutoCheckin(opts: {
  started: boolean; present: boolean; alreadyCheckedIn: boolean;
}): boolean {
  return opts.started && opts.present && !opts.alreadyCheckedIn;
}

export interface PresenceLike { identity: string; name?: string; isHost?: boolean; isLocal?: boolean }

/** Host first (stage), then local user, then everyone else by name. */
export function sortParticipants<T extends PresenceLike>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    Number(!!b.isHost) - Number(!!a.isHost)
    || Number(!!b.isLocal) - Number(!!a.isLocal)
    || (a.name ?? a.identity).localeCompare(b.name ?? b.identity));
}

export function parseRoleMetadata(metadata?: string): 'host' | 'attendee' | undefined {
  if (!metadata) return undefined;
  try {
    const role = JSON.parse(metadata)?.role;
    return role === 'host' || role === 'attendee' ? role : undefined;
  } catch { return undefined; }
}
