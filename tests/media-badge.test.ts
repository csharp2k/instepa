import { describe, expect, it } from 'vitest';
import { mediaConfig, parseRoleMetadata, publishPlan, shouldAutoCheckin, sortParticipants } from '../src/domain/media';
import { ACTIVITIES } from '../src/data';
import { BADGE_SIZES, badgeShareUrl, generateBadgePng, generateBadgeSvg, qrSvg, wrapTitle } from '../server/badge-image';
import { Store } from '../server/store';
import { adminToken, issueClassroomToken, livekitRoomService, roomName } from '../server/livekit-token';

const med = ACTIVITIES.find(a => a.id === 'med')!;
const pngSize = (buf: Buffer) => ({ magic: buf.subarray(1, 4).toString(), width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

describe('media config + publish plan', () => {
  it('live only when LiveKit URL and token backend both set', () => {
    expect(mediaConfig({}).mode).toBe('preview');
    expect(mediaConfig({ EXPO_PUBLIC_LIVEKIT_URL: 'wss://x' }).mode).toBe('preview');
    expect(mediaConfig({ EXPO_PUBLIC_API_URL: 'http://localhost:8787' }).mode).toBe('preview');
    expect(mediaConfig({ EXPO_PUBLIC_LIVEKIT_URL: 'wss://x', EXPO_PUBLIC_API_URL: 'http://localhost:8787' }).mode).toBe('live');
  });
  it('host publishes per guidance; attendee AV toggle gates publish, data always', () => {
    expect(publishPlan({ isHost: true, guidance: 'video', attendeeAvAllowed: false, micOn: true, camOn: true }))
      .toEqual({ publishAudio: true, publishVideo: true, canPublishData: true });
    expect(publishPlan({ isHost: false, guidance: 'video', attendeeAvAllowed: false, micOn: true, camOn: true }))
      .toEqual({ publishAudio: false, publishVideo: false, canPublishData: true });
    // audio guidance = audio-first, no video even with camera on
    expect(publishPlan({ isHost: true, guidance: 'audio', attendeeAvAllowed: true, micOn: true, camOn: true }).publishVideo).toBe(false);
    expect(publishPlan({ isHost: false, guidance: 'audio', attendeeAvAllowed: true, micOn: false, camOn: true }).publishAudio).toBe(false);
  });
  it('auto check-in once at start; participants host-first; role metadata', () => {
    expect(shouldAutoCheckin({ started: true, present: true, alreadyCheckedIn: false })).toBe(true);
    expect(shouldAutoCheckin({ started: true, present: true, alreadyCheckedIn: true })).toBe(false);
    expect(shouldAutoCheckin({ started: false, present: true, alreadyCheckedIn: false })).toBe(false);
    const sorted = sortParticipants([
      { identity: 'b', name: 'Ben' }, { identity: 'h', name: 'Host', isHost: true }, { identity: 'me', name: 'Me', isLocal: true },
    ]);
    expect(sorted.map(x => x.identity)).toEqual(['h', 'me', 'b']);
    expect(parseRoleMetadata('{"role":"host"}')).toBe('host');
    expect(parseRoleMetadata('nope')).toBeUndefined();
  });
});

describe('badge images', () => {
  it('square + story PNG are real PNGs at full size', () => {
    const square = generateBadgePng(med, [1,2,3,4,5,6,7,8,9,10,11], 12, { format: 'square' });
    expect(pngSize(square)).toEqual({ magic: 'PNG', ...BADGE_SIZES.square });
    const story = generateBadgePng(med, [1,2,3], 4, { format: 'story' });
    expect(pngSize(story)).toEqual({ magic: 'PNG', ...BADGE_SIZES.story });
  });
  it('SVG carries headline, medallion, dots, brand, date and real QR', () => {
    const svg = generateBadgeSvg(med, [1,2,3,4,5,6], 7, { date: new Date('2026-12-21T00:00:00Z') });
    expect(svg).toContain('Wow, I achieved 6 of 15!');
    expect(svg).toContain('6/15');
    expect(svg).toContain('Instepa. Get in step with your people');
    expect(svg).toContain('2026-12-21');
    expect(svg).toContain('instepa.app/a/med');
    expect((svg.match(/<rect/g) ?? []).length).toBeGreaterThan(100); // QR modules
    expect(qrSvg(badgeShareUrl(med), 0, 0, 100)).toContain('<rect');
    expect(wrapTitle(med.title).length).toBeLessThanOrEqual(2);
  });
});

describe('LiveKit grants from server room controls', () => {
  const decode = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  it('attendee AV off in store removes publish sources, keeps data + role metadata', () => {
    const store = new Store();
    store.roomControls.set('med', { attendeeAvAllowed: false });
    const r = issueClassroomToken(store, { userId: 'me', activityId: 'med', sessionDay: 12 }, { LIVEKIT_URL: 'wss://example.livekit.cloud' });
    expect(r.url).toBe('wss://example.livekit.cloud');
    expect(r.room).toBe(roomName('med', 12));
    expect(r.attendeeAvAllowed).toBe(false);
    const claims = decode(r.token);
    expect(claims.video.canPublish).toBe(false);
    expect(claims.video.canPublishSources).toEqual([]);
    expect(claims.video.canPublishData).toBe(true);
    expect(JSON.parse(claims.metadata).role).toBe('attendee');
  });
  it('host token has roomAdmin even when attendee AV is off', () => {
    const store = new Store();
    store.roomControls.set('pages', { attendeeAvAllowed: false });
    const claims = decode(issueClassroomToken(store, { userId: 'me', activityId: 'pages' }, {}).token);
    expect(claims.video.roomAdmin).toBe(true);
    expect(claims.video.canPublishSources).toContain('screen_share');
    expect(decode(adminToken('instepa-pages-day1', {})).video.roomAdmin).toBe(true);
  });
  it('room service is a graceful no-op without LIVEKIT_URL, calls Twirp with it', async () => {
    expect((await livekitRoomService('MutePublishedTrack', { room: 'r' }, {})).applied).toBe(false);
    let seen = '';
    const fakeFetch = async (url: any, init: any) => { seen = `${url} ${init.headers.authorization.slice(0, 7)}`; return { ok: true } as Response; };
    const r = await livekitRoomService('MutePublishedTrack', { room: 'r', identity: 'a', track_sid: 't', muted: true },
      { LIVEKIT_URL: 'wss://example.livekit.cloud' }, fakeFetch as any);
    expect(r.applied).toBe(true);
    expect(seen).toContain('https://example.livekit.cloud/twirp/livekit.RoomService/MutePublishedTrack Bearer');
  });
});
