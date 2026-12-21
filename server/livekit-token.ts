// LiveKit token issuance — STUB. TODO(account): create LiveKit Cloud project,
// set LIVEKIT_API_KEY / LIVEKIT_API_SECRET / LIVEKIT_URL, install livekit-server-sdk.
// Rule (audit fix): tokens are issued ONLY to joined attendees or the host,
// with grants enforced server-side. Texting/pictures stay in our DB (always allowed).
export interface TokenRequest { userId: string; seriesId: string; sessionId: string; }
export interface TokenResult { token: string; room: string; url: string; role: 'host' | 'attendee'; }

export async function issueClassroomToken(_req: TokenRequest): Promise<TokenResult> {
  // TODO: 1) look up series/session; 2) verify enrollment.status='joined' OR host;
  //       3) AccessToken grants: roomJoin, canPublish, canPublishSources
  //          (host: camera+mic+screen, roomAdmin; attendee: mic/camera per host toggle),
  //          canPublishData; 4) on join webhook -> insert checkin (server time).
  throw new Error('TODO: LiveKit account/keys not configured yet');
}
