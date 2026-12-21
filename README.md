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
npm run server     # local backend API on http://localhost:8787 (no accounts)
npm test           # vitest: domain logic + token gating + refunds + API
npm run typecheck  # tsc --noEmit
npm run export:web # static web export (verification)
```

No accounts or keys are needed today. Domain registration and
app-store/project accounts were intentionally skipped at this stage.

## Standalone builds (Android + iOS, no Expo Go)

The repo is configured for standalone builds: `expo-dev-client` +
`react-native-gesture-handler` (native left-edge swipe-right = Back),
bundle ID / package `com.instepa.app`, camera/microphone permissions for
the classroom, and `eas.json` profiles (`development`, `preview`,
`production`). No build has been submitted yet — cloud builds need your
own Expo account (free to create), and iOS device/TestFlight builds also
need a paid Apple Developer account. Android APKs need no store account.

One-time setup on your Windows PC (in `E:\repos\instepa`):

```bat
npm install
npm install --global eas-cli
eas login
eas build:configure
```

`eas build:configure` links the repo to your Expo account/project (it
adds the EAS project ID to app config). It does not submit a build.

### Android preview APK (standalone app, install directly)

```bat
eas build --platform android --profile preview
```

When the cloud build finishes, EAS shows a QR code / download link.
Download the `.apk` on the phone and install it (allow "install unknown
apps" for your browser/files app if Android asks). Instepa then runs as
its own app — no Expo Go, no PC server needed.

### Development build (own app shell + live JS from your PC)

Best for daily development: full native modules (gesture handler now,
LiveKit later), while JS still loads from your PC like Expo Go.

```bat
eas build --platform android --profile development
:: install the resulting APK once, then on the PC:
npx expo start --dev-client
```

Scan the QR code with the installed Instepa dev app (same Wi-Fi, or add
`--tunnel`). JS-only changes reload instantly — **no rebuild needed**.
Rebuild the native app only after adding/updating a library with native
code, changing `app.json`, or upgrading the Expo SDK.

iOS development/preview builds work the same way from Windows via EAS
cloud, but signing for a real iPhone requires a paid Apple Developer
account:

```bat
eas build --platform ios --profile development
eas build --platform ios --profile preview
```

EAS will walk through Apple sign-in, certificates, and registering your
iPhone (ad-hoc/internal distribution). For TestFlight, use the
production profile and submit:

```bat
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

Production Android (Google Play) is an app bundle:

```bat
eas build --platform android --profile production
eas submit --platform android --profile production
```

(Play submission additionally needs a Google Play Developer account.)

### Local builds (no Expo account)

- Android on Windows: install Android Studio, then
  `npx expo run:android` (emulator) or `npx expo run:android --device`
  (USB-connected phone with USB debugging on). This generates the native
  `android/` project (Continuous Native Generation) and installs a
  development build.
- iOS local builds require a Mac with Xcode: `npx expo run:ios`
  (simulator) or `npx expo run:ios --device` (iPhone; free Apple ID
  signing works locally with limits, paid account for TestFlight/store).
- `eas build --local` runs the EAS build on your own machine instead of
  Expo's cloud (still needs EAS CLI login for signing credentials).

### Updating JS without a native rebuild

- Development build: just restart `npx expo start --dev-client`; the
  phone loads the new JS.
- Preview/production installs: JS is bundled into the binary, so a new
  build is needed — unless/until Expo Update (OTA) is configured, which
  needs the EAS project linked and `expo-updates` installed.

## Backend wiring (phase 2)

Data flows through a repository layer (`src/services/`), selected by env:

| Env | Repository | Behavior |
|---|---|---|
| *(none)* | `LocalRepository` | Sample data + on-device persistence (AsyncStorage) |
| `EXPO_PUBLIC_API_URL=http://localhost:8787` | `ApiRepository` | Local backend (`server/`), local fallback offline |
| `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `SupabaseRepository` | Supabase queries (needs project + auth wiring) |

- `src/domain/` — pure, tested logic shared by app + server: session
  scheduling (**Live together** vs **In your time**, DST-aware timezone
  conversion, UTC materialization), exit refund rule (full before session 2,
  pro-rata after, badge retained), per-day check-in/badge progress
  (earned/missed/upcoming), earnings helper, paid-membership gating.
- `server/` — runnable local API (`npm run server`, in-memory store, auth
  stub via `x-user-id` header): `/health`, `/auth/local`, `/activities`,
  `/series` (paid series gated by membership, sessions materialized),
  `/enrollments` + `/enrollments/exit` (refund + badge retained),
  `/checkins`, `/series/:id/discussion` (open pre-join),
  `/series/:id/room/messages` (joined/host only, texting always allowed),
  `/livekit/token` (real HS256 JWT, joined/host only, host `roomAdmin`
  grants, attendee AV toggle), `/stripe/webhook` (real signature check when
  `STRIPE_WEBHOOK_SECRET` set; payment/membership/refund state machine,
  idempotent), `/reminders/due` (T-15 host / T-10 attendee, localized),
  `/series/:id/badge.svg` (real SVG badge renderer).
- `tests/` — 30 vitest tests: scheduling/timezones/DST, refunds, badge
  truthfulness, earnings ($734.51), membership gating, LiveKit token
  gating/grants, Stripe signature + state machine, API end-to-end.

**Real vs stubbed:** domain logic, local API, token signing, webhook state
machine, reminder math, and badge SVG are real. Still stubbed pending
accounts: Supabase project/auth, LiveKit Cloud keys + RN SDK media, Stripe
account/Connect payouts, push/email delivery, badge PNG/story export +
storage, app-store billing decision for membership.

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
- `server/` — local backend (see "Backend wiring" above).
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
