import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app';
import { BadgeCache, badgeCacheKey } from '../server/badge-cache';
import { Store } from '../server/store';
import { ACTIVITIES } from '../src/data';
import {
  aiStarterSeries, copilotSuggest, duplicateActivity, guidanceForDay, hostQueue,
  isAiActivity, languageGaps, makeEvent, makeReport, nextSeriesSuggestion,
  normalizeGuidancePlan, routineStats, seriesFunnel, sharePostCopy, spamCheck,
  visibleAfterBlocks,
} from '../src/domain';

describe('spam screening', () => {
  it('blocks links, repetition, rate, shouting, empty; allows normal', () => {
    expect(spamCheck('hi www.a.com www.b.com www.c.com').reason).toBe('links');
    expect(spamCheck('same', [{ text: 'Same', at: Date.now() }]).reason).toBe('repetition');
    const recent = Array.from({ length: 5 }, (_, i) => ({ text: `m${i}`, at: Date.now() - i * 1000 }));
    expect(spamCheck('another', recent).reason).toBe('rate');
    expect(spamCheck('BUY NOW THIS IS THE BEST OFFER EVER TODAY!!!').reason).toBe('shouting');
    expect(spamCheck('  ').reason).toBe('empty');
    expect(spamCheck('Day 3, feeling great! See instepa.app').ok).toBe(true);
  });
  it('blocks hide content; host queue only own open reports', () => {
    const items = [{ from: 'Ana', authorId: 'ana' }, { from: 'Ben', authorId: 'ben' }];
    expect(visibleAfterBlocks(items, ['ana']).map(i => i.from)).toEqual(['Ben']);
    const reports = [
      makeReport({ reporterId: 'x', targetKind: 'discussion_post', targetId: 'p1', activityId: 'pages', reason: 'spam' }),
      makeReport({ reporterId: 'x', targetKind: 'activity', targetId: 'med', activityId: 'med', reason: 'other' }),
    ];
    expect(hostQueue(reports, ['pages'])).toHaveLength(1);
  });
});

describe('analytics funnel math', () => {
  const ev = [
    ...['u1', 'u2', 'u3', 'u4'].map(u => makeEvent('join', u, 'med')),
    ...['u1', 'u2', 'u3'].map(u => makeEvent('day1_checkin', u, 'med', 1)),
    makeEvent('session_checkin', 'u1', 'med', 2),
    ...['u1', 'u2'].map(u => makeEvent('series_completion', u, 'med', 15)),
    makeEvent('badge_share', 'u1', 'med', 15),
    makeEvent('repeat_join', 'u1', 'med'),
    makeEvent('join', 'u9', 'other'),
  ];
  it('unique-user funnel + rates', () => {
    const f = seriesFunnel(ev, 'med');
    expect(f.joins).toBe(5); // 4 joins + 1 repeat (unique per kind)
    expect(f.day1).toBe(3); expect(f.completions).toBe(2); expect(f.badgeShares).toBe(1);
    expect(f.day1Rate).toBe(60); expect(f.completionRate).toBe(40);
  });
  it('routine stats for Me', () => {
    const st = routineStats([...ev, makeEvent('host_create', 'u1', 'mine')], 'u1');
    expect(st.joins).toBe(2); expect(st.completions).toBe(1); expect(st.hosted).toBe(1);
  });
});

describe('AI starter hosts + co-pilot', () => {
  it('starter series are labelled AI, free, cover all 6 languages', () => {
    const starters = aiStarterSeries();
    expect(starters.every(a => a.aiHost && isAiActivity(a) && a.price === 0)).toBe(true);
    expect(new Set(starters.map(a => a.language)).size).toBe(6);
    expect(ACTIVITIES.some(a => isAiActivity(a))).toBe(true);
    expect(languageGaps(ACTIVITIES, ['fr', 'ar', 'en'])).toEqual(['fr', 'ar']);
  });
  it('copilot + share copy in activity language + next series', () => {
    const sug = copilotSuggest('15 min Meditation for 15 days with me', 15, 15, 'calm mornings');
    expect(sug.title).toContain('calm mornings'); expect(sug.color).toBeTruthy(); expect(sug.emoji).toBe('🧘');
    const fr = aiStarterSeries().find(a => a.language === 'fr')!;
    expect(sharePostCopy(fr)).toContain('Rejoignez-moi');
    expect(sharePostCopy(fr)).toContain('instepa.app/a/');
    const med = ACTIVITIES.find(a => a.id === 'med')!;
    expect(nextSeriesSuggestion(med).days).toBe(30);
  });
});

describe('per-day guidance + duplicate', () => {
  it('normalize fills days, guidanceForDay picks today, duplicate carries plan', () => {
    const med = { ...ACTIVITIES.find(a => a.id === 'med')!,
      guidancePlan: [{ day: 1, title: 'Arrive', instructions: 'Breathe', mediaUrl: 'https://x.test/a.mp3' }] };
    const plan = normalizeGuidancePlan(med.guidancePlan, med.days, med.instructions);
    expect(plan).toHaveLength(15); expect(plan[0].title).toBe('Arrive'); expect(plan[1].instructions).toBe(med.instructions);
    expect(guidanceForDay({ ...med, currentDay: 1 }).mediaUrl).toContain('a.mp3');
    const copy = duplicateActivity(med, 'med2');
    expect(copy.id).toBe('med2'); expect(copy.attendees).toBe(0);
    expect(copy.guidancePlan).toHaveLength(15); expect(copy.guidancePlan![0].title).toBe('Arrive');
  });
});

