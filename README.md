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

## Back navigation (swipe / system Back)

- **Android edge swipe / hardware Back**: intercepted by the OS gesture
  navigation and delivered as a system Back event; `BackHandler` in
  `App.tsx` pops the in-app history when present and falls through to
  the system default (exit) at the tabs root.
  `android.predictiveBackGestureEnabled` stays **false** on purpose:
  with predictive back on, Android 13–15 stops delivering legacy back
  events to JS for state-based navigation.
- **In-app swipe right anywhere** (not just the edge): native
  gesture-handler v3 pan + late-claim JS fallback; vertical scrolling,
  taps, and badge arrows are unaffected. Thresholds/logic:
  `src/domain/gesture.ts` (unit-tested).
- **Retest**: open an activity from Explore, then (1) swipe from the
  very left edge, (2) swipe right starting mid-screen, (3) press
  system Back — each should return to Explore. At the tabs root,
  system Back exits/backgrounds as usual. JS-only change: dev-client
  reload is enough; a release/standalone build needs a rebuild to pick
  it up.

## Standalone builds (Android + iOS, no Expo Go)

The repo is configured for standalone builds: `expo-dev-client` +
`react-native-gesture-handler` (swipe-right = Back),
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

Best for daily development: full native modules (gesture handler +
LiveKit classroom media), while JS still loads from your PC like Expo Go.
LiveKit native code was added after the first standalone config, and
`expo-image-picker` / `expo-audio` / `expo-notifications` were added
later, so **rebuild the dev/preview app once** (`eas build ...` or Android Studio
Run) before expecting live media; JS-only changes still reload instantly.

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
  - Windows long paths: keep the repo where it is (e.g. `E:\repos\instepa`).
    `plugins/withWindowsLongPaths.js` runs at prebuild on Windows only and
    caps `CMAKE_OBJECT_PATH_MAX` at 260, so CMake hash-shortens React Native
    codegen object paths instead of ninja failing with "Filename longer
    than 260 characters". After updating, regenerate once:
    `npx expo prebuild --platform android --clean`, then reopen
    `android/` in Android Studio. If ninja still complains, enable Windows
    long paths (`LongPathsEnabled=1`, reboot) and install a newer CMake
    from Android Studio's SDK Manager.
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
  grants, role metadata), `/livekit/attendee-av` + `/livekit/mute`
  (host-only; stored server-side for token grants and pushed to the live
  room via LiveKit RoomService when configured), `/stripe/webhook` (real
  signature check when `STRIPE_WEBHOOK_SECRET` set; payment/membership/
  refund state machine, idempotent), `/reminders/due` (T-15 host / T-10
  attendee, localized), `/moderation/report|block|queue` +
  `/series/:id/moderation/remove` (host-only), `/analytics/events` +
  `/analytics/summary` (funnel/aggregate), `/series/:id/guidance` +
  `/series/:id/duplicate`, badge images (cached, below) + share landing pages `GET /a/:id` / `GET /host/:id`
  (Open Graph/Twitter rich preview + deep-link Join CTA; below).
- `tests/` — 82 vitest tests: scheduling/timezones/DST, refunds, badge
  truthfulness, earnings ($734.51), membership gating, LiveKit token
  gating/grants, media publish-plan logic, badge PNG/SVG/QR, Stripe
  signature + state machine, API end-to-end, i18n key/placeholder
  completeness + Intl formatting, deep-link parse/build, landing HTML, Windows long-path plugin, moderation/spam, analytics funnel, AI starters/co-pilot, guidance plan/duplicate, badge cache, discovery search/ranking, session lifecycle, host profile, attachments, local reminder planning, search/host/attachment API.

**Real vs stubbed:** domain logic, local API, token signing, webhook state
machine, reminder math + on-device local notifications, classroom media
client, picture/voice attachments, and badge PNG/SVG are real. Still needing accounts: LiveKit Cloud keys (below), Supabase
project/auth, Stripe account/Connect payouts, push/email delivery,
badge cache storage hosting (local cache built), app-store billing decision for membership.

