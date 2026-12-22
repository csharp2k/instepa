import type { Activity } from '../types';
import { addDaysISO, zonedTimeToUtc } from './schedule';

export type LifecycleState = 'upcoming' | 'lobby' | 'checkin-open' | 'live' | 'late-grace' | 'host-no-show' | 'ended' | 'missed' | 'series-complete';
export interface Lifecycle {
  state: LifecycleState;
  startsAt: Date; endsAt: Date;
  msUntilStart: number; msUntilEnd: number;
  canCheckIn: boolean; isLive: boolean; isEnded: boolean;
  day: number; days: number; nextDay?: number; seriesComplete: boolean;
}

export const LOBBY_OPEN_MS = 30 * 60_000;
export const CHECKIN_OPEN_MS = 5 * 60_000;
export const LATE_GRACE_MS = 5 * 60_000;
export const HOST_NO_SHOW_MS = 5 * 60_000;

export function dateISOInTimezone(now: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Today's occurrence for sample/local series; production materializes UTC sessions server-side. */
export function sessionTimesForToday(a: Activity, timezone: string, now = new Date()): { startsAt: Date; endsAt: Date } {
  const startsAt = zonedTimeToUtc(dateISOInTimezone(now, timezone), a.timeLabel, timezone);
  return { startsAt, endsAt: new Date(startsAt.getTime() + a.minutes * 60_000) };
}

export function sessionLifecycle(opts: {
  activity: Activity; now?: Date; startsAt: Date; endsAt: Date;
  checkedIn?: boolean; hostPresent?: boolean; manuallyStarted?: boolean; manuallyEnded?: boolean;
}): Lifecycle {
  const now = opts.now ?? new Date();
  const day = Math.min(opts.activity.currentDay ?? 1, opts.activity.days);
  const done = opts.activity.doneDays ?? 0;
  const seriesComplete = !!opts.activity.finished || done >= opts.activity.days || (day >= opts.activity.days && !!opts.checkedIn && (opts.manuallyEnded || now >= opts.endsAt));
  const msUntilStart = opts.startsAt.getTime() - now.getTime();
  const msUntilEnd = opts.endsAt.getTime() - now.getTime();
  let state: LifecycleState;
  if (seriesComplete && (opts.manuallyEnded || now >= opts.endsAt || opts.activity.finished)) state = 'series-complete';
  else if (opts.manuallyEnded || now.getTime() > opts.endsAt.getTime() + LATE_GRACE_MS) state = opts.checkedIn ? 'ended' : 'missed';
  else if (now > opts.endsAt) state = 'late-grace';
  else if (opts.manuallyStarted || now >= opts.startsAt) {
    state = !opts.hostPresent && !opts.activity.mine && now.getTime() >= opts.startsAt.getTime() + HOST_NO_SHOW_MS && !opts.manuallyStarted
      ? 'host-no-show' : 'live';
  } else if (msUntilStart <= CHECKIN_OPEN_MS) state = 'checkin-open';
  else if (msUntilStart <= LOBBY_OPEN_MS) state = 'lobby';
  else state = 'upcoming';
  return {
    state, startsAt: opts.startsAt, endsAt: opts.endsAt, msUntilStart, msUntilEnd,
    canCheckIn: ['checkin-open', 'live', 'late-grace', 'host-no-show'].includes(state),
    isLive: ['live', 'late-grace', 'host-no-show'].includes(state),
    isEnded: ['ended', 'missed', 'series-complete'].includes(state),
    day, days: opts.activity.days, nextDay: day < opts.activity.days ? day + 1 : undefined, seriesComplete,
  };
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(Math.abs(ms) / 1000));
  const h = Math.floor(totalSec / 3600), m = Math.floor((totalSec % 3600) / 60), sec = totalSec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

export function nextSessionDateISO(a: Activity, timezone: string, now = new Date()): string {
  const today = dateISOInTimezone(now, timezone);
  return (a.currentDay ?? 1) < a.days ? addDaysISO(today, 1) : today;
}
