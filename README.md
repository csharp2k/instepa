# Instepa

Host-led virtual routines. Two ultimate targets:

1. **Fight social-network addiction** — a super easy app that brings folks back to thinking routinely.
2. **Super easy earnings** — e.g. a meditation master makes money while helping others.

Tagline: *Get in step with your people.*

## Run it

```bash
npm install
npm start          # Expo dev server (scan QR with Expo Go)
npm run web        # web preview
npm run typecheck  # tsc --noEmit
npm run export:web # static web export (verification)
```

No accounts or keys are needed to run the app today: it uses local sample
data and local state. Domain registration and app-store/project accounts
were intentionally skipped at this stage.

## What's built (local MVP)

- **Explore**: two-column waterfall, For you / New / Free / Paid tabs (Explore
  only), language pill ("Only English" ⇄ all), search + Me avatar top-right,
  **Your next routine** hero with one-tap Join session + reminder toggle,
  finite feed ending "You're caught up ✓ — no infinite scroll here."
- **Activity**: Overview | Discussion (discussion open before joining),
  Join, **Join session disabled until joined**, ✓ Joined + ↩ Exit with
  two-tap confirm and paid refund rule (full before session 2, pro-rata
  after; earned badge stays in Me).
- **Classroom**: lobby before start (text, pictures, voice notes), host
  stage with guidance, attendee tiles, auto check-in state on start, host
  audio/video enable-disable, texting always allowed, **badge picture
  miniature top-right** beside conversations button, history in conversations.
- **Badges**: big badge picture card (cover, gold medallion X/Y,
  "Wow, I achieved X of Y!", progress dots, share link/QR placeholder),
  left/right arrows flipping **this activity's** day badges only;
  **My Badges** grid in Me with the same card design.
- **Host**: template-first Start (Meditation 15×15 paid, Jogging, No-scroll,
  Reading, Yoga), earnings helper (attendees × price − membership = your
  take; 50 × $14.99 − $14.99 = $734.51), share link, earnings summary.
- **Money rules in UI**: anyone hosts free; charging requires paid
  membership **$14.99/month or $119.99/year**; first class free on paid series.
- **International**: preferred language picker (EN/ES/ZH/JA/FR/AR),
  America/Vancouver time zone, **Live together** vs **In your time** modes,
  sample ES/ZH/JA activities. (Full string localization + RTL: next step.)
- Bottom bar: Explore · Host · **big red +** · Following · Joining.

## Architecture (app → cloud)

```
Expo app (React Native + TypeScript)
 ├─ Supabase: Postgres + Auth + Storage + Realtime   (data, chat, discussion)
 ├─ LiveKit Cloud (open-source SFU): classroom audio/video, AI host participant
 ├─ Stripe Connect + Billing: host payouts, membership, refunds
 └─ Server jobs: badge image rendering, reminders (push/email), session materialization
```

- `App.tsx` — screens + local state (state-based navigation for MVP speed;
  migrate to Expo Router when routes/deep links are needed).
- `src/data.ts` — sample activities/templates; `src/types.ts`, `src/theme.ts`.
- `supabase/migrations/0001_init.sql` — full schema: profiles, host
  memberships, series, sessions (UTC-materialized, one LiveKit room each),
  enrollments, **per-day checkins**, room messages, discussion, badges
  (never deleted on Exit), payments, follows/likes — with **RLS policies**
  enforcing classroom joined/host-only and open discussion, plus a trigger
  requiring paid membership for paid series.
- `server/` — stubs with TODOs: `livekit-token.ts` (joined/host-only signed
  tokens, host grants), `stripe-webhook.ts`, `badge-image.ts`, `reminders.ts`.
- `.env.example` — placeholder keys only.

## What's stubbed / next steps

1. Create accounts when ready: Supabase, LiveKit Cloud, Stripe, Expo/EAS,
   Apple/Google developer; register instepa.app / getinstepa.com.
2. Wire app to Supabase (auth, queries, realtime chat/discussion, storage
   for covers/pictures/voice notes); materialize sessions from series rules
   (time zones + DST), server-time check-ins.
3. LiveKit React Native SDK in classroom; token endpoint; host controls;
   recording (Egress) optional.
4. Stripe Connect host onboarding + payouts; membership billing — **check
   app-store billing rules first** (digital subscription may require IAP or
   web signup).
5. Badge image renderer (square + story, real QR), share sheet.
6. Push/email reminders, full 6-language localization + RTL, moderation,
   AI starter hosts + host co-pilot, analytics (join→day-1, completion,
   badge share, repeat join, host pay).
7. Tests (payments, time zones, permissions), security review, store launch.

Cloud cost shape at MVP scale: ~$75–150/month + payment processing.
LiveKit session media cost is cents per session (audio-first design).