## Classroom media (LiveKit) + badge images

**Classroom media** (`src/classroom/`, `@livekit/react-native` +
`livekit-client`, Expo config plugins in `app.json`): host stage +
participant tiles with presence/online and mic state, publish mic/camera
per guidance + host AV toggle (audio-first; video only for video-guidance
series), auto check-in on session start, host mute/AV via backend grants.
Text/pictures/voice notes always work via room messages.

It activates only when **both** env vars are set, in a **dev-client /
standalone build** (LiveKit native code is not in Expo Go; web and Expo Go
show the clearly-labelled local preview instead of crashing):

```bash
# backend (.env): LIVEKIT_URL=wss://<project>.livekit.cloud
#                 LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=...
npm run server
# app (.env):     EXPO_PUBLIC_LIVEKIT_URL=wss://<project>.livekit.cloud
#                 EXPO_PUBLIC_API_URL=http://<PC-LAN-IP>:8787   # phone-reachable
npx expo start --dev-client
```

The backend mints tokens at `POST /livekit/token` (joined/host only);
the app never holds the LiveKit secret. A self-hosted LiveKit server
works the same way — only the URL/keys change.

**Badge images** (`server/badge-image.ts`, local `qrcode` + resvg):
real PNG + SVG, square **1080×1080** and story **1080×1920** — cover
colour/art, gold medallion X/Y, "Wow, I achieved X of Y!", title, host,
progress dots, Instepa brand/date, and a **real QR** encoding the share
link (`INSTEPA_WEB_URL`, default `https://instepa.app`).

```bash
npm run server
# http://localhost:8787/series/med/badge.png?format=square
# http://localhost:8787/series/med/badge.png?format=story
# http://localhost:8787/badge.png?activityId=med&format=square
# http://localhost:8787/series/med/badge.svg?format=square
```

In the app, **Share badge picture / Story size** downloads the PNG and
opens the native share sheet (`expo-sharing` + `expo-file-system`),
falling back to text + link share when no backend is configured.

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
  stage with guidance, attendee tiles, auto check-in on start, host
  audio/video enable-disable, mic/camera toggles, texting always allowed,
  **badge picture miniature top-right** beside conversations button,
  history in conversations. Live LiveKit media when configured (above);
  labelled local preview otherwise.
- **Badges**: big badge picture card (cover, gold medallion X/Y,
  "Wow, I achieved X of Y!", progress dots, real QR share link),
  left/right arrows flipping **this activity's** day badges only;
  **My Badges** grid in Me with the same card design; share as generated
  square/story PNG picture or link.
- **Host**: template-first Start (Meditation 15×15 paid, Jogging, No-scroll,
  Reading, Yoga), earnings helper (attendees × price − membership = your
  take; 50 × $14.99 − $14.99 = $734.51), share link, earnings summary.
- **Money rules in UI**: anyone hosts free; charging requires paid
  membership **$14.99/month or $119.99/year**; first class free on paid series.
- **International**: full UI localization EN/ES/ZH/JA/FR/AR (`src/i18n/`,
  typed keys, placeholder-parity tests), Arabic RTL (I18nManager +
  root direction + web `dir`), Intl dates/times/numbers/prices,
  preferred language + time zone persisted and driving Explore filter
  and times; **Live together** vs **In your time** modes; sample
  activity content stays in its own language.
- **Deep links + share landing**: `instepa://a/<id>` (`?badge=n`),
  `instepa://host/<id>`, and `https://instepa.app/a/<id>` open the right
  activity/badge/host (cold + warm start, unknown id → Explore + notice);
  share sheets use the https form; local backend serves `GET /a/:id` and
  `GET /host/:id` landing HTML with OG/Twitter preview (badge image) and
  a deep-link Join CTA. Universal/app-link config for instepa.app is in
  `app.json` (domain not registered yet — links go live with it).
- **Onboarding**: first-run welcome (two targets, Ana/Maya stories),
  language + time zone with device auto-detect defaults, wellness
  interests, optional name/email with guest mode (no account created),
  lands on Explore with a suggested first routine; skippable, persisted,
  replayable from Me.
