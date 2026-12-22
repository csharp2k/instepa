-- Instepa migration 0002: moderation & safety, local analytics, per-day
-- host guidance, AI starter hosts, badge render cache metadata.
-- Run after 0001_init.sql once a Supabase project exists. No account is
-- created by this repo.

-- AI starter hosts are clearly labelled, never presented as human.
alter table public.profiles add column if not exists is_ai boolean not null default false;
alter table public.series add column if not exists is_ai_starter boolean not null default false;

-- Per-session host guidance plan (day 1..N: title/instructions/media link).
create table public.session_guidance (
  series_id uuid not null references public.series(id) on delete cascade,
  day_number int not null check (day_number >= 1),
  title text not null default '',
  instructions text not null default '',
  media_url text, -- audio/video link for that session
  updated_at timestamptz not null default now(),
  primary key (series_id, day_number)
);

-- Moderation: reports + blocks + soft-remove on discussion/room content.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  target_kind text not null check (target_kind in ('activity','host','discussion_post','room_message')),
  target_id text not null,
  series_id uuid references public.series(id) on delete cascade,
  reason text not null default 'other' check (reason in ('spam','harassment','unsafe','other')),
  note text,
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz not null default now()
);
create index reports_series_status_idx on public.reports (series_id, status, created_at);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id),
  blocked_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.discussion_posts add column if not exists removed_at timestamptz;
alter table public.discussion_posts add column if not exists removed_by uuid references public.profiles(id);
alter table public.room_messages add column if not exists removed_at timestamptz;
alter table public.room_messages add column if not exists removed_by uuid references public.profiles(id);

-- Analytics event log (first-party only, no third-party SDK).
create table public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('join','day1_checkin','session_checkin','series_completion',
    'badge_share','repeat_join','host_create','membership_intent')),
  user_id uuid references public.profiles(id),
  series_id uuid references public.series(id) on delete set null,
  day_number int,
  created_at timestamptz not null default now()
);
create index analytics_series_kind_idx on public.analytics_events (series_id, kind, created_at);
create index analytics_user_idx on public.analytics_events (user_id, created_at);

-- Badge render cache metadata (image bytes live in storage; key = params hash).
create table public.badge_render_cache (
  cache_key text primary key, -- sha256 of badge params (see server/badge-cache.ts)
  series_id uuid references public.series(id) on delete cascade,
  format text not null check (format in ('square','story')),
  kind text not null check (kind in ('png','svg')),
  storage_path text not null,
  etag text not null,
  created_at timestamptz not null default now()
);

-- Row Level Security -------------------------------------------------------
alter table public.session_guidance enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;
alter table public.analytics_events enable row level security;
alter table public.badge_render_cache enable row level security;

create policy "guidance readable" on public.session_guidance for select using (true);
create policy "host writes guidance" on public.session_guidance for all
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()))
  with check (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));

create policy "own reports insert" on public.reports for insert with check (auth.uid() = reporter_id);
create policy "own reports read" on public.reports for select using (auth.uid() = reporter_id);
-- Host moderation queue: reports on own series.
create policy "host reads series reports" on public.reports for select
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));
create policy "host actions series reports" on public.reports for update
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));

create policy "own blocks" on public.blocks for all
  using (auth.uid() = blocker_id) with check (auth.uid() = blocker_id);

-- Host can soft-remove discussion/room content in own series.
create policy "host removes discussion" on public.discussion_posts for update
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));
create policy "host removes room messages" on public.room_messages for update
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));

create policy "own analytics insert" on public.analytics_events for insert
  with check (auth.uid() = user_id);
create policy "own analytics read" on public.analytics_events for select using (auth.uid() = user_id);
create policy "host reads series analytics" on public.analytics_events for select
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));

create policy "badge cache readable" on public.badge_render_cache for select using (true);
-- badge cache writes happen server-side (service role).