describe('badge render cache', () => {
  it('key stable, second render is a hit, params change the key', () => {
    const med = ACTIVITIES.find(a => a.id === 'med')!;
    const cache = new BadgeCache(undefined);
    const first = cache.get(med, [1, 2, 3], 3, 'square', 'svg');
    const second = cache.get(med, [3, 2, 1], 3, 'square', 'svg');
    expect(first.hit).toBe(false); expect(second.hit).toBe(true);
    expect(second.etag).toBe(first.etag); expect(second.body.equals(first.body)).toBe(true);
    expect(badgeCacheKey(med, [1, 2], 2, 'square', 'svg')).not.toBe(badgeCacheKey(med, [1, 2, 3], 3, 'square', 'svg'));
    expect(cache.hits).toBe(1); expect(cache.misses).toBe(1);
  });
});

describe('moderation/analytics/guidance API', () => {
  let base = ''; let server: ReturnType<typeof createApp>;
  beforeAll(async () => {
    server = createApp(new Store());
    await new Promise<void>(r => server.listen(0, r));
    base = `http://localhost:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());
  const call = async (path: string, init?: RequestInit, user = 'me') => {
    const res = await fetch(`${base}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-user-id': user } });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => ({})) };
  };
  const post = (path: string, body: unknown, user = 'me') =>
    call(path, { method: 'POST', body: JSON.stringify(body) }, user);

  it('spam discussion post rejected 422; normal post ok', async () => {
    const spam = await post('/series/med/discussion', { text: 'win www.a.com www.b.com www.c.com' }, 'spammer');
    expect(spam.status).toBe(422); expect(spam.body.reason).toBe('links');
    expect((await post('/series/med/discussion', { text: 'hello all' }, 'spammer')).status).toBe(201);
  });
  it('report + block hides content; host queue + remove', async () => {
    const rep = await post('/moderation/report', { targetKind: 'discussion_post', targetId: 'p2', activityId: 'pages', reason: 'spam' }, 'ana');
    expect(rep.status).toBe(201);
    const queue = await call('/moderation/queue'); // me hosts pages
    expect(queue.body.reports.some((r: any) => r.targetId === 'p2')).toBe(true);
    await post('/moderation/block', { blockedId: 'ana' });
    const disc = await call('/series/med/discussion');
    expect(disc.body.posts.some((x: any) => x.authorId === 'ana')).toBe(false);
    // host of pages removes a post there; non-host cannot
    await post('/series/pages/discussion', { text: 'pages hello' }, 'ana');
    const pagesPosts = (await call('/series/pages/discussion', undefined, 'ana')).body.posts;
    const target = pagesPosts[pagesPosts.length - 1];
    expect((await post('/series/pages/moderation/remove', { itemId: target.id }, 'ana')).status).toBe(403);
    expect((await post('/series/pages/moderation/remove', { itemId: target.id })).status).toBe(200);
    const after = (await call('/series/pages/discussion', undefined, 'ana')).body.posts;
    expect(after.some((x: any) => x.id === target.id)).toBe(false);
  });
  it('analytics events + summary funnel; guidance edit host-only; duplicate carries plan', async () => {
    expect((await post('/analytics/events', { kind: 'badge_share', activityId: 'pages', day: 9 })).status).toBe(201);
    expect((await post('/analytics/events', { kind: 'nope' })).status).toBe(400);
    const summary = await call('/analytics/summary?activityId=pages');
    expect(summary.body.funnel.badgeShares).toBe(1);
    const plan = [{ day: 1, title: 'Arrive', instructions: 'Write', mediaUrl: 'https://x.test/v' }];
    expect((await post('/series/pages/guidance', { guidancePlan: plan }, 'ana')).status).toBe(403);
    const saved = await post('/series/pages/guidance', { guidancePlan: plan });
    expect(saved.body.guidancePlan).toHaveLength(30);
    expect(saved.body.guidancePlan[0].title).toBe('Arrive');
    const dup = await post('/series/pages/duplicate', {});
    expect(dup.status).toBe(201); expect(dup.body.guidancePlan[0].title).toBe('Arrive');
    expect(dup.body.attendees).toBe(0);
  });
  it('badge endpoint serves cache headers + etag 304', async () => {
    const res = await fetch(`${base}/series/med/badge.svg?format=square`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-badge-cache')).toBeTruthy();
    expect(res.headers.get('cache-control')).toContain('immutable');
    const etag = res.headers.get('etag')!;
    const res2 = await fetch(`${base}/series/med/badge.svg?format=square`, { headers: { 'if-none-match': etag } });
    expect(res2.status).toBe(304);
  });
});
