import { describe, expect, it } from 'vitest';
import { ACTIVITIES } from '../src/data';
import { activityCategory, rankActivities, searchActivities } from '../src/domain/discovery';
import { formatCountdown, sessionLifecycle, sessionTimesForToday } from '../src/domain/lifecycle';
import { hostProfile } from '../src/domain/hosts';
import { formatDuration, validateAttachment } from '../src/domain/attachments';
import { planLocalReminders } from '../src/domain/reminders';
import { createApp } from '../server/app';
import { Store } from '../server/store';

const byId = (id: string) => ACTIVITIES.find(a => a.id === id)!;

describe('search & discovery', () => {
  it('categorizes sample series', () => {
    expect(activityCategory(byId('med'))).toBe('meditation');
    expect(activityCategory(byId('jog'))).toBe('jogging');
    expect(activityCategory(byId('noscroll'))).toBe('noscroll');
    expect(activityCategory(byId('read'))).toBe('reading');
  });
  it('searches title, host and cross-language keywords', () => {
    expect(searchActivities(ACTIVITIES, 'june').map(a => a.id)).toContain('med');
    expect(searchActivities(ACTIVITIES, 'meditación').map(a => a.id)).toContain('med');
    expect(searchActivities(ACTIVITIES, '', 'jogging').every(a => activityCategory(a) === 'jogging')).toBe(true);
    expect(searchActivities(ACTIVITIES, 'zzzz')).toEqual([]);
  });
  it('ranks by likes, attendees and starting soon', () => {
    expect(rankActivities(ACTIVITIES, 'likes')[0].likes).toBeGreaterThanOrEqual(rankActivities(ACTIVITIES, 'likes')[1].likes);
    expect(rankActivities(ACTIVITIES, 'attendees')[0].attendees).toBeGreaterThanOrEqual(rankActivities(ACTIVITIES, 'attendees')[1].attendees);
    const soon = rankActivities([byId('jog'), byId('med')], 'soon', new Date('2026-12-21T17:50:00'));
    expect(soon[0].id).toBe('jog'); // 6 PM beats tomorrow 7 AM at 5:50 PM local
  });
});

describe('session lifecycle', () => {
  const a = { ...byId('jog'), currentDay: 7, days: 7, doneDays: 6 };
  const startsAt = new Date('2026-12-21T18:00:00Z');
  const endsAt = new Date('2026-12-21T18:15:00Z');
  const at = (iso: string, extra = {}) => sessionLifecycle({ activity: a, now: new Date(iso), startsAt, endsAt, hostPresent: true, ...extra });
  it('walks lobby -> checkin -> live -> grace -> ended/missed', () => {
    expect(at('2026-12-21T17:00:00Z').state).toBe('upcoming');
    expect(at('2026-12-21T17:45:00Z').state).toBe('lobby');
    expect(at('2026-12-21T17:56:00Z').state).toBe('checkin-open');
    expect(at('2026-12-21T18:05:00Z').state).toBe('live');
    expect(at('2026-12-21T18:17:00Z').state).toBe('late-grace');
    expect(at('2026-12-21T18:30:00Z', { checkedIn: true }).state).toBe('series-complete');
    expect(at('2026-12-21T18:30:00Z').state).toBe('missed');
  });
  it('host no-show falls back to self-led', () => {
    expect(sessionLifecycle({ activity: a, now: new Date('2026-12-21T18:06:00Z'), startsAt, endsAt, hostPresent: false }).state).toBe('host-no-show');
  });
  it('countdown + today times in timezone', () => {
    expect(formatCountdown(65_000)).toBe('1:05');
    expect(formatCountdown(3_661_000)).toBe('1:01:01');
    const t = sessionTimesForToday(byId('jog'), 'America/Vancouver', new Date('2026-12-21T12:00:00Z'));
    expect(t.endsAt.getTime() - t.startsAt.getTime()).toBe(15 * 60_000);
  });
});

describe('host profile, attachments, reminders', () => {
  it('aggregates a host', () => {
    const profile = hostProfile(ACTIVITIES, 'june', [])!;
    expect(profile.name).toBe('June K.');
    expect(profile.paidMember).toBe(true);
    expect(profile.series.map(x => x.id)).toContain('med');
    expect(hostProfile(ACTIVITIES, 'ai-fr')!.isAi).toBe(true);
    expect(hostProfile(ACTIVITIES, 'nobody')).toBeUndefined();
  });
  it('validates attachments and formats duration', () => {
    expect(formatDuration(65_000)).toBe('1:05');
    expect(validateAttachment('picture', { uri: 'file://x.jpg', fileSize: 100 }).ok).toBe(true);
    expect(validateAttachment('picture', { uri: 'file://x.jpg', fileSize: 99_000_000 }).ok).toBe(false);
    expect(validateAttachment('voice', { uri: 'file://x.m4a', durationMs: 8_000 }).ok).toBe(true);
    expect(validateAttachment('voice', {}).ok).toBe(false);
  });
  it('plans T-10 attendee / T-15 host local reminders', () => {
    const plans = planLocalReminders({
      activities: ACTIVITIES, joined: new Set(['jog']), timezone: 'America/Vancouver',
      now: new Date('2026-12-21T00:00:00Z'), enabled: true,
    });
    expect(plans.some(p => p.activityId === 'jog' && p.minutesBefore === 10)).toBe(true);
    expect(plans.some(p => p.activityId === 'pages' && p.minutesBefore === 15)).toBe(true); // mine
    expect(planLocalReminders({ activities: ACTIVITIES, joined: new Set(), timezone: 'UTC', enabled: false })).toEqual([]);
  });
});

describe('backend search/host/attachment routes', () => {
  async function call(method: string, path: string, body?: unknown) {
    const server = createApp(new Store());
    await new Promise<void>(r => server.listen(0, r));
    const port = (server.address() as any).port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        method, headers: { 'content-type': 'application/json', 'x-user-id': 'me' },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: await res.json().catch(() => ({})) };
    } finally { server.close(); }
  }
  it('GET /activities?q=&category=&sort=', async () => {
    const r = await call('GET', '/activities?q=june&sort=likes');
    expect(r.status).toBe(200);
    expect(r.body.activities.map((a: any) => a.id)).toContain('med');
  });
  it('GET /hosts/:id', async () => {
    const r = await call('GET', '/hosts/june');
    expect(r.status).toBe(200);
    expect(r.body.host.name).toBe('June K.');
    expect((await call('GET', '/hosts/nobody')).status).toBe(404);
  });
  it('room picture attachment metadata accepted, oversized rejected', async () => {
    // seed: 'me' is joined to med
    const ok = await call('POST', '/series/med/room/messages', {
      text: 'Picture', kind: 'picture',
      attachment: { uri: 'file://x.jpg', mimeType: 'image/jpeg', width: 100, height: 100, fileSize: 1000 },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.attachment.width).toBe(100);
    const big = await call('POST', '/series/med/room/messages', {
      text: 'Picture', kind: 'picture',
      attachment: { uri: 'file://x.jpg', fileSize: 99_000_000 },
    });
    expect(big.status).toBe(413);
  });
});
