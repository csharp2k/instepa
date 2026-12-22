import { ACTIVITIES, SEED_CHAT, SEED_POSTS } from '../src/data';
import type { Activity, ChatMsg, Post } from '../src/types';
import type { Membership } from '../src/domain/rules';
import type { Report } from '../src/domain/moderation';
import type { AnalyticsEvent } from '../src/domain/analytics';

export type PaymentStatus = 'free' | 'trial_first_free' | 'paid' | 'refunded' | 'partial_refund';
export interface Enrollment { activityId: string; userId: string; status: 'joined' | 'exited'; paymentStatus: PaymentStatus; }
export interface User { id: string; name: string; membership: Membership; lang: string; timezone: string; }

/** In-memory local-dev store (swap for Postgres/Supabase in production). */
export class Store {
  users = new Map<string, User>([
    ['me', { id: 'me', name: 'Thomas', membership: 'monthly', lang: 'en', timezone: 'America/Vancouver' }],
  ]);
  activities: Activity[] = structuredClone(ACTIVITIES);
  enrollments: Enrollment[] = ['jog', 'med', 'walk'].map(activityId => ({
    activityId, userId: 'me', status: 'joined' as const,
    paymentStatus: activityId === 'med' ? 'paid' as const : 'free' as const,
  }));
  checkins: { activityId: string; userId: string; day: number; at: string }[] = [];
  discussion = new Map<string, Post[]>([['med', structuredClone(SEED_POSTS)]]);
  roomMessages = new Map<string, ChatMsg[]>([['med', structuredClone(SEED_CHAT)]]);
  processedStripeEvents = new Set<string>();
  /** Host classroom controls per activity (attendee AV on/off). */
  roomControls = new Map<string, { attendeeAvAllowed: boolean }>();
  reports: Report[] = [];
  blocks = new Map<string, Set<string>>(); // userId -> blocked authorIds
  analytics: AnalyticsEvent[] = [];
  payments: { id: string; userId: string; activityId?: string; amount: number; kind: string; at: string }[] = [];

  activity(id: string) { return this.activities.find(a => a.id === id); }
  enrollment(activityId: string, userId: string) {
    return this.enrollments.find(e => e.activityId === activityId && e.userId === userId);
  }
  isJoined(activityId: string, userId: string) {
    return this.enrollment(activityId, userId)?.status === 'joined';
  }
  isHost(activityId: string, userId: string) {
    const a = this.activity(activityId);
    return !!a && (a.hostId === userId || (!!a.mine && userId === 'me'));
  }
  canEnterClassroom(activityId: string, userId: string) {
    return this.isHost(activityId, userId) || this.isJoined(activityId, userId);
  }
  checkinDays(activityId: string, userId: string): number[] {
    const seeded = userId === 'me' ? (this.activity(activityId)?.doneDays ?? 0) : 0;
    const days = new Set<number>(Array.from({ length: seeded }, (_, i) => i + 1));
    for (const c of this.checkins) if (c.activityId === activityId && c.userId === userId) days.add(c.day);
    return [...days].sort((a, b) => a - b);
  }
}
