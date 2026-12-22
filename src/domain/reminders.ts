import type { Activity } from '../types';
import { addDaysISO, zonedTimeToUtc } from './schedule';
import { dateISOInTimezone } from './lifecycle';

export interface LocalReminderPlan {
  identifier: string; activityId: string; kind: 'host' | 'attendee';
  title: string; triggerAt: Date; startsAt: Date; minutesBefore: number;
}

/** Next occurrences (today + tomorrow) so local notifications stay fresh without a push server. */
export function planLocalReminders(opts: {
  activities: Activity[]; joined: Set<string>; timezone: string; now?: Date; enabled: boolean;
}): LocalReminderPlan[] {
  if (!opts.enabled) return [];
  const now = opts.now ?? new Date();
  const out: LocalReminderPlan[] = [];
  for (const a of opts.activities) {
    const isHost = !!a.mine;
    if (!isHost && !opts.joined.has(a.id)) continue;
    if (a.finished) continue;
    const minutesBefore = isHost ? 15 : 10;
    for (let offset = 0; offset <= 1; offset++) {
      const date = addDaysISO(dateISOInTimezone(now, opts.timezone), offset);
      const startsAt = zonedTimeToUtc(date, a.timeLabel, opts.timezone);
      const triggerAt = new Date(startsAt.getTime() - minutesBefore * 60_000);
      if (triggerAt <= now) continue;
      out.push({
        identifier: `instepa-${a.id}-${date}-${isHost ? 'host' : 'attendee'}`,
        activityId: a.id, kind: isHost ? 'host' : 'attendee', title: a.title,
        triggerAt, startsAt, minutesBefore,
      });
    }
  }
  return out.sort((x, y) => x.triggerAt.getTime() - y.triggerAt.getTime());
}
