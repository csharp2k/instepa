import AsyncStorage from '@react-native-async-storage/async-storage';
import { ACTIVITIES, SEED_CHAT, SEED_POSTS } from '../data';
import type { Activity, ChatMsg, Post } from '../types';
import { exitRefund } from '../domain/rules';
import type { AppState, Repository } from './types';

const KEY = 'instepa-state-v1';
const memory = new Map<string, string>();

async function storageGet(): Promise<string | null> {
  try { return await AsyncStorage.getItem(KEY); } catch { return memory.get(KEY) ?? null; }
}
async function storageSet(v: string): Promise<void> {
  memory.set(KEY, v);
  try { await AsyncStorage.setItem(KEY, v); } catch { /* web/memory fallback */ }
}

export function seedState(): AppState {
  const checkinDays: Record<string, number[]> = {};
  for (const a of ACTIVITIES) if (a.doneDays) checkinDays[a.id] = Array.from({ length: a.doneDays }, (_, i) => i + 1);
  return {
    activities: ACTIVITIES, joined: ['jog', 'med', 'walk'], following: ['june', 'maya'],
    liked: [], membership: 'monthly', lang: 'en', timezone: 'America/Vancouver',
    chat: SEED_CHAT, posts: SEED_POSTS, checkinDays,
    onboarding: { done: false, interests: [] }, profile: { name: '', email: '' },
    blockedUsers: [], reports: [], analytics: [], reflections: {}, remindersEnabled: true,
  };
}

/** Local-first repository: sample data + on-device persistence. No accounts needed. */
export class LocalRepository implements Repository {
  readonly kind = 'local' as const;
  private state: AppState = seedState();

  async load(): Promise<AppState> {
    const raw = await storageGet();
    if (raw) { try { const parsed = JSON.parse(raw); this.state = { ...seedState(), ...parsed, blockedUsers: parsed.blockedUsers ?? [], reports: parsed.reports ?? [], analytics: parsed.analytics ?? [], reflections: parsed.reflections ?? {}, remindersEnabled: parsed.remindersEnabled ?? true }; } catch { /* keep seed */ } }
    return this.state;
  }
  async save(state: AppState): Promise<void> {
    this.state = state;
    await storageSet(JSON.stringify(state));
  }
  async join(activityId: string): Promise<void> {
    if (!this.state.joined.includes(activityId)) this.state.joined.push(activityId);
    await this.save(this.state);
  }
  async exit(activityId: string): Promise<{ refund: number }> {
    const a = this.state.activities.find(x => x.id === activityId);
    this.state.joined = this.state.joined.filter(id => id !== activityId);
    // checkinDays intentionally retained: earned badges stay in Me after Exit.
    await this.save(this.state);
    if (!a) return { refund: 0 };
    return exitRefund({ price: a.price, days: a.days, sessionsStarted: (a.currentDay ?? 1) - 1, paid: !a.firstFree || (a.currentDay ?? 1) > 1 });
  }
  async createActivity(a: Activity): Promise<Activity> {
    this.state.activities = [a, ...this.state.activities];
    await this.save(this.state);
    return a;
  }
  async postDiscussion(_activityId: string, text: string): Promise<Post> {
    const post: Post = { id: `p${Date.now()}`, from: 'You', text, likes: 0 };
    this.state.posts = [...this.state.posts, post];
    await this.save(this.state);
    return post;
  }
  async postRoomMessage(_activityId: string, text: string, kind: ChatMsg['kind']): Promise<ChatMsg> {
    const msg: ChatMsg = { id: `c${Date.now()}`, from: 'You', text, kind };
    this.state.chat = [...this.state.chat, msg];
    await this.save(this.state);
    return msg;
  }
  async checkIn(activityId: string, day: number): Promise<void> {
    const days = new Set(this.state.checkinDays[activityId] ?? []);
    days.add(day);
    this.state.checkinDays[activityId] = [...days].sort((x, y) => x - y);
    await this.save(this.state);
  }
}
