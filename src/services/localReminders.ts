import { Platform } from 'react-native';
import type { LocalReminderPlan } from '../domain/reminders';

/**
 * On-device local notifications only — no push server, no Expo push token.
 * Lazy-required so web / unsupported runtimes degrade gracefully.
 */
function notifications(): any | undefined {
  if (Platform.OS === 'web') return undefined;
  try { // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications'); } catch { return undefined; }
}

export async function scheduleLocalReminders(
  plans: LocalReminderPlan[],
  bodyFor: (plan: LocalReminderPlan) => string,
): Promise<{ ok: boolean; scheduled: number; reason?: 'unsupported' | 'denied' }> {
  const N = notifications();
  if (!N?.scheduleNotificationAsync) return { ok: false, scheduled: 0, reason: 'unsupported' };
  try {
    N.setNotificationHandler?.({
      handleNotification: async () => ({
        shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true,
      }),
    });
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('instepa-routines', {
        name: 'Instepa routines', importance: N.AndroidImportance?.HIGH ?? 4,
      }).catch(() => {});
    }
    const existing = await N.getPermissionsAsync();
    const status = existing.granted ? existing : await N.requestPermissionsAsync();
    if (!status.granted) return { ok: false, scheduled: 0, reason: 'denied' };
    // Replace our previous schedule (identifiers are deterministic).
    const scheduled = await N.getAllScheduledNotificationsAsync().catch(() => []);
    await Promise.all(scheduled
      .filter((r: any) => String(r.identifier).startsWith('instepa-'))
      .map((r: any) => N.cancelScheduledNotificationAsync(r.identifier).catch(() => {})));
    let count = 0;
    for (const plan of plans) {
      await N.scheduleNotificationAsync({
        identifier: plan.identifier,
        content: {
          title: 'Instepa', body: bodyFor(plan),
          data: { activityId: plan.activityId, url: `instepa://a/${plan.activityId}` },
        },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: plan.triggerAt },
      });
      count++;
    }
    return { ok: true, scheduled: count };
  } catch {
    return { ok: false, scheduled: 0, reason: 'unsupported' };
  }
}

export async function cancelLocalReminders(): Promise<void> {
  const N = notifications();
  if (!N?.getAllScheduledNotificationsAsync) return;
  try {
    const scheduled = await N.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled
      .filter((r: any) => String(r.identifier).startsWith('instepa-'))
      .map((r: any) => N.cancelScheduledNotificationAsync(r.identifier).catch(() => {})));
  } catch { /* unsupported */ }
}
