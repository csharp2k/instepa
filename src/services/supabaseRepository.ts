import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Activity, ChatMsg, Post } from '../types';
import { LocalRepository } from './localRepository';
import type { AppState, Repository } from './types';

/**
 * Supabase-backed repository skeleton. Activates when
 * EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_ANON_KEY are set
 * (requires a Supabase project — intentionally not created yet).
 * Table/column mapping follows supabase/migrations/0001_init.sql;
 * RLS enforces classroom joined/host-only and open discussion.
 */
export class SupabaseRepository implements Repository {
  readonly kind = 'supabase' as const;
  private client: SupabaseClient;
  private local = new LocalRepository(); // UI-state cache until auth wiring lands
  constructor(url: string, anonKey: string) { this.client = createClient(url, anonKey); }

  async load(): Promise<AppState> {
    const state = await this.local.load();
    const { data, error } = await this.client.from('series').select('*').order('created_at', { ascending: false });
    if (!error && data?.length) state.activities = data.map(rowToActivity);
    return state;
  }
  save(state: AppState): Promise<void> { return this.local.save(state); }
  async join(activityId: string): Promise<void> {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('Supabase auth required before join (TODO: auth wiring)');
    const { error } = await this.client.from('enrollments')
      .upsert({ series_id: activityId, user_id: user.id, status: 'joined' });
    if (error) throw error;
  }
  async exit(activityId: string): Promise<{ refund: number }> {
    // Refund itself is processed server-side (Stripe); client marks exit.
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('Supabase auth required before exit (TODO: auth wiring)');
    const { error } = await this.client.from('enrollments')
      .update({ status: 'exited' }).eq('series_id', activityId).eq('user_id', user.id);
    if (error) throw error;
    return { refund: 0 };
  }
  async createActivity(a: Activity): Promise<Activity> {
    const { data, error } = await this.client.from('series').insert(activityToRow(a)).select().single();
    if (error) throw error;
    return rowToActivity(data);
  }
  async postDiscussion(activityId: string, text: string): Promise<Post> {
    const { data, error } = await this.client.from('discussion_posts')
      .insert({ series_id: activityId, body: text }).select().single();
    if (error) throw error;
    return { id: data.id, from: 'You', text: data.body, likes: 0 };
  }
  async postRoomMessage(activityId: string, text: string, kind: ChatMsg['kind']): Promise<ChatMsg> {
    // RLS rejects this unless joined/host — texting always allowed for members.
    const { data, error } = await this.client.from('room_messages')
      .insert({ series_id: activityId, body: text, kind }).select().single();
    if (error) throw error;
    return { id: data.id, from: 'You', text: data.body, kind };
  }
  async checkIn(activityId: string, day: number): Promise<void> {
    const { data: { user } } = await this.client.auth.getUser();
    if (!user) throw new Error('Supabase auth required before check-in (TODO: auth wiring)');
    // checkins key on session_id; resolve the materialized session for this day.
    const { data: session, error: sErr } = await this.client.from('sessions')
      .select('id').eq('series_id', activityId).eq('day_number', day).single();
    if (sErr) throw sErr;
    const { error } = await this.client.from('checkins')
      .upsert({ session_id: session.id, user_id: user.id });
    if (error) throw error;
  }
}

function rowToActivity(r: any): Activity {
  return {
    id: r.id, title: r.title, host: r.host_name ?? 'Host', hostId: r.host_id,
    emoji: r.emoji ?? '🌿', color: r.color ?? '#FFE9B8', minutes: r.minutes, days: r.days,
    timeLabel: r.local_time, mode: r.time_mode, language: r.language, price: Number(r.price_cents ?? 0) / 100,
    firstFree: r.first_session_free, guidance: r.guidance, attendees: r.attendee_count ?? 0,
    likes: r.like_count ?? 0, description: r.description ?? '', instructions: r.instructions ?? '',
  };
}
function activityToRow(a: Activity) {
  return {
    title: a.title, minutes: a.minutes, days: a.days, local_time: a.timeLabel,
    host_timezone: 'America/Vancouver', starts_on: new Date().toISOString().slice(0, 10),
    time_mode: a.mode, language: a.language, price_cents: Math.round(a.price * 100), first_session_free: !!a.firstFree,
    guidance: a.guidance, description: a.description, instructions: a.instructions,
  };
}
