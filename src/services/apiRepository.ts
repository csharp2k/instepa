import type { Activity, ChatMsg, Post } from '../types';
import { LocalRepository } from './localRepository';
import type { AppState, Repository } from './types';

/**
 * Talks to the local backend (server/) when EXPO_PUBLIC_API_URL is set.
 * Falls back to LocalRepository for state persistence/UI if API is unreachable.
 */
export class ApiRepository implements Repository {
  readonly kind = 'api' as const;
  private local = new LocalRepository();
  constructor(private baseUrl: string, private userId = 'me') {}

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-user-id': this.userId, ...(init?.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`API ${path} -> ${res.status}: ${await res.text()}`);
    return res.json() as Promise<T>;
  }

  async load(): Promise<AppState> {
    const state = await this.local.load();
    try {
      const { activities } = await this.call<{ activities: Activity[] }>('/activities');
      if (activities?.length) state.activities = activities;
    } catch { /* offline: local seed */ }
    return state;
  }
  save(state: AppState): Promise<void> { return this.local.save(state); }
  async join(activityId: string): Promise<void> {
    await this.call('/enrollments', { method: 'POST', body: JSON.stringify({ activityId }) });
    await this.local.join(activityId);
  }
  async exit(activityId: string): Promise<{ refund: number }> {
    const r = await this.call<{ refund: number }>('/enrollments/exit', { method: 'POST', body: JSON.stringify({ activityId }) });
    await this.local.exit(activityId);
    return r;
  }
  async createActivity(a: Activity): Promise<Activity> {
    const created = await this.call<Activity>('/series', { method: 'POST', body: JSON.stringify(a) });
    await this.local.createActivity(created);
    return created;
  }
  async postDiscussion(activityId: string, text: string): Promise<Post> {
    return this.call<Post>(`/series/${activityId}/discussion`, { method: 'POST', body: JSON.stringify({ text }) });
  }
  async postRoomMessage(activityId: string, text: string, kind: ChatMsg['kind']): Promise<ChatMsg> {
    return this.call<ChatMsg>(`/series/${activityId}/room/messages`, { method: 'POST', body: JSON.stringify({ text, kind }) });
  }
  async checkIn(activityId: string, day: number): Promise<void> {
    await this.call('/checkins', { method: 'POST', body: JSON.stringify({ activityId, day }) });
    await this.local.checkIn(activityId, day);
  }
}