- **Moderation & safety**: report activity/host/discussion post/room
  message, block user (hides their content locally + server-side),
  host removes discussion/room content in own activity, spam screening
  (links/repetition/rate/shouting) with localized feedback in app +
  422 from backend, host moderation queue in Host tab.
- **Analytics (local, no third-party SDK)**: event log (join, day-1
  check-in, session check-in, series completion, badge share, repeat
  join, host create, membership intent), host per-series funnel +
  next-series idea in Host tab, own routine stats in Me,
  `/analytics/events` + `/analytics/summary` on the backend.
- **AI starter hosts + co-pilot (local templates, no AI API)**: clearly
  labelled 🤖 AI starter series in all 6 languages filling Explore gaps
  (never presented as human; `aiHost` flag + label on card/detail),
  co-pilot title/description/cover suggestions from template + keywords
  in Start, share-post copy in the activity's language, next-series
  suggestion after completion.
- **Per-day host guidance**: Start form guidance-plan editor (day 1..N
  title/instructions/audio-video link), classroom shows today's
  guidance + media link, Duplicate/run-again in Host carries the plan,
  backend `GET/POST /series/:id/guidance` + `/duplicate` (host-only).
- **Badge render caching**: backend caches PNG/SVG by params hash
  (memory + optional `BADGE_CACHE_DIR` disk), `ETag`/`304`,
  `Cache-Control: public, max-age=86400, immutable`, `x-badge-cache`.
- **Classroom attachments (real)**: picture attach via
  `expo-image-picker` (library + camera, localized permission feedback,
  inline preview), voice notes via `expo-audio` recording (document
  directory) + playback with duration; metadata (+ capped data URL for
  pictures) sent to backend room messages, validated server-side
  (413 oversized); graceful fallback on web/Expo Go.
- **Session lifecycle**: live 1-second countdown/timer in classroom,
  lobby / check-in-open / live / late-grace / host-no-show self-led /
  ended / missed / series-complete states (`src/domain/lifecycle.ts`,
  unit-tested), time's-up panel with badge confirmed, saved reflection
  (persisted), share badge, next-session note, run-again/rejoin.
- **Search & discovery**: Explore search filters title/host/keywords
  (cross-language keyword aware), category chips (meditation/yoga/
  jogging/reading/no-scroll/walking), sort by starting soon / likes /
  attendees / new, localized empty state; backend
  `GET /activities?q=&category=&sort=`.
- **Host profile page**: tap host on cards/activity/classroom/lists →
  bio, ◆ paid-member / 🤖 AI label, their series, follow/unfollow,
  analytics stats; backend `GET /hosts/:id`; host deep links land here.
- **Local reminders**: on-device notifications via `expo-notifications`
  (no push server, remote notifications disabled in config), T-10
  attendee / T-15 host for today+tomorrow, permission flow, Me toggle
  + scheduled count, localized bodies; graceful unsupported fallback.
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
- `supabase/migrations/0002_moderation_analytics_guidance.sql` — reports,
  blocks, soft-remove columns, analytics_events, session_guidance,
  is_ai/is_ai_starter flags, badge_render_cache, with RLS (host queue,
  host remove, own blocks/analytics, host series analytics).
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
3. Create LiveKit Cloud project (or self-host), set env vars above,
   rebuild dev/preview app once, verify media on two devices;
   recording (Egress) optional.
4. Stripe Connect host onboarding + payouts; membership billing — **check
   app-store billing rules first** (digital subscription may require IAP or
   web signup).
5. Host badge cache in object storage (local cache built); host the share landing pages on the
   registered domain (rich previews already generated locally).
6. Push/email reminders beyond on-device local notifications. (Moderation, AI starter hosts + co-pilot, and
   local analytics are built; production still needs real accounts,
   human review operations, and a real AI provider if/when wanted.)
7. Tests (payments, time zones, permissions), security review, store launch.

Cloud cost shape at MVP scale: ~$75–150/month + payment processing.
LiveKit session media cost is cents per session (audio-first design).
