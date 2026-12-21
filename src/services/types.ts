import type { Activity, ChatMsg, Lang, Post } from '../types';
import type { Membership } from '../domain/rules';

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
