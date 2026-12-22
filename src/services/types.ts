import type { Activity, ChatMsg, Lang, Post } from '../types';
import type { Membership } from '../domain/rules';
import type { Report } from '../domain/moderation';
import type { AnalyticsEvent } from '../domain/analytics';

export interface AppState {
  activities: Activity[];
  joined: string[];
  following: string[];
  liked: string[];
  membership: Membership;
  lang: Lang;
  timezone: string;
  chat: ChatMsg[];
  posts: Post[];
  checkinDays: Record<string, number[]>; // activityId -> earned day numbers (badge retained after Exit)
  onboarding: OnboardingState;
  profile: { name: string; email: string }; // local-only until accounts exist
  blockedUsers: string[]; // authorIds/names hidden locally
  reports: Report[];
  analytics: AnalyticsEvent[]; // local event log, no third-party SDK
  reflections: Record<string, string>; // activityId:day -> saved reflection
  remindersEnabled: boolean; // on-device local notifications
}

export interface OnboardingState {
  done: boolean;      // completed or skipped the first-run flow
  interests: string[]; // wellness-wedge picks, e.g. 'meditation'
}

export interface Repository {
  readonly kind: 'local' | 'api' | 'supabase';
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
  join(activityId: string): Promise<void>;
  exit(activityId: string): Promise<{ refund: number }>;
  createActivity(a: Activity): Promise<Activity>;
  postDiscussion(activityId: string, text: string): Promise<Post>;
  postRoomMessage(activityId: string, text: string, kind: ChatMsg['kind']): Promise<ChatMsg>;
  checkIn(activityId: string, day: number): Promise<void>;
}
