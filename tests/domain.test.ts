import { describe, expect, it } from 'vitest';
import {
  badgeProgress, canChargeAttendees, checkinWindow, earningsHelper,
  exitRefund, materializeSessions, parseTimeLabel, validateSeriesPricing, zonedTimeToUtc,
} from '../src/domain';

describe('scheduling: Live together vs In your time', () => {
  const rule = { startDate: '2026-12-21', timeLabel: '6:00 PM', minutes: 15, days: 7, hostTimezone: 'America/Vancouver' } as const;
  it('live: one global instant, converted per viewer', () => {
    const van = materializeSessions({ ...rule, mode: 'live' }, 'America/Vancouver');
    const tokyo = materializeSessions({ ...rule, mode: 'live' }, 'Asia/Tokyo');
    expect(van[0].startsAtUtc).toBe(tokyo[0].startsAtUtc);
    expect(van[0].startsAtUtc).toBe('2026-12-22T01:00:00.000Z'); // 6PM America/Vancouver (UTC-7, permanent DST from 2026)
    expect(tokyo[0].viewerLocalLabel).toContain('10:00');
    expect(van).toHaveLength(7);
    expect(van[6].day).toBe(7);
  });
  it('local: same wall-clock everywhere, different instants', () => {
    const van = materializeSessions({ ...rule, mode: 'local' }, 'America/Vancouver');
    const tokyo = materializeSessions({ ...rule, mode: 'local' }, 'Asia/Tokyo');
    expect(van[0].startsAtUtc).not.toBe(tokyo[0].startsAtUtc);
    expect(tokyo[0].startsAtUtc).toBe('2026-12-21T09:00:00.000Z'); // 6PM JST
  });
  it('DST: Vancouver offset changes with date, never hard-coded', () => {
    expect(zonedTimeToUtc('2026-01-15', '6:00 PM', 'America/Vancouver').toISOString()).toBe('2026-01-16T02:00:00.000Z'); // PST -8
    expect(zonedTimeToUtc('2026-07-15', '6:00 PM', 'America/Vancouver').toISOString()).toBe('2026-07-16T01:00:00.000Z'); // PDT -7
  });
  it('parses time labels', () => {
    expect(parseTimeLabel('6:00 PM')).toEqual({ hour: 18, minute: 0 });
    expect(parseTimeLabel('7:30 AM')).toEqual({ hour: 7, minute: 30 });
    expect(parseTimeLabel('12:00 AM')).toEqual({ hour: 0, minute: 0 });
  });
});

describe('join/exit refund rule', () => {
  it('full refund before session 2', () => {
    expect(exitRefund({ price: 14.99, days: 15, sessionsStarted: 0, paid: true }).refund).toBe(14.99);
    expect(exitRefund({ price: 14.99, days: 15, sessionsStarted: 1, paid: true }).rule).toBe('full');
  });
  it('pro-rata after session 2', () => {
    const r = exitRefund({ price: 15, days: 15, sessionsStarted: 5, paid: true });
    expect(r.rule).toBe('pro-rata'); expect(r.refund).toBe(10);
  });
  it('no refund when unpaid (first-class-free) or finished; badge always retained', () => {
    expect(exitRefund({ price: 14.99, days: 15, sessionsStarted: 1, paid: false }).refund).toBe(0);
    const done = exitRefund({ price: 14.99, days: 15, sessionsStarted: 15, paid: true });
    expect(done.refund).toBe(0); expect(done.badgeRetained).toBe(true);
    expect(exitRefund({ price: 0, days: 7, sessionsStarted: 3, paid: false }).rule).toBe('free');
  });
});

describe('per-day check-in + badge progress (truthful)', () => {
  it('missed day 2, attended day 6 is not conflated', () => {
    const p = badgeProgress([1, 3, 4, 5, 6], 7, 7);
    expect(p.earnedCount).toBe(5);
    expect(p.statuses).toEqual(['earned', 'missed', 'earned', 'earned', 'earned', 'earned', 'today']);
    expect(p.headline).toBe('Wow, I achieved 5 of 7!');
  });
  it('check-in window with grace', () => {
    const s = '2026-12-21T02:00:00Z', e = '2026-12-21T02:15:00Z';
    expect(checkinWindow(s, e, new Date('2026-12-21T01:50:00Z'))).toBe('too-early');
    expect(checkinWindow(s, e, new Date('2026-12-21T02:05:00Z'))).toBe('open');
    expect(checkinWindow(s, e, new Date('2026-12-21T02:30:00Z'))).toBe('closed');
  });
});

describe('earnings + membership gating', () => {
  it('Maya example: 50 x $14.99 - $14.99 = $734.51', () => {
    const e = earningsHelper(50, 14.99, 15);
    expect(e.gross).toBe(749.5); expect(e.take).toBe(734.51);
  });
  it('charging requires paid membership', () => {
    expect(canChargeAttendees('free')).toBe(false);
    expect(canChargeAttendees('monthly')).toBe(true);
    expect(validateSeriesPricing(14.99, 'free').ok).toBe(false);
    expect(validateSeriesPricing(0, 'free').ok).toBe(true);
    expect(validateSeriesPricing(14.99, 'yearly').ok).toBe(true);
  });
});
