// Reminder job — SPEC/STUB. Cron/queue (Supabase pg_cron + Edge Function,
// or external worker): T-15 host heads-up, T-10 attendee reminder,
// localized to preferred_language, times in viewer timezone.
// Push via Expo Notifications (APNs/FCM) + email fallback.
// Anti-addiction rule: reminders pull people TO the routine only;
// no engagement-bait notifications.
export async function runReminderSweep(): Promise<{ sent: number }> {
  throw new Error('TODO: push credentials + scheduler not configured yet');
}
