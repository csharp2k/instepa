/** Local analytics — no third-party SDK. Events stay on device / local backend. */
export type AnalyticsEventKind =
  | 'join' | 'day1_checkin' | 'session_checkin' | 'series_completion'
  | 'badge_share' | 'repeat_join' | 'host_create' | 'membership_intent';
export interface AnalyticsEvent {
  id: string; kind: AnalyticsEventKind; userId: string; activityId?: string;
  day?: number; at: string;
}
export const ANALYTICS_KINDS: AnalyticsEventKind[] = [
  'join', 'day1_checkin', 'session_checkin', 'series_completion',
  'badge_share', 'repeat_join', 'host_create', 'membership_intent',
];
export function makeEvent(kind: AnalyticsEventKind, userId: string, activityId?: string, day?: number, now = new Date()): AnalyticsEvent {
  return { id: `e${now.getTime()}${Math.floor(Math.random() * 1e5)}`, kind, userId, activityId, day, at: now.toISOString() };
}
const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
const users = (evts: AnalyticsEvent[], kind: AnalyticsEventKind) =>
  new Set(evts.filter(e => e.kind === kind).map(e => e.userId)).size;

export interface Funnel {
  joins: number; day1: number; checkins: number; completions: number;
  badgeShares: number; repeatJoins: number;
  day1Rate: number; completionRate: number; badgeShareRate: number; repeatRate: number;
}
/** Per-series funnel from raw events (unique users per step where it matters). */
export function seriesFunnel(events: AnalyticsEvent[], activityId: string): Funnel {
  const ev = events.filter(e => e.activityId === activityId);
  const joins = users(ev, 'join') + users(ev, 'repeat_join');
  const day1 = users(ev, 'day1_checkin');
  const completions = users(ev, 'series_completion');
  const badgeShares = ev.filter(e => e.kind === 'badge_share').length;
  const repeatJoins = users(ev, 'repeat_join');
  return {
    joins, day1, checkins: ev.filter(e => e.kind === 'session_checkin').length,
    completions, badgeShares, repeatJoins,
    day1Rate: pct(day1, joins), completionRate: pct(completions, joins),
    badgeShareRate: pct(badgeShares, completions || joins), repeatRate: pct(repeatJoins, completions || joins),
  };
}

export interface RoutineStats {
  joins: number; checkins: number; completions: number; badgeShares: number; hosted: number;
}
/** Own routine stats for Me. */
export function routineStats(events: AnalyticsEvent[], userId: string): RoutineStats {
  const ev = events.filter(e => e.userId === userId);
  const count = (k: AnalyticsEventKind) => ev.filter(e => e.kind === k).length;
  return {
    joins: count('join') + count('repeat_join'),
    checkins: count('session_checkin') + count('day1_checkin'),
    completions: count('series_completion'), badgeShares: count('badge_share'),
    hosted: count('host_create'),
  };
}

export function aggregate(events: AnalyticsEvent[]) {
  const byKind = Object.fromEntries(ANALYTICS_KINDS.map(k => [k, events.filter(e => e.kind === k).length])) as Record<AnalyticsEventKind, number>;
  const activityIds = [...new Set(events.map(e => e.activityId).filter(Boolean))] as string[];
  return { total: events.length, byKind, funnels: Object.fromEntries(activityIds.map(id => [id, seriesFunnel(events, id)])) };
}
