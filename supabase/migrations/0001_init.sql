-- Instepa MVP schema (Supabase Postgres). Run with `supabase db push`
-- once a Supabase project exists. No project/account is created by this repo.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key, -- = auth.users.id
  display_name text not null,
  avatar_url text,
  preferred_language text not null default 'en',
  timezone text not null default 'America/Vancouver', -- IANA name, never fixed offset
  created_at timestamptz not null default now()
);

create table public.host_memberships (
  user_id uuid primary key references public.profiles(id),
  plan text not null check (plan in ('free','monthly','yearly')),
  status text not null default 'active' check (status in ('active','past_due','canceled')),
  current_period_end timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  updated_at timestamptz not null default now()
);

create table public.series (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id),
  title text not null,
  description text not null default '',
  cover_url text,
  language text not null default 'en',
  minutes int not null check (minutes between 5 and 180),
  days int not null check (days between 1 and 90),
  local_time time not null,                 -- host wall-clock start
  host_timezone text not null,              -- IANA
  time_mode text not null check (time_mode in ('live','local')), -- Live together | In your time
  guidance text not null check (guidance in ('video','audio','steps')),
  guidance_url text,                        -- recording / instructions link
  instructions text not null default '',
  price_cents int not null default 0 check (price_cents >= 0),
  currency text not null default 'USD',
  first_session_free boolean not null default false,
  status text not null default 'open' check (status in ('draft','open','running','finished','canceled')),
  starts_on date not null,
  created_at timestamptz not null default now(),
  -- Paid series require a paid host membership; enforced again in API + trigger below.
  constraint paid_needs_price check (price_cents = 0 or first_session_free is not null)
);

create or replace function public.assert_paid_host() returns trigger language plpgsql as $$
begin
  if new.price_cents > 0 and not exists (
    select 1 from public.host_memberships m
    where m.user_id = new.host_id and m.plan in ('monthly','yearly') and m.status = 'active'
  ) then raise exception 'paid series require an active paid host membership'; end if;
  return new;
end $$;
create trigger series_paid_host before insert or update on public.series
  for each row execute function public.assert_paid_host();

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  day_number int not null check (day_number >= 1),
  starts_at timestamptz not null,           -- materialized in UTC by server job
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','live','done','canceled','host_no_show')),
  livekit_room text not null,               -- one LiveKit room per session
  unique (series_id, day_number)
);

create table public.enrollments (
  series_id uuid not null references public.series(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  status text not null default 'joined' check (status in ('joined','exited','completed')),
  payment_status text not null default 'free' check (payment_status in ('free','trial_first_free','paid','refunded','partial_refund')),
  joined_at timestamptz not null default now(),
  exited_at timestamptz,
  primary key (series_id, user_id)
);

-- Per-calendar-day attendance (truthful earned/missed/upcoming badges).
create table public.checkins (
  session_id uuid not null references public.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  checked_in_at timestamptz not null default now(), -- server time is truth
  source text not null default 'room_auto' check (source in ('room_auto','host_marked','self_led')),
  primary key (session_id, user_id)
);

create table public.room_messages (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  session_id uuid references public.sessions(id),
  user_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('text','picture','voice')),
  body text,
  media_url text,
  created_at timestamptz not null default now()
);

create table public.discussion_posts (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  parent_id uuid references public.discussion_posts(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table public.badges (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  day_number int,                            -- null = final series badge
  achieved int not null, total int not null, -- "Wow, I achieved X of Y!"
  image_square_url text, image_story_url text,
  share_slug text unique not null,
  earned_at timestamptz not null default now(),
  unique (series_id, user_id, day_number)
);
-- Earned badges are never deleted on Exit: no cascade from enrollments.

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  series_id uuid references public.series(id),
  payer_id uuid references public.profiles(id),
  host_id uuid references public.profiles(id),
  kind text not null check (kind in ('series_fee','membership','refund','payout')),
  amount_cents int not null, currency text not null default 'USD',
  stripe_payment_intent_id text, stripe_transfer_id text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table public.follows (
  follower_id uuid references public.profiles(id), host_id uuid references public.profiles(id),
  primary key (follower_id, host_id)
);
create table public.likes (
  user_id uuid references public.profiles(id), series_id uuid references public.series(id) on delete cascade,
  primary key (user_id, series_id)
);
create table public.discussion_likes (
  user_id uuid references public.profiles(id), post_id uuid references public.discussion_posts(id) on delete cascade,
  primary key (user_id, post_id)
);

-- Row Level Security -------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.host_memberships enable row level security;
alter table public.series enable row level security;
alter table public.sessions enable row level security;
alter table public.enrollments enable row level security;
alter table public.checkins enable row level security;
alter table public.room_messages enable row level security;
alter table public.discussion_posts enable row level security;
alter table public.badges enable row level security;
alter table public.payments enable row level security;
alter table public.follows enable row level security;
alter table public.likes enable row level security;
alter table public.discussion_likes enable row level security;

create policy "profiles readable" on public.profiles for select using (true);
create policy "own profile write" on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own membership read" on public.host_memberships for select using (auth.uid() = user_id);
-- membership writes happen only via Stripe webhook (service role).

create policy "series readable" on public.series for select using (status <> 'draft' or auth.uid() = host_id);
create policy "host writes series" on public.series for all using (auth.uid() = host_id) with check (auth.uid() = host_id);
create policy "sessions readable" on public.sessions for select using (true);

create policy "own enrollments" on public.enrollments for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "host sees enrollments" on public.enrollments for select
  using (exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid()));

create policy "own checkins" on public.checkins for select using (auth.uid() = user_id);
-- check-in inserts happen server-side (service role) on room entry: no client insert policy.

-- Classroom is joined/host only (server-side enforcement, not just UI).
create policy "room read joined/host" on public.room_messages for select using (
  exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid())
  or exists (select 1 from public.enrollments e where e.series_id = room_messages.series_id
             and e.user_id = auth.uid() and e.status = 'joined'));
create policy "room post joined/host" on public.room_messages for insert with check (
  auth.uid() = user_id and (
    exists (select 1 from public.series s where s.id = series_id and s.host_id = auth.uid())
    or exists (select 1 from public.enrollments e where e.series_id = room_messages.series_id
               and e.user_id = auth.uid() and e.status = 'joined')));

-- Discussion is open to everyone (including not-yet-joined).
create policy "discussion readable" on public.discussion_posts for select using (true);
create policy "discussion post own" on public.discussion_posts for insert with check (auth.uid() = user_id);

create policy "badges readable" on public.badges for select using (true); -- shareable achievements
create policy "own payments" on public.payments for select using (auth.uid() = payer_id or auth.uid() = host_id);
create policy "own follows" on public.follows for all using (auth.uid() = follower_id) with check (auth.uid() = follower_id);
create policy "own likes" on public.likes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own discussion likes" on public.discussion_likes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
