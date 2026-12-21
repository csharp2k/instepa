import type { TimeMode } from '../types';

export interface SeriesRule {
  startDate: string; // YYYY-MM-DD, first session date (host-local for live, viewer-local for local)
  timeLabel: string; // "6:00 PM" or "18:00"
  minutes: number;
  days: number;
  mode: TimeMode;
  hostTimezone: string; // IANA
}
export interface SessionInstant {
  day: number; // 1-based
  startsAtUtc: string; // ISO
  endsAtUtc: string;
  viewerLocalLabel: string;
}

export function parseTimeLabel(label: string): { hour: number; minute: number } {
  const m = label.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) throw new Error(`Bad time label: ${label}`);
  let hour = Number(m[1]); const minute = Number(m[2] ?? 0);
  const ap = m[3]?.toUpperCase();
  if (ap === 'PM' && hour < 12) hour += 12;
  if (ap === 'AM' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) throw new Error(`Bad time label: ${label}`);
  return { hour, minute };
}

/** Offset (ms) of `tz` at instant `date`: localWallClockAsUtc - utc. */
function tzOffsetMs(tz: string, date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** UTC instant for a wall-clock date/time in an IANA timezone (DST-aware). */
export function zonedTimeToUtc(dateISO: string, timeLabel: string, tz: string): Date {
  const [y, mo, d] = dateISO.split('-').map(Number);
  const { hour, minute } = parseTimeLabel(timeLabel);
  let utc = Date.UTC(y, mo - 1, d, hour, minute);
  // Two passes settle DST transitions.
  for (let i = 0; i < 2; i++) utc = Date.UTC(y, mo - 1, d, hour, minute) - tzOffsetMs(tz, new Date(utc));
  return new Date(utc);
}

export function addDaysISO(dateISO: string, days: number): string {
  const [y, mo, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d + days)).toISOString().slice(0, 10);
}

export function formatInTimezone(date: Date, tz: string, locale = 'en-US'): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: tz, weekday: 'short', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(date);
}

/**
 * Materialize sessions in UTC.
 * - live ("Live together"): one global instant per day, anchored to host tz;
 *   every viewer sees it converted to their tz.
 * - local ("In your time"): same wall-clock time in each viewer's tz,
 *   so instants differ per viewer; pass viewerTimezone.
 */
export function materializeSessions(rule: SeriesRule, viewerTimezone = rule.hostTimezone): SessionInstant[] {
  const anchorTz = rule.mode === 'live' ? rule.hostTimezone : viewerTimezone;
  return Array.from({ length: rule.days }, (_, i) => {
    const start = zonedTimeToUtc(addDaysISO(rule.startDate, i), rule.timeLabel, anchorTz);
    const end = new Date(start.getTime() + rule.minutes * 60_000);
    return {
      day: i + 1,
      startsAtUtc: start.toISOString(),
      endsAtUtc: end.toISOString(),
      viewerLocalLabel: formatInTimezone(start, viewerTimezone),
    };
  });
}

export function nextSession(sessions: SessionInstant[], now = new Date()): SessionInstant | undefined {
  return sessions.find(s => new Date(s.endsAtUtc) > now);
}
