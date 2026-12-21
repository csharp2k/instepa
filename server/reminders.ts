import { materializeSessions } from '../src/domain/schedule';
import type { Store } from './store';

/**
 * Reminder logic — real scheduling math, delivery stubbed.
 * T-15 host heads-up, T-10 attendee reminder, localized, viewer timezone.
 * Production delivery: Expo Notifications (APNs/FCM) + email fallback.
 * Anti-addiction rule: reminders pull people TO the routine only.
 */
const STRINGS: Record<string, (title: string, mins: number) => string> = {
  en: (t, m) => `Your routine starts in ${m} min: ${t}. Phone down, show up.`,
  es: (t, m) => `Tu rutina empieza en ${m} min: ${t}.`,
  zh: (t, m) => `你的日常活动 ${m} 分钟后开始：${t}。`,
  ja: (t, m) => `ルーティンは${m}分後に始まります：${t}。`,
  fr: (t, m) => `Ta routine commence dans ${m} min : ${t}.`,
  ar: (t, m) => `يبدأ روتينك بعد ${m} دقيقة: ${t}.`,
};

export interface DueReminder { userId: string; activityId: string; kind: 'host' | 'attendee'; message: string; startsAtUtc: string }

export function dueReminders(store: Store, now = new Date(), windowMinutes = 1): DueReminder[] {
  const out: DueReminder[] = [];
  for (const a of store.activities) {
    if (a.finished) continue;
    for (const e of store.enrollments.filter(x => x.activityId === a.id && x.status === 'joined')) {
      const user = store.users.get(e.userId);
      const tz = user?.timezone ?? 'America/Vancouver';
      const sessions = materializeSessions(
        { startDate: now.toISOString().slice(0, 10), timeLabel: a.timeLabel, minutes: a.minutes, days: 1, mode: a.mode, hostTimezone: 'America/Vancouver' },
        tz,
      );
      const start = new Date(sessions[0].startsAtUtc).getTime();
      const minsUntil = (start - now.getTime()) / 60_000;
      const isHost = store.isHost(a.id, e.userId);
      const target = isHost ? 15 : 10;
      if (minsUntil <= target && minsUntil > target - windowMinutes) {
        const fmt = STRINGS[user?.lang ?? 'en'] ?? STRINGS.en;
        out.push({ userId: e.userId, activityId: a.id, kind: isHost ? 'host' : 'attendee', message: fmt(a.title, target), startsAtUtc: sessions[0].startsAtUtc });
      }
    }
  }
  return out;
}

export async function runReminderSweep(store: Store): Promise<{ sent: number; reminders: DueReminder[] }> {
  const reminders = dueReminders(store);
  // TODO(account): send via Expo Push / email. Local dev just returns them.
  return { sent: reminders.length, reminders };
}
