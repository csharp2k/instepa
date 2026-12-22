import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, I18nManager, Image, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as Linking from 'expo-linking';
import { getCalendars, getLocales } from 'expo-localization';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { LANGS, TEMPLATES } from './src/data';
import { repository, seedState } from './src/services';
import { SWIPE_BACK_PAN_CONFIG, badgeProgress, earningsHelper, isSwipeBack, mediaConfig, shouldAutoCheckin, shouldClaimSwipeBack, shouldConsumeSystemBack, type MediaStatus,
  spamCheck, visibleAfterBlocks, makeReport, hostQueue, makeEvent, seriesFunnel, routineStats,
  guidanceForDay, normalizeGuidancePlan, duplicateActivity, isAiActivity, copilotSuggest, sharePostCopy, nextSeriesSuggestion,
  type Report, type AnalyticsEvent, type AnalyticsEventKind,
  CATEGORIES, searchActivities, rankActivities, type Category, type SortMode,
  sessionLifecycle, sessionTimesForToday, formatCountdown,
  hostProfile, formatDuration, validateAttachment, attachmentForStorage,
  planLocalReminders } from './src/domain';
import { LiveClassroom } from './src/classroom/LiveClassroom';
import { autoCheckin, fetchClassroomToken, postRoomMessage, setAttendeeAv, type ClassroomToken } from './src/services/classroom';
import { shareActivityInvite, shareBadgeImage, shareBadgeLink } from './src/services/badgeShare';
import { scheduleLocalReminders, cancelLocalReminders } from './src/services/localReminders';
import { direction, formatDate, formatMoney, formatNumber, formatTimeLabel, isRTL, makeT, resolveLang, type TFunction } from './src/i18n';
import { activityWebLink, parseDeepLink } from './src/links';
import { Activity, Attachment, ChatMsg, Lang, Post } from './src/types';
import { T } from './src/theme';

// Instepa MVP — data via repository layer (src/services): local persistence
// by default, local backend when EXPO_PUBLIC_API_URL is set, Supabase when
// EXPO_PUBLIC_SUPABASE_URL is set. See README.
type Tab = 'explore' | 'host' | 'following' | 'joining';
type Screen = { kind: 'tabs' } | { kind: 'activity'; id: string } | { kind: 'room'; id: string }
  | { kind: 'start' } | { kind: 'me' } | { kind: 'badge'; id: string } | { kind: 'host'; id: string };

export default function App() {
  const [tab, setTab] = useState<Tab>('explore');
  const [screen, setScreen] = useState<Screen>({ kind: 'tabs' });
  const [history, setHistory] = useState<Screen[]>([]);
  // Forward navigation pushes the current screen; Back (button or
  // swipe-right) pops it. Tabs are the root: no history, Back does nothing.
  const navigate = (next: Screen) => { setHistory(h => [...h, screen]); setScreen(next); };
  const goBack = () => {
    if (history.length === 0) return;
    setScreen(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  // Swipe right = Back, anywhere on screen (not just the edge: the
  // extreme left edge is Android's system gesture-nav zone, and the
  // previous edge-only hitSlop never fired on a real phone). Native
  // path: gesture-handler v3 usePanGesture, activates only on rightward
  // travel, fails on vertical movement so ScrollView/taps keep working,
  // and does not cancel JS touches. JS fallback: PanResponder claiming
  // the responder late, only once a drag is clearly horizontal, so it
  // works over ScrollView/Pressable even if the native path misses.
  // A de-dupe window prevents both paths popping twice for one swipe.
  // See src/domain/gesture.ts for thresholds/tests.
  const lastSwipeBackAt = useRef(0);
  const swipeBack = () => {
    const now = Date.now();
    if (now - lastSwipeBackAt.current < 700) return;
    lastSwipeBackAt.current = now;
    goBackRef.current();
  };
  const swipeBackRef = useRef(swipeBack);
  swipeBackRef.current = swipeBack;
  const nativeSwipeFired = useRef(false);
  const checkNativeSwipe = (e: { translationX: number; translationY: number; velocityX: number; absoluteX: number }) => {
    if (nativeSwipeFired.current) return;
    if (isSwipeBack({
      dx: e.translationX,
      dy: e.translationY,
      vx: e.velocityX / 1000, // gesture-handler reports px/s; domain uses px/ms
      x0: e.absoluteX - e.translationX,
    })) {
      nativeSwipeFired.current = true;
      swipeBackRef.current();
    }
  };
  const swipeBackGesture = usePanGesture({
    ...SWIPE_BACK_PAN_CONFIG,
    runOnJS: true,
    cancelsTouchesInView: false,
    onBegin: () => { nativeSwipeFired.current = false; },
    onUpdate: checkNativeSwipe,
    onDeactivate: checkNativeSwipe, // release flick that crossed between frames
    onFinalize: () => { nativeSwipeFired.current = false; },
  });
  const fallbackStartX = useRef(Infinity);
  const fallbackFired = useRef(false);
  const swipeHandlers = useRef(PanResponder.create({
    // Claim late, in capture phase, only for clearly-horizontal drags.
    onMoveShouldSetPanResponderCapture: (evt, g) => {
      if (g.numberActiveTouches !== 1) return false;
      if (!shouldClaimSwipeBack({ dx: g.dx, dy: g.dy })) return false;
      fallbackStartX.current = evt.nativeEvent.pageX - g.dx;
      fallbackFired.current = false;
      return true;
    },
    onPanResponderMove: (_evt, g) => {
      if (fallbackFired.current) return;
      if (isSwipeBack({ dx: g.dx, dy: g.dy, vx: g.vx, x0: fallbackStartX.current })) {
        fallbackFired.current = true;
        swipeBackRef.current();
      }
    },
    onPanResponderRelease: (_evt, g) => {
      if (!fallbackFired.current && isSwipeBack({ dx: g.dx, dy: g.dy, vx: g.vx, x0: fallbackStartX.current })) {
        fallbackFired.current = true;
        swipeBackRef.current();
      }
    },
    onPanResponderTerminate: () => { fallbackFired.current = false; },
  })).current.panHandlers;
  // Android system Back: an edge swipe in gesture navigation is
  // intercepted by the OS and delivered as a system Back event, never
  // as an in-app touch. Wire it to the same history as "< Back":
  // pop when history exists, system default (exit) at the tabs root.
  const historyLengthRef = useRef(0);
  historyLengthRef.current = history.length;
  const onboardingRef = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!shouldConsumeSystemBack({ historyLength: historyLengthRef.current, onboarding: onboardingRef.current })) return false;
      goBackRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const seed = useRef(seedState()).current;
  const [joined, setJoined] = useState<Set<string>>(new Set(seed.joined));
  const [following, setFollowing] = useState<Set<string>>(new Set(seed.following));
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [membership, setMembership] = useState<'free' | 'monthly' | 'yearly'>(seed.membership);
  const [lang, setLang] = useState<Lang>('en');
  const [timezone, setTimezone] = useState('America/Vancouver');
  const [onboardingDone, setOnboardingDone] = useState(true); // until load says otherwise (no flash)
  const [showOnboarding, setShowOnboarding] = useState(false);
  onboardingRef.current = showOnboarding;
  const [interests, setInterests] = useState<string[]>([]);
  const [profile, setProfile] = useState({ name: '', email: '' });
  const [notice, setNotice] = useState('');
  const [justOnboarded, setJustOnboarded] = useState(false);
  const t = useMemo(() => makeT(lang), [lang]);
  const [onlyLang, setOnlyLang] = useState(true);
  const [feedTab, setFeedTab] = useState<'foryou' | 'new' | 'free' | 'paid'>('foryou');
  const [chat, setChat] = useState<ChatMsg[]>(seed.chat);
  const [posts, setPosts] = useState<Post[]>(seed.posts);
  const [acts, setActs] = useState<Activity[]>(seed.activities);
  const [reminder, setReminder] = useState(true);
  const [reflections, setReflections] = useState<Record<string, string>>({});
  const [reminderNote, setReminderNote] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [sort, setSort] = useState<SortMode>('foryou');
  const [blocked, setBlocked] = useState<string[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsEvent[]>([]);
  const track = (kind: AnalyticsEventKind, activityId?: string, day?: number) =>
    setAnalytics(ev => [...ev, makeEvent(kind, 'me', activityId, day)]);
  const report = (targetKind: Report['targetKind'], targetId: string, activityId?: string) => {
    setReports(r => [...r, makeReport({ reporterId: 'me', targetKind, targetId, activityId, reason: 'other' })]);
    setNotice(t('mod.reported'));
  };
  const block = (authorId: string) => { setBlocked(b => [...new Set([...b, authorId])]); setNotice(t('mod.blocked')); };

  const hydrated = useRef(false);
  useEffect(() => { // load persisted / backend state once
    repository.load().then(st => {
      if (!st) return;
      setActs(st.activities); setJoined(new Set(st.joined)); setFollowing(new Set(st.following));
      setLiked(new Set(st.liked)); setMembership(st.membership); setLang(st.lang);
      setTimezone(st.timezone || 'America/Vancouver');
      setOnboardingDone(st.onboarding?.done ?? true); setInterests(st.onboarding?.interests ?? []);
      setProfile(st.profile ?? { name: '', email: '' });
      if (!(st.onboarding?.done ?? true)) setShowOnboarding(true);
      setChat(st.chat); setPosts(st.posts); setBlocked(st.blockedUsers ?? []); setReports(st.reports ?? []); setAnalytics(st.analytics ?? []); setReflections(st.reflections ?? {}); setReminder(st.remindersEnabled ?? true); hydrated.current = true;
    }).catch(() => { hydrated.current = true; });
  }, []);
  useEffect(() => { // persist on change (after hydration)
    if (!hydrated.current) return;
    repository.save({ activities: acts, joined: [...joined], following: [...following], liked: [...liked],
      membership, lang, timezone, chat, posts, checkinDays: seed.checkinDays,
      onboarding: { done: onboardingDone, interests }, profile,
      blockedUsers: blocked, reports, analytics, reflections, remindersEnabled: reminder }).catch(() => {});
  }, [acts, joined, following, liked, membership, lang, timezone, chat, posts, onboardingDone, interests, profile, blocked, reports, analytics, reflections, reminder]);

  // RTL: native layout direction follows preferred language (Arabic);
  // root `direction` style + web dir attribute make it apply immediately
  // in dev/web without waiting for a native reload.
  useEffect(() => {
    try { I18nManager.allowRTL(true); if (I18nManager.isRTL !== isRTL(lang)) I18nManager.forceRTL(isRTL(lang)); } catch { /* web */ }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = direction(lang);
      document.documentElement.lang = lang;
    }
    setOnlyLang(true); // Explore filter follows preferred language
  }, [lang]);

  // Deep links: instepa://a/<id> (?badge=n), https://instepa.app/a/<id>,
  // instepa://host/<id>. useLinkingURL covers cold + warm start.
  const linkingUrl = Linking.useLinkingURL();
  const handledLink = useRef('');
  useEffect(() => {
    if (!linkingUrl || linkingUrl === handledLink.current) return;
    if (!/instepa(\.app)?:|instepa\.app\//.test(linkingUrl) && !linkingUrl.includes('/--/')) return;
    handledLink.current = linkingUrl;
    const link = parseDeepLink(linkingUrl);
    if (link.kind === 'activity') {
      const a = acts.find(x => x.id === link.id);
      if (a) { setShowOnboarding(false); setScreen(link.badgeDay ? { kind: 'badge', id: a.id } : { kind: 'activity', id: a.id }); setHistory([]); return; }
    }
    if (link.kind === 'host') {
      const a = acts.find(x => x.hostId === link.id);
      if (a) { setShowOnboarding(false); setScreen({ kind: 'host', id: link.id }); setHistory([]); return; }
    }
    setNotice(t('link.unknown')); setTab('explore'); setScreen({ kind: 'tabs' });
  }, [linkingUrl, acts, t]);

  const suggested = acts.find(a => interests.some(i => a.id.includes(i) || a.title.toLowerCase().includes(i)))
    ?? acts.find(a => a.id === 'med');
  const finishOnboarding = () => { setOnboardingDone(true); setJustOnboarded(true); setShowOnboarding(false); setTab('explore'); setScreen({ kind: 'tabs' }); setHistory([]); };

  const byId = (id: string) => acts.find(a => a.id === id)!;
  const toggle = (s: Set<string>, v: string) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const nextRoutine = acts.find(a => joined.has(a.id) && !a.finished);
  const feed = useMemo(() => {
    let list = acts.filter(a => (a.mine || !blocked.includes(a.hostId)) && (!onlyLang || a.language === lang || a.mine));
    if (feedTab === 'free') list = list.filter(a => a.price === 0);
    if (feedTab === 'paid') list = list.filter(a => a.price > 0);
    list = searchActivities(list, query, category, lang);
    return rankActivities(list, feedTab === 'new' ? 'new' : sort);
  }, [acts, feedTab, onlyLang, lang, blocked, query, category, sort]);
  const openHost = (hostId: string) => navigate({ kind: 'host', id: hostId });
  // On-device local reminders (no push server): reschedule when joined/
  // hosted set, language, timezone or toggle changes.
  useEffect(() => {
    if (!hydrated.current) return;
    if (!reminder) { cancelLocalReminders(); setReminderNote(''); return; }
    const plans = planLocalReminders({ activities: acts, joined, timezone, enabled: reminder });
    scheduleLocalReminders(plans, plan => t(plan.kind === 'host' ? 'remind.bodyHost' : 'remind.bodyAttendee', { min: plan.minutesBefore, title: plan.title }))
      .then(r => setReminderNote(r.ok ? t('remind.scheduled', { n: r.scheduled }) : t(r.reason === 'denied' ? 'remind.denied' : 'remind.unsupported')))
      .catch(() => setReminderNote(t('remind.unsupported')));
  }, [reminder, acts, joined, timezone, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <GestureHandlerRootView style={s.root}>
    <GestureDetector gesture={swipeBackGesture}>
    <View style={[s.root, { direction: direction(lang) }]} {...swipeHandlers}>
      <StatusBar style="dark" />
      {showOnboarding && <Onboarding t={t} lang={lang} setLang={setLang} timezone={timezone} setTimezone={setTimezone}
        interests={interests} setInterests={setInterests} profile={profile} setProfile={setProfile}
        suggested={suggested} finish={finishOnboarding} />}
      {!showOnboarding && notice !== '' && (<Pressable style={s.notice} onPress={() => setNotice('')}>
        <Text style={s.pillText}>{notice} ✕</Text></Pressable>)}
      {!showOnboarding && screen.kind === 'tabs' && (<>
        {tab === 'explore' && <Explore t={t} lang={lang} timezone={timezone} suggested={justOnboarded ? suggested : undefined}
          openSuggested={(id: string) => navigate({ kind: 'activity', id })}
          feed={feed} feedTab={feedTab} setFeedTab={setFeedTab} onlyLang={onlyLang} query={query} setQuery={setQuery} category={category} setCategory={setCategory} sort={sort} setSort={setSort} openHost={openHost}
          setOnlyLang={setOnlyLang} nextRoutine={nextRoutine} reminder={reminder} setReminder={setReminder}
          liked={liked} setLiked={setLiked} toggle={toggle}
          open={(id: string) => navigate({ kind: 'activity', id })} me={() => navigate({ kind: 'me' })}
          joinSession={(id: string) => navigate({ kind: 'room', id })} />}
        {tab === 'host' && <Host t={t} lang={lang} acts={acts.filter(a => a.mine)} membership={membership}
          analytics={analytics} reports={reports}
          removeContent={(itemId: string) => { setPosts(posts.map(x => x.id === itemId ? { ...x, removed: true } : x));
            setChat(chat.map(x => x.id === itemId ? { ...x, removed: true } : x));
            setReports(reports.map(r => r.targetId === itemId ? { ...r, status: 'actioned' as const } : r)); setNotice(t('mod.removed')); }}
          duplicate={(a: Activity) => { const copy = duplicateActivity(a, 'new' + Date.now()); setActs([copy, ...acts]); track('host_create', copy.id); repository.createActivity(copy).catch(() => {}); }}
          open={(id: string) => navigate({ kind: 'activity', id })} start={() => navigate({ kind: 'start' })}
          me={() => navigate({ kind: 'me' })} />}
        {tab === 'following' && <SimpleList t={t} lang={lang} timezone={timezone} title={t('tab.following')} acts={acts.filter(a => following.has(a.hostId))}
          open={(id: string) => navigate({ kind: 'activity', id })} openHost={openHost} empty={t('following.empty')} />}
        {tab === 'joining' && <Joining t={t} lang={lang} acts={acts.filter(a => joined.has(a.id))} nextRoutine={nextRoutine}
          open={(id: string) => navigate({ kind: 'activity', id })} openHost={openHost} joinSession={(id: string) => navigate({ kind: 'room', id })} />}
        <TabBar t={t} tab={tab} setTab={setTab} start={() => navigate({ kind: 'start' })} />
      </>)}
      {!showOnboarding && screen.kind === 'activity' && <ActivityScreen t={t} lang={lang} a={byId(screen.id)} joined={joined.has(screen.id)}
        following={following.has(byId(screen.id).hostId)} posts={posts} setPosts={setPosts}
        blocked={blocked} report={report} block={block} openHost={openHost}
        back={goBack} onJoin={() => { const joining = !joined.has(screen.id); setJoined(toggle(joined, screen.id));
          if (joining) track(analytics.some(e => e.activityId === screen.id && (e.kind === 'join' || e.kind === 'repeat_join')) ? 'repeat_join' : 'join', screen.id);
          (joining ? repository.join(screen.id) : repository.exit(screen.id)).catch(() => {}); }}
        onFollow={() => setFollowing(toggle(following, byId(screen.id).hostId))}
        joinSession={() => navigate({ kind: 'room', id: screen.id })} />}
      {!showOnboarding && screen.kind === 'room' && <Room t={t} lang={lang} timezone={timezone} a={byId(screen.id)} chat={chat} setChat={setChat}
        blocked={blocked} report={report} block={block} track={track} openHost={openHost}
        reflection={reflections[`${screen.id}:${byId(screen.id).currentDay ?? 1}`] ?? ''}
        saveReflection={(text: string) => setReflections(r => ({ ...r, [`${screen.id}:${byId(screen.id).currentDay ?? 1}`]: text }))}
        shareBadge={() => navigate({ kind: 'badge', id: screen.id })}
        runAgain={() => { const copy = duplicateActivity(byId(screen.id), 'new' + Date.now()); setActs([copy, ...acts]); track('host_create', copy.id); repository.createActivity(copy).catch(() => {}); setTab('host'); setHistory([]); setScreen({ kind: 'tabs' }); }}
        rejoin={() => { setJoined(new Set([...joined, screen.id])); track('repeat_join', screen.id); setNotice(t('life.rejoin')); }}
        back={goBack} badge={() => navigate({ kind: 'badge', id: screen.id })} />}
      {!showOnboarding && screen.kind === 'badge' && <BadgeScreen t={t} lang={lang} a={byId(screen.id)} back={goBack}
        track={track} />}
      {!showOnboarding && screen.kind === 'start' && <Start t={t} lang={lang} membership={membership} back={goBack}
        create={(a: Activity) => { setActs([a, ...acts]); track('host_create', a.id); repository.createActivity(a).catch(() => {}); setTab('host'); setHistory([]); setScreen({ kind: 'tabs' }); }} />}
      {!showOnboarding && screen.kind === 'host' && <HostProfileScreen t={t} lang={lang} acts={acts} hostId={screen.id}
        analytics={analytics} following={following.has(screen.id)}
        onFollow={() => setFollowing(toggle(following, screen.id))}
        open={(id: string) => navigate({ kind: 'activity', id })} back={goBack} />}
      {!showOnboarding && screen.kind === 'me' && <Me t={t} acts={acts} joined={joined} membership={membership}
        reminder={reminder} setReminder={setReminder} reminderNote={reminderNote}
        analytics={analytics} blocked={blocked}
        setMembership={(m: any) => { if (m !== 'free') track('membership_intent'); setMembership(m); }}
        lang={lang} setLang={setLang} timezone={timezone} setTimezone={setTimezone} profile={profile}
        replay={() => setShowOnboarding(true)} back={goBack}
        badge={(id: string) => navigate({ kind: 'badge', id })} />}
    </View>
    </GestureDetector>
    </GestureHandlerRootView>
  );
}

function Header({ me, lang, onlyLang, setOnlyLang, t }: any) {
  return (<View style={s.header}>
    <Text style={s.logo}>Instepa<Text style={{ color: T.red }}>.</Text></Text>
    <Pressable style={s.pill} onPress={() => setOnlyLang(!onlyLang)}>
      <Text style={s.pillText}>{onlyLang ? t('explore.onlyLang', { lang: LANGS.find((l: any) => l.code === lang)?.label }) : t('explore.allLangs')} ▾</Text></Pressable>
    <Text style={s.icon}>⌕</Text>
    <Pressable style={s.avatar} onPress={me}><Text style={{ color: '#fff', fontWeight: '800' }}>T</Text></Pressable>
  </View>);
}

function Explore(p: any) {
  const cols: Activity[][] = [[], []];
  p.feed.forEach((a: Activity, i: number) => cols[i % 2].push(a));
  return (<ScrollView contentContainerStyle={s.page}>
    <Header t={p.t} me={p.me} lang={p.lang} onlyLang={p.onlyLang} setOnlyLang={p.setOnlyLang} />
    <View style={s.row}>{(['foryou', 'new', 'free', 'paid'] as const).map(t => (
      <Pressable key={t} onPress={() => p.setFeedTab(t)}>
        <Text style={[s.feedTab, p.feedTab === t && s.feedTabOn]}>{p.t(('feed.' + t) as any)}</Text>
      </Pressable>))}</View>
    <TextInput style={[s.input, { marginVertical: 8 }]} value={p.query} onChangeText={p.setQuery}
      placeholder={p.t('search.placeholder')} autoCapitalize="none" />
    <View style={[s.row, { flexWrap: 'wrap' }]}>{CATEGORIES.map(c => (
      <Pressable key={c} style={[s.pill, p.category === c && s.pillOn]} onPress={() => p.setCategory(c)}>
        <Text style={s.pillText}>{p.t(('cat.' + c) as any)}</Text></Pressable>))}</View>
    <View style={[s.row, { flexWrap: 'wrap', marginTop: 8 }]}>{(['soon', 'likes', 'attendees', 'new'] as const).map(m => (
      <Pressable key={m} style={[s.pill, p.sort === m && s.pillOn]} onPress={() => p.setSort(m)}>
        <Text style={s.pillText}>{p.t(('sort.' + m) as any)}</Text></Pressable>))}
      <Text style={s.muted}>{p.t('search.results', { n: p.feed.length })}</Text></View>
    {p.feed.length === 0 && <View style={s.endCard}><Text style={s.body}>{p.t('search.empty')}</Text></View>}
    {p.suggested && (<Pressable style={s.hero} onPress={() => p.openSuggested(p.suggested.id)}>
      <Text style={s.heroKicker}>{p.t('onb.suggested')}</Text>
      <Text style={s.heroTitle}>{p.suggested.emoji} {p.suggested.title}</Text>
      <Text style={s.muted}>{formatTimeLabel(p.lang, p.suggested.timeLabel, p.timezone)} · {p.t('explore.minDays', { min: p.suggested.minutes, days: p.suggested.days })}</Text>
    </Pressable>)}
    {p.nextRoutine && (<View style={s.hero}>
      <Text style={s.heroKicker}>{p.t('explore.nextRoutine')}</Text>
      <Text style={s.heroTitle}>{p.nextRoutine.emoji} {p.nextRoutine.title}</Text>
      <Text style={s.muted}>{p.t('explore.today', { time: formatTimeLabel(p.lang, p.nextRoutine.timeLabel, p.timezone) })} · {formatDate(p.lang, new Date(), p.timezone)} · {p.t(p.nextRoutine.mode === 'live' ? 'mode.live' : 'mode.local')} · {p.t('explore.dayOf', { day: p.nextRoutine.currentDay, days: p.nextRoutine.days })}</Text>
      <View style={[s.row, { marginTop: 10 }]}>
        <Pressable style={s.redBtn} onPress={() => p.joinSession(p.nextRoutine.id)}><Text style={s.redBtnText}>{p.t('explore.joinSession')}</Text></Pressable>
        <Pressable style={s.pill} onPress={() => p.setReminder(!p.reminder)}>
          <Text style={s.pillText}>{p.t(p.reminder ? 'explore.reminderOn' : 'explore.reminderOff')}</Text></Pressable>
      </View></View>)}
    <View style={s.cols}>{cols.map((col, i) => (<View key={i} style={s.col}>
      {col.map(a => (<Pressable key={a.id} style={s.card} onPress={() => p.open(a.id)}>
        <View style={[s.cover, { backgroundColor: a.color }]}><Text style={{ fontSize: 44 }}>{a.emoji}</Text></View>
        <Text style={s.cardTitle}>{a.title}</Text>
        {isAiActivity(a) && <Text style={s.aiLabel}>{p.t('ai.label')}</Text>}
        <Text style={s.muted}>{a.mode === 'live' ? '●' : '◐'} {formatTimeLabel(p.lang, a.timeLabel, p.timezone)} · {p.t('explore.minDays', { min: a.minutes, days: a.days })}</Text>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Pressable onPress={() => p.openHost(a.hostId)}><Text style={s.muted}>{isAiActivity(a) ? p.t('ai.label') : a.host}{a.price > 0 ? ' ◆' : ''}</Text></Pressable>
          <Pressable onPress={() => p.setLiked(p.toggle(p.liked, a.id))}>
            <Text>{p.liked.has(a.id) ? '❤️' : '🤍'} {formatNumber(p.lang, a.likes + (p.liked.has(a.id) ? 1 : 0))}</Text></Pressable>
        </View>
        {a.price > 0 && <Text style={s.price}>{formatMoney(p.lang, a.price)}{a.firstFree ? ` · ${p.t('explore.firstFree')}` : ''}</Text>}
      </Pressable>))}
    </View>))}</View>
    <View style={s.endCard}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: T.ink }}>{p.t('explore.caughtUp')}</Text>
      <Text style={s.muted}>{p.t('explore.noScroll')}</Text>
      {p.nextRoutine && <Pressable style={[s.redBtn, { marginTop: 10 }]} onPress={() => p.joinSession(p.nextRoutine.id)}>
        <Text style={s.redBtnText}>{p.t('explore.joinSession')}</Text></Pressable>}
    </View>
  </ScrollView>);
}

function ActivityScreen(p: any) {
  const [tab, setTab] = useState<'overview' | 'discussion'>('overview');
  const [confirmExit, setConfirmExit] = useState(false);
  const [draft, setDraft] = useState('');
  const [spamNote, setSpamNote] = useState('');
  const a: Activity = p.a;
  const canEnter = p.joined || a.mine;
  return (<View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.page}>
      <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
      <View style={[s.coverBig, { backgroundColor: a.color }]}><Text style={{ fontSize: 72 }}>{a.emoji}</Text></View>
      <Text style={s.h1}>{a.title}</Text>
      {isAiActivity(a) && <Text style={s.aiLabel}>{p.t('ai.label')} — {p.t('ai.note')}</Text>}
      <Pressable onPress={() => p.openHost(a.hostId)}><Text style={s.muted}>{a.host}{a.price > 0 ? ` · ${p.t('common.paidMember')}` : ''} · {p.t('common.joinedCount', { n: formatNumber(p.lang, a.attendees) })} · ❤️ {formatNumber(p.lang, a.likes)}</Text></Pressable>
      <View style={[s.row, { marginVertical: 12 }]}>
        {(['overview', 'discussion'] as const).map(t => (
          <Pressable key={t} style={[s.seg, tab === t && s.segOn]} onPress={() => setTab(t)}>
            <Text style={[s.segText, tab === t && { color: '#fff' }]}>{p.t(t === 'overview' ? 'activity.overview' : 'activity.discussion')}</Text>
          </Pressable>))}
        <Pressable style={s.pill} onPress={p.onFollow}><Text style={s.pillText}>{p.t(p.following ? 'activity.following' : 'activity.follow')}</Text></Pressable>
        <Pressable style={s.pill} onPress={() => shareActivityInvite(a, p.lang)}><Text style={s.pillText}>{p.t('activity.share')}</Text></Pressable>
      </View>
      {tab === 'overview' ? (<>
        <Text style={s.body}>{a.description}</Text>
        <Text style={s.body}>🕐 {formatTimeLabel(p.lang, a.timeLabel)} · {p.t('explore.minDays', { min: a.minutes, days: a.days })} · {p.t(a.mode === 'live' ? 'mode.liveLong' : 'mode.localLong')}</Text>
        <Text style={s.body}>{p.t(('guidance.' + a.guidance) as any)} — {a.instructions}</Text>
        <Text style={s.body}>{a.price === 0 ? p.t('common.free') : `${p.t('activity.priceSeries', { price: formatMoney(p.lang, a.price) })}${a.firstFree ? ` · ${p.t('activity.firstClassFree')}` : ''}`}</Text>
        {(a.finished || (a.doneDays ?? 0) >= a.days) && <Text style={s.body}>{p.t('activity.nextSeries', { title: nextSeriesSuggestion(a).title, days: nextSeriesSuggestion(a).days })}</Text>}
        {!a.mine && <View style={[s.row, { flexWrap: 'wrap', marginTop: 8 }]}>
          <Pressable style={s.pill} onPress={() => p.report('activity', a.id, a.id)}><Text style={s.pillText}>{p.t('mod.reportActivity')}</Text></Pressable>
          <Pressable style={s.pill} onPress={() => p.report('host', a.hostId, a.id)}><Text style={s.pillText}>{p.t('mod.reportHost')}</Text></Pressable>
          <Pressable style={s.pill} onPress={() => p.block(a.hostId)}><Text style={s.pillText}>{p.t('mod.block')} {a.host}</Text></Pressable>
        </View>}
        {a.doneDays != null && <Text style={s.body}>{p.t('activity.progress', { done: a.doneDays, days: a.days })} {'●'.repeat(a.doneDays)}{'○'.repeat(Math.max(0, a.days - a.doneDays))}</Text>}
      </>) : (<>
        <Text style={s.muted}>{p.t('activity.discussionHint')}</Text>
        {visibleAfterBlocks<Post>(p.posts.filter((x: Post) => !x.removed), p.blocked).map((post: Post) => (<View key={post.id} style={s.post}>
          <Text style={{ fontWeight: '700', color: T.ink }}>{post.from}{post.host ? ` · ${p.t('activity.hostTag')}` : ''}</Text>
          <Text style={s.body}>{post.text}</Text><Text style={s.muted}>🤍 {post.likes}</Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Pressable onPress={() => p.report('discussion_post', post.id, a.id)}><Text style={s.muted}>{p.t('mod.report')}</Text></Pressable>
            {post.authorId && post.authorId !== 'me' && <Pressable onPress={() => p.block(post.authorId)}><Text style={s.muted}>{p.t('mod.block')}</Text></Pressable>}
            {a.mine && <Pressable onPress={() => p.setPosts(p.posts.map((x: Post) => x.id === post.id ? { ...x, removed: true } : x))}><Text style={s.muted}>{p.t('mod.remove')}</Text></Pressable>}
          </View></View>))}
        {spamNote !== '' && <Text style={{ color: T.red, fontWeight: '700' }}>{spamNote}</Text>}
        <View style={s.row}>
          <TextInput style={s.input} value={draft} onChangeText={setDraft} placeholder={p.t('activity.discussionPlaceholder')} />
          <Pressable style={s.redBtn} onPress={() => {
            const recent = p.posts.filter((x: Post) => x.authorId === 'me').map((x: Post) => ({ text: x.text, at: x.at ?? 0 }));
            const verdict = spamCheck(draft, recent);
            if (!verdict.ok) { setSpamNote(p.t(('mod.spam' + (verdict.reason === 'links' ? 'Links' : verdict.reason === 'repetition' ? 'Repetition' : verdict.reason === 'rate' ? 'Rate' : verdict.reason === 'shouting' ? 'Shouting' : 'Empty')) as any)); return; }
            setSpamNote(''); p.setPosts([...p.posts, { id: Date.now() + '', from: 'You', authorId: 'me', text: draft, likes: 0, at: Date.now() }]); setDraft('');
          }}>
            <Text style={s.redBtnText}>{p.t('activity.post')}</Text></Pressable>
        </View>
      </>)}
    </ScrollView>
    <View style={s.footer}>
      {canEnter ? (<View style={s.row}>
        <Text style={s.joinedText}>{p.t('activity.joined')}</Text>
        {!a.mine && <Pressable onPress={() => { if (confirmExit) { p.onJoin(); setConfirmExit(false); } else setConfirmExit(true); }}>
          <Text style={[s.exitText, confirmExit && { color: T.red }]}>
            {confirmExit ? p.t(a.price > 0 ? 'activity.exitConfirmPaid' : 'activity.exitConfirm') : p.t('activity.exit')}</Text>
        </Pressable>}
      </View>) : (
        <Pressable style={s.tealBtn} onPress={p.onJoin}><Text style={s.redBtnText}>{p.t('activity.join')}{a.price > 0 ? ` · ${formatMoney(p.lang, a.price)}${a.firstFree ? ` (${p.t('explore.firstFree')})` : ''}` : ` · ${p.t('common.free')}`}</Text></Pressable>)}
      <Pressable style={[s.redBtn, !canEnter && s.disabled]} disabled={!canEnter} onPress={p.joinSession}>
        <Text style={s.redBtnText}>{p.t(canEnter ? 'explore.joinSession' : 'activity.joinSessionLocked')}</Text></Pressable>
      {!canEnter && <Text style={s.muted}>{p.t('activity.joinFirst')}</Text>}
    </View>
  </View>);
}

function VoiceNote({ uri, durationMs, t }: { uri?: string; durationMs?: number; t: TFunction }) {
  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);
  if (!uri) return <Text style={s.body}>🎙 {t('room.voiceNote', { duration: formatDuration(durationMs) })}</Text>;
  return (<View style={s.row}>
    <Pressable style={s.pill} onPress={() => { if (status.playing) player.pause(); else { if (status.didJustFinish) player.seekTo(0); player.play(); } }}>
      <Text style={s.pillText}>{t(status.playing ? 'room.pause' : 'room.play')}</Text></Pressable>
    <Text style={s.muted}>🎙 {formatDuration(durationMs ?? (status.duration ? status.duration * 1000 : undefined))}</Text>
  </View>);
}

function Room(p: any) {
  const [draft, setDraft] = useState('');
  const [spamNote, setSpamNote] = useState('');
  const [attachNote, setAttachNote] = useState('');
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [allowAV, setAllowAV] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [checkedIn, setCheckedIn] = useState(false);
  const [presence, setPresence] = useState<string[]>([]);
  const [token, setToken] = useState<ClassroomToken | undefined>();
  const [now, setNow] = useState(() => new Date());
  const [reflectionDraft, setReflectionDraft] = useState(p.reflection ?? '');
  const [reflectionSaved, setReflectionSaved] = useState(false);
  const cfg = useMemo(() => mediaConfig(process.env), []);
  const [mediaStatus, setMediaStatus] = useState<MediaStatus>(cfg.mode === 'live' ? 'connecting' : 'preview');
  const [mediaNote, setMediaNote] = useState(cfg.mode === 'live' ? p.t('room.connecting') : cfg.reason);
  const a: Activity = p.a;
  const isHost = !!a.mine;
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: 'document' });
  const recorderState = useAudioRecorderState(recorder, 250);

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  const times = useMemo(() => sessionTimesForToday(a, p.timezone ?? 'America/Vancouver', now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [a.id, a.timeLabel, a.minutes, p.timezone, now.getDate()]);
  const life = sessionLifecycle({ activity: a, now, startsAt: times.startsAt, endsAt: times.endsAt,
    checkedIn, hostPresent: isHost || started, manuallyStarted: started, manuallyEnded: ended });
  const lifeText = life.state === 'live' ? p.t('life.live', { time: formatCountdown(life.msUntilEnd) })
    : life.state === 'late-grace' ? p.t('life.lateGrace', { time: formatCountdown(life.msUntilEnd + 5 * 60_000) })
    : life.state === 'host-no-show' ? p.t('life.hostNoShow')
    : life.state === 'checkin-open' ? p.t('life.checkinOpen', { time: formatCountdown(life.msUntilStart) })
    : life.state === 'lobby' ? p.t('life.lobby', { time: formatCountdown(life.msUntilStart) })
    : life.state === 'upcoming' ? p.t('life.upcoming', { time: formatCountdown(life.msUntilStart) })
    : life.state === 'series-complete' ? p.t('life.seriesComplete')
    : life.state === 'missed' ? p.t('life.missed') : p.t('life.ended');

  useEffect(() => {
    if (cfg.mode !== 'live') return;
    let cancelled = false;
    fetchClassroomToken(a.id, a.currentDay)
      .then(t => { if (!cancelled) { setToken(t); setAllowAV(t.attendeeAvAllowed); } })
      .catch(e => { if (!cancelled) { setMediaStatus('error'); setMediaNote(p.t('room.mediaUnavailable', { error: e.message })); } });
    return () => { cancelled = true; };
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const doCheckin = () => {
    if (checkedIn) return;
    setCheckedIn(true);
    const day = a.currentDay ?? 1;
    p.track(day === 1 ? 'day1_checkin' : 'session_checkin', a.id, day);
    if ((a.doneDays ?? 0) + 1 >= a.days) p.track('series_completion', a.id, day);
    autoCheckin(a.id, day);
  };
  const startSession = () => {
    if (started) { setStarted(false); setEnded(true); return; }
    setEnded(false); setStarted(true);
    if (shouldAutoCheckin({ started: true, present: true, alreadyCheckedIn: checkedIn })) doCheckin();
  };
  const toggleAllowAV = () => {
    const next = !allowAV; setAllowAV(next);
    if (isHost) setAttendeeAv(a.id, next);
  };
  const send = (kind: ChatMsg['kind'], text: string, attachment?: Attachment) => {
    const stored = attachmentForStorage(attachment);
    p.setChat([...p.chat, { id: Date.now() + '', from: 'You', authorId: 'me', text, kind, at: Date.now(), attachment: stored }]);
    postRoomMessage(a.id, text, kind, attachment); // texting/pictures/voice always allowed
  };
  const attachPicture = async (source: 'library' | 'camera') => {
    try {
      const perm = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { setAttachNote(p.t('room.permissionDenied')); return; }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const attachment: Attachment = {
        uri: asset.uri, mimeType: asset.mimeType ?? 'image/jpeg', fileName: asset.fileName ?? undefined,
        fileSize: asset.fileSize ?? undefined, width: asset.width, height: asset.height,
        dataUrl: asset.base64 ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}` : undefined,
      };
      if (!validateAttachment('picture', attachment).ok) { setAttachNote(p.t('room.attachFailed')); return; }
      setAttachNote(''); send('picture', p.t('room.picture'), attachment);
    } catch { setAttachNote(p.t('room.attachFailed')); }
  };
  const toggleRecord = async () => {
    try {
      if (recorderState.isRecording) {
        const durationMs = recorderState.durationMillis;
        await recorder.stop();
        const uri = recorder.uri ?? undefined;
        if (!uri) { setAttachNote(p.t('room.attachFailed')); return; }
        const attachment: Attachment = { uri, mimeType: 'audio/m4a', durationMs };
        if (!validateAttachment('voice', attachment).ok) { setAttachNote(p.t('room.attachFailed')); return; }
        setAttachNote(''); send('voice', p.t('room.voiceNote', { duration: formatDuration(durationMs) }), attachment);
        return;
      }
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) { setAttachNote(p.t('room.permissionDenied')); return; }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch { setAttachNote(p.t('room.attachFailed')); }
  };
  const previewStage = (<>
    <View style={[s.stage, { backgroundColor: a.color }]}>
      <Text style={{ fontSize: 64 }}>{a.emoji}</Text>
      <Pressable onPress={() => p.openHost(a.hostId)}>
        <Text style={{ fontWeight: '800', color: T.ink }}>{a.host} · {p.t(a.guidance === 'video' ? 'room.liveVideo' : a.guidance === 'audio' ? 'room.audioGuide' : 'room.instructions')}</Text></Pressable>
      <Text style={{ fontWeight: '900', color: T.ink, fontSize: 17 }}>{lifeText}</Text>
      <Text style={s.muted}>{p.t('room.todayGuidance')}: {guidanceForDay(a).title}</Text>
      <Text style={s.muted}>{guidanceForDay(a).instructions}</Text>
      {guidanceForDay(a).mediaUrl ? <Text style={s.muted}>{p.t('room.guidanceMedia', { url: guidanceForDay(a).mediaUrl })}</Text> : null}
      <Text style={s.muted}>{p.t('room.localPreview', { note: mediaNote })}</Text>
    </View>
    <View style={s.tiles}>{['Ana', 'Ben', 'Cho', 'Dee', 'Eli', 'Fay'].map(n => (
      <View key={n} style={s.tile}><Text style={{ fontSize: 22 }}>🙂</Text>
        <Text style={s.muted}>{n}{life.isLive ? ` · ${p.t('room.online')}` : ''}</Text></View>))}</View>
  </>);
  return (<View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Pressable onPress={p.back}><Text style={s.back}>‹ {a.title}</Text></Pressable>
        <View style={s.row}>
          <Pressable style={s.pill} onPress={() => {}}><Text style={s.pillText}>💬 {p.chat.length}</Text></Pressable>
          <Pressable style={s.badgeMini} onPress={p.badge}>
            <Text style={{ fontSize: 20 }}>{a.emoji}</Text>
            <Text style={s.badgeMiniText}>🏅 {(a.doneDays ?? 0) + (checkedIn ? 1 : 0)}/{a.days}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={s.muted}>
        {lifeText} · {mediaStatus === 'live' ? `${p.t('room.live', { n: presence.length })}${checkedIn ? ` · ${p.t('room.checkedIn')}` : ''}`
          : mediaStatus === 'connecting' ? p.t('room.connecting')
          : `${p.t('room.preview')}${checkedIn ? ` · ${p.t('room.checkedIn')}` : ''}`}
      </Text>
      {token && mediaStatus !== 'error'
        ? <LiveClassroom url={token.url} token={token.token} activity={a} isHost={token.role === 'host'}
            attendeeAvAllowed={allowAV} micOn={micOn} camOn={camOn}
            onStatus={(st, msg) => { setMediaStatus(st); if (msg) setMediaNote(msg.startsWith('room.') ? p.t(msg as any) : msg); }}
            onPresence={setPresence} fallback={previewStage} />
        : previewStage}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pressable style={s.redBtn} onPress={startSession}>
          <Text style={s.redBtnText}>{p.t(started ? 'room.finish' : isHost ? 'room.startHost' : 'room.startCheckin')}</Text></Pressable>
        {life.canCheckIn && !checkedIn && <Pressable style={s.tealBtn} onPress={doCheckin}>
          <Text style={s.redBtnText}>{p.t('room.checkedIn')}</Text></Pressable>}
        {isHost && <Pressable style={s.pill} onPress={toggleAllowAV}>
          <Text style={s.pillText}>{p.t('room.allowAV', { state: p.t(allowAV ? 'room.allowed' : 'room.disabled') })}</Text></Pressable>}
        <Pressable style={s.pill} onPress={() => setMicOn(!micOn)}><Text style={s.pillText}>{p.t(micOn ? 'room.micOn' : 'room.micOff')}</Text></Pressable>
        <Pressable style={s.pill} onPress={() => setCamOn(!camOn)}><Text style={s.pillText}>{p.t(camOn ? 'room.camOn' : 'room.camOff')}</Text></Pressable>
        <Text style={s.muted}>{p.t('room.textAlways')}</Text>
      </View>
      {life.isEnded && (<View style={s.hero}>
        <Text style={s.heroTitle}>{life.state === 'series-complete' ? p.t('life.seriesComplete') : life.state === 'missed' ? p.t('life.missed') : p.t('life.ended')}</Text>
        {checkedIn && <Text style={s.body}>{p.t('life.badgeConfirmed', { day: life.day })}</Text>}
        {life.nextDay && <Text style={s.muted}>{p.t('life.nextSession', { day: life.nextDay, days: life.days, time: formatTimeLabel(p.lang, a.timeLabel, p.timezone) })}</Text>}
        <TextInput style={[s.input, { marginVertical: 8 }]} value={reflectionDraft}
          onChangeText={(v: string) => { setReflectionDraft(v); setReflectionSaved(false); }}
          placeholder={p.t('life.reflection')} />
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Pressable style={s.pill} onPress={() => { p.saveReflection(reflectionDraft); setReflectionSaved(true); }}>
            <Text style={s.pillText}>{p.t(reflectionSaved ? 'life.reflectionSaved' : 'life.saveReflection')}</Text></Pressable>
          <Pressable style={s.redBtn} onPress={p.shareBadge}><Text style={s.redBtnText}>{p.t('life.shareBadge')}</Text></Pressable>
          {life.seriesComplete && isHost && <Pressable style={s.pill} onPress={p.runAgain}><Text style={s.pillText}>{p.t('life.runAgain')}</Text></Pressable>}
          {life.seriesComplete && !isHost && <Pressable style={s.pill} onPress={p.rejoin}><Text style={s.pillText}>{p.t('life.rejoin')}</Text></Pressable>}
        </View>
      </View>)}
      <Text style={s.h2}>{p.t('room.conversations')}</Text>
      {visibleAfterBlocks<ChatMsg>(p.chat.filter((x: ChatMsg) => !x.removed), p.blocked).map((m: ChatMsg) => (<View key={m.id} style={s.post}>
        <Text style={{ fontWeight: '700', color: T.ink }}>{m.from}</Text>
        {m.kind === 'picture' && (m.attachment?.uri || m.attachment?.dataUrl)
          ? <Image source={{ uri: m.attachment.dataUrl ?? m.attachment.uri }} style={s.chatImage} resizeMode="cover" />
          : m.kind === 'voice'
            ? <VoiceNote uri={m.attachment?.uri} durationMs={m.attachment?.durationMs} t={p.t} />
            : <Text style={s.body}>{m.text}</Text>}
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Pressable onPress={() => p.report('room_message', m.id, a.id)}><Text style={s.muted}>{p.t('mod.report')}</Text></Pressable>
          {m.authorId && m.authorId !== 'me' && <Pressable onPress={() => p.block(m.authorId)}><Text style={s.muted}>{p.t('mod.block')}</Text></Pressable>}
          {isHost && <Pressable onPress={() => p.setChat(p.chat.map((x: ChatMsg) => x.id === m.id ? { ...x, removed: true } : x))}><Text style={s.muted}>{p.t('mod.remove')}</Text></Pressable>}
        </View></View>))}
      {spamNote !== '' && <Text style={{ color: T.red, fontWeight: '700' }}>{spamNote}</Text>}
      {attachNote !== '' && <Text style={{ color: T.red, fontWeight: '700' }}>{attachNote}</Text>}
      <Text style={s.muted}>{p.t('room.recordingHint')}</Text>
    </ScrollView>
    <View style={[s.footer, s.row]}>
      <Pressable onPress={() => attachPicture('library')}><Text style={s.icon}>🖼</Text></Pressable>
      <Pressable onPress={() => attachPicture('camera')}><Text style={s.icon}>📷</Text></Pressable>
      <Pressable style={s.pill} onPress={toggleRecord}>
        <Text style={s.pillText}>{recorderState.isRecording
          ? p.t('room.stopRecord', { duration: formatDuration(recorderState.durationMillis) })
          : p.t('room.record')}</Text></Pressable>
      <TextInput style={s.input} value={draft} onChangeText={setDraft} placeholder={p.t('room.placeholder')} />
      <Pressable style={s.redBtn} onPress={() => {
        const recent = p.chat.filter((x: ChatMsg) => x.authorId === 'me' && x.kind === 'text').map((x: ChatMsg) => ({ text: x.text, at: x.at ?? 0 }));
        const verdict = spamCheck(draft, recent);
        if (!verdict.ok) { setSpamNote(p.t(('mod.spam' + (verdict.reason === 'links' ? 'Links' : verdict.reason === 'repetition' ? 'Repetition' : verdict.reason === 'rate' ? 'Rate' : verdict.reason === 'shouting' ? 'Shouting' : 'Empty')) as any)); return; }
        setSpamNote(''); send('text', draft); setDraft('');
      }}>
        <Text style={s.redBtnText}>{p.t('room.send')}</Text></Pressable>
    </View>
  </View>);
}

function BadgeCard({ a, day, t, lang }: { a: Activity; day: number; t: TFunction; lang: Lang }) {
  const progress = badgeProgress(Array.from({ length: a.doneDays ?? 0 }, (_, i) => i + 1), a.days, a.currentDay ?? day);
  const earned = progress.statuses[day - 1] === 'earned';
  return (<View style={[s.badgeCard, !earned && { opacity: 0.55 }]}>
    <View style={[s.cover, { backgroundColor: a.color, height: 120 }]}><Text style={{ fontSize: 56 }}>{a.emoji}</Text></View>
    <View style={s.medallion}><Text style={{ fontWeight: '900', color: '#7A5200' }}>{earned ? `${day}/${a.days}` : '🔒'}</Text></View>
    <Text style={s.badgeHead}>{earned ? t('badge.achieved', { day, days: a.days }) : t('badge.dayStatus', { day, status: progress.statuses[day - 1] })}</Text>
    <Text style={s.cardTitle}>{a.title}</Text>
    <Text style={s.muted}>{t('common.withOthers', { host: a.host, n: formatNumber(lang, a.attendees) })}</Text>
    <Text style={{ letterSpacing: 3 }}>{Array.from({ length: a.days }, (_, i) => i < day ? '●' : '○').join('')}</Text>
    <Text style={s.muted}>{t('badge.tagline')} · {activityWebLink(a.id, day).replace('https://', '')} ▦</Text>
  </View>);
}

function BadgeScreen(p: any) {
  const a: Activity = p.a;
  const [day, setDay] = useState(Math.max(1, a.doneDays ?? 1));
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
    <Text style={s.h1}>{p.t('badge.title', { day, days: a.days })}</Text>
    <View style={[s.row, { alignItems: 'center' }]}>
      <Pressable onPress={() => setDay(Math.max(1, day - 1))}><Text style={s.arrow}>‹</Text></Pressable>
      <View style={{ flex: 1 }}><BadgeCard a={a} day={day} t={p.t} lang={p.lang} /></View>
      <Pressable onPress={() => setDay(Math.min(a.days, day + 1))}><Text style={s.arrow}>›</Text></Pressable>
    </View>
    <Text style={s.muted}>{p.t('badge.onlyThis')}</Text>
    <View style={[s.row, { marginTop: 10, flexWrap: 'wrap' }]}>
      <Pressable style={s.redBtn} onPress={() => { p.track('badge_share', a.id, day); shareBadgeImage(a, day, 'square', p.lang); }}><Text style={s.redBtnText}>{p.t('badge.sharePicture')}</Text></Pressable>
      <Pressable style={s.pill} onPress={() => { p.track('badge_share', a.id, day); shareBadgeImage(a, day, 'story', p.lang); }}><Text style={s.pillText}>{p.t('badge.story')}</Text></Pressable>
      <Pressable style={s.pill} onPress={() => { p.track('badge_share', a.id, day); shareBadgeLink(a, p.lang); }}><Text style={s.pillText}>{p.t('badge.shareLink')}</Text></Pressable>
    </View>
  </ScrollView>);
}

function HostProfileScreen(p: any) {
  const profile = hostProfile(p.acts, p.hostId, p.analytics);
  if (!profile) return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
    <Text style={s.body}>{p.t('hostPage.empty')}</Text></ScrollView>);
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
    <View style={[s.coverBig, { backgroundColor: profile.series[0]?.color ?? T.chip }]}>
      <Text style={{ fontSize: 64 }}>{profile.isAi ? '🤖' : '🙂'}</Text></View>
    <Text style={s.h1}>{profile.name}</Text>
    {profile.isAi && <Text style={s.aiLabel}>{p.t('ai.label')}</Text>}
    {profile.paidMember && <Text style={s.muted}>{p.t('common.paidMember')}</Text>}
    <Text style={s.body}>{p.t(profile.isAi ? 'hostPage.aiBio' : 'hostPage.bio')}</Text>
    <Text style={s.muted}>{p.t('hostPage.stats', { attendees: formatNumber(p.lang, profile.totalAttendees), likes: formatNumber(p.lang, profile.totalLikes), completions: profile.completions, shares: profile.badgeShares })}</Text>
    {!profile.mine && <Pressable style={[s.redBtn, { marginVertical: 12, alignSelf: 'flex-start' }]} onPress={p.onFollow}>
      <Text style={s.redBtnText}>{p.t(p.following ? 'hostPage.following' : 'hostPage.follow')}</Text></Pressable>}
    <Text style={s.h2}>{p.t('hostPage.series', { n: profile.series.length })}</Text>
    {profile.series.length === 0 && <Text style={s.muted}>{p.t('hostPage.empty')}</Text>}
    {profile.series.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{formatTimeLabel(p.lang, a.timeLabel)} · {p.t('explore.minDays', { min: a.minutes, days: a.days })} · {a.price === 0 ? p.t('common.free') : formatMoney(p.lang, a.price)}</Text></View>
    </Pressable>))}
  </ScrollView>);
}

function Host(p: any) {
  return (<ScrollView contentContainerStyle={s.page}>
    <Header t={p.t} me={p.me} lang={p.lang} onlyLang={false} setOnlyLang={() => {}} />
    <Text style={s.h1}>{p.t('host.title')}</Text>
    <View style={s.hero}>
      <Text style={s.heroKicker}>{p.t('host.kicker')}</Text>
      <Text style={s.body}>{p.membership === 'free' ? p.t('host.membershipFree') : p.t(p.membership === 'monthly' ? 'host.membershipMonthly' : 'host.membershipYearly', { price: formatMoney(p.lang, p.membership === 'monthly' ? 14.99 : 119.99) })}</Text>
      <Text style={s.body}>{p.t('host.earnings', { earned: formatMoney(p.lang, 734.51), pending: formatMoney(p.lang, 0) })}</Text>
      <Pressable style={[s.redBtn, { marginTop: 8 }]} onPress={p.start}><Text style={s.redBtnText}>{p.t('host.startTemplate')}</Text></Pressable>
    </View>
    <Text style={s.h2}>{p.t('analytics.hostTitle')}</Text>
    {p.acts.map((a: Activity) => { const f = seriesFunnel(p.analytics, a.id); return (
      <View key={'f' + a.id} style={s.post}><Text style={s.cardTitle}>{a.emoji} {a.title}</Text>
        <Text style={s.muted}>{p.t('analytics.joins')} {f.joins} · {p.t('analytics.day1')} {f.day1} · {p.t('analytics.completions')} {f.completions} · {p.t('analytics.badgeShares')} {f.badgeShares} · {p.t('analytics.repeat')} {f.repeatJoins}</Text>
        <Text style={s.muted}>{p.t('analytics.rates', { day1: f.day1Rate, completion: f.completionRate, share: f.badgeShareRate, repeat: f.repeatRate })}</Text>
        <Text style={s.muted}>{p.t('host.nextSeries', { title: nextSeriesSuggestion(a).title, days: nextSeriesSuggestion(a).days })}</Text>
      </View>); })}
    <Text style={s.h2}>{p.t('mod.queue')}</Text>
    {hostQueue(p.reports, p.acts.map((a: Activity) => a.id)).length === 0
      ? <Text style={s.muted}>{p.t('mod.queueEmpty')}</Text>
      : hostQueue(p.reports, p.acts.map((a: Activity) => a.id)).map((r: Report) => (
        <View key={r.id} style={s.post}><Text style={s.body}>⚑ {r.targetKind} · {r.reason} · {r.targetId}</Text>
          <Pressable style={s.pill} onPress={() => p.removeContent(r.targetId)}><Text style={s.pillText}>{p.t('mod.remove')}</Text></Pressable>
        </View>))}
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{p.t('common.joinedCount', { n: formatNumber(p.lang, a.attendees) })} · {a.price === 0 ? p.t('common.free') : formatMoney(p.lang, a.price)} · {activityWebLink(a.id).replace('https://', '')}</Text>
        <Pressable onPress={() => p.duplicate(a)}><Text style={s.muted}>{p.t('host.duplicate')}</Text></Pressable></View>
      <Pressable onPress={() => shareActivityInvite(a, p.lang)}><Text style={s.icon}>↗</Text></Pressable></Pressable>))}
  </ScrollView>);
}

function Start(p: any) {
  const [tpl, setTpl] = useState(TEMPLATES[0]);
  const [attendees, setAttendees] = useState(50);
  const [keywords, setKeywords] = useState('');
  const [custom, setCustom] = useState<{ title: string; description: string; color: string; emoji: string } | null>(null);
  const [plan, setPlan] = useState(() => normalizeGuidancePlan(undefined, TEMPLATES[0].days, ''));
  const [editDay, setEditDay] = useState(1);
  const suggestion = copilotSuggest(tpl.title, tpl.minutes, tpl.days, keywords);
  const pickTpl = (t: typeof TEMPLATES[0]) => { setTpl(t); setCustom(null); setEditDay(1);
    setPlan(normalizeGuidancePlan(undefined, t.days, '')); };
  const { gross, take } = earningsHelper(attendees, tpl.price, tpl.days);
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
    <Text style={s.h1}>{p.t('start.title')}</Text>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{TEMPLATES.map(t => (
      <Pressable key={t.id} style={[s.pill, tpl.id === t.id && s.pillOn]} onPress={() => pickTpl(t)}>
        <Text style={s.pillText}>{t.name}</Text></Pressable>))}</View>
    <Text style={s.body}>{custom?.title ?? tpl.title}</Text>
    <Text style={s.h2}>{p.t('start.copilot')}</Text>
    <TextInput style={[s.input, { marginVertical: 6 }]} value={keywords} onChangeText={setKeywords} placeholder={p.t('start.keywords')} />
    <View style={s.post}><Text style={s.cardTitle}>{suggestion.emoji} {suggestion.title}</Text>
      <Text style={s.body}>{suggestion.description}</Text>
      <View style={[s.cover, { backgroundColor: suggestion.color, height: 44 }]}><Text style={{ fontSize: 24 }}>{suggestion.emoji}</Text></View>
      <Pressable style={[s.pill, { alignSelf: 'flex-start', marginTop: 8 }]} onPress={() => setCustom(suggestion)}>
        <Text style={s.pillText}>{p.t('start.applySuggestion')}</Text></Pressable>
      <Text style={s.muted}>{p.t('start.shareCopy')}: {sharePostCopy({ id: 'new', title: custom?.title ?? tpl.title, minutes: tpl.minutes, days: tpl.days, language: p.lang } as Activity)}</Text>
    </View>
    <Text style={s.h2}>{p.t('start.guidancePlan')}</Text>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{plan.map(g => (
      <Pressable key={g.day} style={[s.pill, editDay === g.day && s.pillOn]} onPress={() => setEditDay(g.day)}>
        <Text style={s.pillText}>{g.day}</Text></Pressable>))}</View>
    <Text style={s.muted}>{p.t('start.editDay')} {editDay}</Text>
    <TextInput style={[s.input, { marginVertical: 6 }]} value={plan[editDay - 1]?.title ?? ''} placeholder={p.t('start.dayTitle')}
      onChangeText={(title: string) => setPlan(plan.map(g => g.day === editDay ? { ...g, title } : g))} />
    <TextInput style={[s.input, { marginVertical: 6 }]} value={plan[editDay - 1]?.instructions ?? ''} placeholder={p.t('start.dayInstructions')}
      onChangeText={(instructions: string) => setPlan(plan.map(g => g.day === editDay ? { ...g, instructions } : g))} />
    <TextInput style={[s.input, { marginVertical: 6 }]} value={plan[editDay - 1]?.mediaUrl ?? ''} placeholder={p.t('start.dayMedia')}
      autoCapitalize="none" onChangeText={(mediaUrl: string) => setPlan(plan.map(g => g.day === editDay ? { ...g, mediaUrl } : g))} />
    <Text style={s.muted}>{p.t('explore.minDays', { min: tpl.minutes, days: tpl.days })} · {p.t(('guidance.' + tpl.guidance) as any)} · {p.t('start.modes')}</Text>
    {tpl.price > 0 && p.membership === 'free'
      ? <Text style={s.body}>{p.t('start.locked', { monthly: formatMoney(p.lang, 14.99), yearly: formatMoney(p.lang, 119.99) })}</Text>
      : (<>
        <Text style={s.h2}>{p.t('start.earningsHelper')}</Text>
        <View style={s.row}>{[10, 25, 50, 100].map(n => (
          <Pressable key={n} style={[s.pill, attendees === n && s.pillOn]} onPress={() => setAttendees(n)}>
            <Text style={s.pillText}>{p.t('start.attendees', { n })}</Text></Pressable>))}</View>
        <Text style={s.body}>{tpl.price > 0 ? p.t('start.take', { n: attendees, price: formatMoney(p.lang, tpl.price), gross: formatMoney(p.lang, gross), fee: formatMoney(p.lang, 14.99), take: formatMoney(p.lang, take) }) : p.t('start.freeSeries', { n: attendees, price: formatMoney(p.lang, tpl.price), gross: formatMoney(p.lang, gross) })}</Text>
      </>)}
    <Pressable style={[s.redBtn, { marginTop: 14 }]} onPress={() => p.create({
      id: 'new' + Date.now(), title: custom?.title ?? tpl.title, host: 'You', hostId: 'me', emoji: custom?.emoji ?? tpl.name.split(' ')[0],
      color: custom?.color ?? '#FFE9B8', minutes: tpl.minutes, days: tpl.days, timeLabel: '6:00 PM', mode: 'local', language: p.lang,
      price: tpl.price, firstFree: tpl.price > 0, guidance: tpl.guidance, attendees: 0, likes: 0,
      description: custom?.description ?? p.t('start.newDescription'), instructions: plan[0]?.instructions || p.t('start.newInstructions'),
      guidancePlan: normalizeGuidancePlan(plan, tpl.days, p.t('start.newInstructions')),
      mine: true, doneDays: 0, currentDay: 1,
    })}><Text style={s.redBtnText}>{p.t('start.create')}</Text></Pressable>
  </ScrollView>);
}

function SimpleList(p: any) {
  return (<ScrollView contentContainerStyle={s.page}><Text style={s.h1}>{p.title}</Text>
    {p.acts.length === 0 && <Text style={s.muted}>{p.empty}</Text>}
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Pressable onPress={() => p.openHost?.(a.hostId)}><Text style={s.muted}>{a.host} · {formatTimeLabel(p.lang, a.timeLabel, p.timezone)}</Text></Pressable></View></Pressable>))}
  </ScrollView>);
}

function Joining(p: any) {
  return (<ScrollView contentContainerStyle={s.page}><Text style={s.h1}>{p.t('tab.joining')}</Text>
    {p.nextRoutine && <View style={s.hero}><Text style={s.heroKicker}>{p.t('explore.nextRoutine')}</Text>
      <Text style={s.heroTitle}>{p.nextRoutine.emoji} {p.nextRoutine.title}</Text>
      <Pressable style={[s.redBtn, { marginTop: 8 }]} onPress={() => p.joinSession(p.nextRoutine.id)}>
        <Text style={s.redBtnText}>{p.t('explore.joinSession')}</Text></Pressable></View>}
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{p.t('joining.appearances', { day: a.currentDay ?? 1, days: a.days, done: a.doneDays ?? 0 })}</Text></View>
    </Pressable>))}
  </ScrollView>);
}

function Me(p: any) {
  const badges = p.acts.filter((a: Activity) => (p.joined.has(a.id) || a.mine) && (a.doneDays ?? 0) > 0);
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>{p.t('common.back')}</Text></Pressable>
    <Text style={s.h1}>{p.profile?.name || 'Thomas'}</Text>
    <Text style={s.muted}>{p.t('me.tagline')} · {p.t('me.guest')}</Text>
    <Text style={s.h2}>{p.t('me.langTz')}</Text>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{LANGS.map(l => (
      <Pressable key={l.code} style={[s.pill, p.lang === l.code && s.pillOn]} onPress={() => p.setLang(l.code)}>
        <Text style={s.pillText}>{l.label}</Text></Pressable>))}</View>
    <View style={[s.row, { flexWrap: 'wrap', marginTop: 8 }]}>{TIMEZONES.map(tz => (
      <Pressable key={tz} style={[s.pill, p.timezone === tz && s.pillOn]} onPress={() => p.setTimezone(tz)}>
        <Text style={s.pillText}>{tz}</Text></Pressable>))}</View>
    <Text style={s.body}>{p.t('me.tzNote', { tz: p.timezone })}</Text>
    <Pressable style={[s.pill, { alignSelf: 'flex-start', marginTop: 6 }]} onPress={p.replay}>
      <Text style={s.pillText}>{p.t('me.replayOnboarding')}</Text></Pressable>
    <Text style={s.h2}>{p.t('remind.title')}</Text>
    <Text style={s.muted}>{p.t('remind.note')}</Text>
    <Pressable style={[s.pill, p.reminder && s.pillOn, { alignSelf: 'flex-start', marginTop: 8 }]} onPress={() => p.setReminder(!p.reminder)}>
      <Text style={s.pillText}>{p.t(p.reminder ? 'remind.on' : 'remind.off')}</Text></Pressable>
    {!!p.reminderNote && <Text style={s.muted}>{p.reminderNote}</Text>}
    <Text style={s.h2}>{p.t('me.membership')}</Text>
    <View style={s.row}>
      <Pressable style={[s.pill, p.membership === 'monthly' && s.pillOn]} onPress={() => p.setMembership('monthly')}>
        <Text style={s.pillText}>{p.t('me.monthly', { price: formatMoney(p.lang, 14.99) })}</Text></Pressable>
      <Pressable style={[s.pill, p.membership === 'yearly' && s.pillOn]} onPress={() => p.setMembership('yearly')}>
        <Text style={s.pillText}>{p.t('me.yearly', { price: formatMoney(p.lang, 119.99), pct: 33 })}</Text></Pressable>
      <Pressable style={[s.pill, p.membership === 'free' && s.pillOn]} onPress={() => p.setMembership('free')}>
        <Text style={s.pillText}>{p.t('me.freePlan')}</Text></Pressable>
    </View>
    <Text style={s.muted}>{p.t('me.membershipNote', { earned: formatMoney(p.lang, 734.51) })}</Text>
{(() => { const st = routineStats(p.analytics, 'me'); return (<>
      <Text style={s.h2}>{p.t('me.stats')}</Text>
      <Text style={s.body}>{p.t('me.statsLine', { joins: st.joins, checkins: st.checkins, completions: st.completions, shares: st.badgeShares, hosted: st.hosted })}</Text>
      <Text style={s.muted}>{p.t('me.blocked', { n: p.blocked.length })}</Text>
    </>); })()}
    <Text style={s.h2}>{p.t('me.myBadges', { n: badges.length })}</Text>
    <View style={s.cols}>{[badges.filter((_: any, i: number) => i % 2 === 0), badges.filter((_: any, i: number) => i % 2 === 1)]
      .map((col: Activity[], i: number) => (<View key={i} style={s.col}>
        {col.map(a => (<Pressable key={a.id} onPress={() => p.badge(a.id)}><BadgeCard a={a} day={a.doneDays ?? 1} t={p.t} lang={p.lang} /></Pressable>))}
      </View>))}</View>
  </ScrollView>);
}


const TIMEZONES = ['America/Vancouver', 'America/Toronto', 'America/New_York', 'America/Los_Angeles',
  'Europe/London', 'Europe/Paris', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'UTC'];
const INTERESTS = ['meditation', 'jogging', 'yoga', 'walking', 'reading', 'noscroll'] as const;

/** First-run flow: welcome/stories -> language+timezone (auto-detected
 * defaults) -> interests -> optional profile/guest -> Explore. Skippable,
 * persisted via AppState.onboarding, replayable from Me. */
function Onboarding(p: any) {
  const [step, setStep] = useState(0);
  useEffect(() => { // auto-detect defaults once, only if user hasn't chosen
    try {
      const loc = getLocales()[0];
      if (loc?.languageCode) p.setLang(resolveLang(loc.languageCode));
      const tz = getCalendars()[0]?.timeZone;
      if (tz) p.setTimezone(tz);
    } catch { /* keep defaults */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleInterest = (i: string) =>
    p.setInterests(p.interests.includes(i) ? p.interests.filter((x: string) => x !== i) : [...p.interests, i]);
  return (<ScrollView contentContainerStyle={s.page}>
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Text style={s.logo}>Instepa<Text style={{ color: T.red }}>.</Text></Text>
      <Pressable style={s.pill} onPress={p.finish}><Text style={s.pillText}>{p.t('onb.skip')}</Text></Pressable>
    </View>
    <Text style={s.muted}>{'●'.repeat(step + 1)}{'○'.repeat(3 - step)}</Text>
    {step === 0 && (<>
      <Text style={s.h1}>{p.t('onb.welcomeTitle')}</Text>
      <Text style={s.body}>🎯 {p.t('onb.target1')}</Text>
      <Text style={s.body}>🎯 {p.t('onb.target2')}</Text>
      <View style={s.hero}><Text style={s.heroTitle}>🏃‍♀️ {p.t('onb.anaTitle')}</Text>
        <Text style={s.body}>{p.t('onb.anaSteps')}</Text><Text style={s.muted}>{p.t('onb.anaQuote')}</Text></View>
      <View style={s.hero}><Text style={s.heroTitle}>🧘 {p.t('onb.mayaTitle')}</Text>
        <Text style={s.body}>{p.t('onb.mayaSteps')}</Text>
        <Text style={s.muted}>{p.t('onb.mayaQuote', { amount: formatMoney(p.lang, 734.51) })}</Text></View>
    </>)}
    {step === 1 && (<>
      <Text style={s.h1}>{p.t('onb.langTitle')}</Text>
      <Text style={s.muted}>{p.t('onb.langHint')}</Text>
      <View style={[s.row, { flexWrap: 'wrap', marginTop: 12 }]}>{LANGS.map(l => (
        <Pressable key={l.code} style={[s.pill, p.lang === l.code && s.pillOn]} onPress={() => p.setLang(l.code)}>
          <Text style={s.pillText}>{l.label}</Text></Pressable>))}</View>
      <View style={[s.row, { flexWrap: 'wrap', marginTop: 12 }]}>{[...new Set([p.timezone, ...TIMEZONES])].map(tz => (
        <Pressable key={tz} style={[s.pill, p.timezone === tz && s.pillOn]} onPress={() => p.setTimezone(tz)}>
          <Text style={s.pillText}>{tz}</Text></Pressable>))}</View>
    </>)}
    {step === 2 && (<>
      <Text style={s.h1}>{p.t('onb.interestsTitle')}</Text>
      <Text style={s.muted}>{p.t('onb.interestsHint')}</Text>
      <View style={[s.row, { flexWrap: 'wrap', marginTop: 12 }]}>{INTERESTS.map(i => (
        <Pressable key={i} style={[s.pill, p.interests.includes(i) && s.pillOn]} onPress={() => toggleInterest(i)}>
          <Text style={s.pillText}>{p.t(('interest.' + i) as any)}</Text></Pressable>))}</View>
      {p.suggested && <View style={s.hero}><Text style={s.heroKicker}>{p.t('onb.suggested')}</Text>
        <Text style={s.heroTitle}>{p.suggested.emoji} {p.suggested.title}</Text></View>}
    </>)}
    {step === 3 && (<>
      <Text style={s.h1}>{p.t('onb.profileTitle')}</Text>
      <TextInput style={[s.input, { marginVertical: 8 }]} value={p.profile.name}
        onChangeText={(name: string) => p.setProfile({ ...p.profile, name })} placeholder={p.t('onb.namePlaceholder')} />
      <TextInput style={[s.input, { marginVertical: 8 }]} value={p.profile.email} keyboardType="email-address"
        autoCapitalize="none" onChangeText={(email: string) => p.setProfile({ ...p.profile, email })}
        placeholder={p.t('onb.emailPlaceholder')} />
      <Text style={s.muted}>{p.t('onb.signinNote')}</Text>
    </>)}
    <Pressable style={[s.redBtn, { marginTop: 20 }]}
      onPress={() => (step < 3 ? setStep(step + 1) : p.finish())}>
      <Text style={s.redBtnText}>{p.t(step === 3 ? 'onb.continueGuest' : step === 2 ? 'onb.next' : 'onb.next')}</Text>
    </Pressable>
    {step === 3 && <Pressable style={{ alignItems: 'center', marginTop: 12 }} onPress={p.finish}>
      <Text style={s.back}>{p.t('onb.start')}</Text></Pressable>}
  </ScrollView>);
}

function TabBar({ tab, setTab, start, t }: any) {
  const item = (key: Tab, icon: string, label: string) => (
    <Pressable style={s.tabItem} onPress={() => setTab(key)}>
      <Text style={{ fontSize: 20 }}>{icon}</Text>
      <Text style={[s.tabLabel, tab === key && { color: T.red, fontWeight: '800' }]}>{label}</Text>
    </Pressable>);
  return (<View style={s.tabBar}>
    {item('explore', '🧭', t('tab.explore'))}{item('host', '🎙', t('tab.host'))}
    <Pressable style={s.plus} onPress={start}><Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>+</Text></Pressable>
    {item('following', '👥', t('tab.following'))}{item('joining', '✅', t('tab.joining'))}
  </View>);
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  page: { padding: 16, paddingTop: 52, paddingBottom: 110, maxWidth: 760, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  logo: { fontSize: 26, fontWeight: '900', color: T.ink, flex: 1 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: T.teal, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 20, color: T.ink },
  pill: { backgroundColor: T.chip, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  pillOn: { backgroundColor: '#FFD9C7' },
  pillText: { color: T.ink, fontWeight: '600', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  feedTab: { fontSize: 16, color: T.muted, paddingVertical: 8 },
  feedTabOn: { color: T.ink, fontWeight: '900', textDecorationLine: 'underline' },
  hero: { backgroundColor: T.card, borderRadius: T.radius, padding: 16, marginVertical: 10, borderWidth: 1, borderColor: T.line },
  heroKicker: { color: T.red, fontWeight: '900', letterSpacing: 1, fontSize: 12 },
  heroTitle: { fontSize: 20, fontWeight: '800', color: T.ink, marginVertical: 4 },
  cols: { flexDirection: 'row', gap: 12 },
  col: { flex: 1, gap: 12 },
  card: { backgroundColor: T.card, borderRadius: T.radius, padding: 10, gap: 4 },
  cover: { height: 110, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  coverBig: { height: 190, borderRadius: T.radius, alignItems: 'center', justifyContent: 'center', marginVertical: 10 },
  cardTitle: { fontWeight: '700', color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 13 },
  body: { color: T.ink, fontSize: 15, marginVertical: 4, lineHeight: 21 },
  price: { color: T.red, fontWeight: '800' },
  endCard: { alignItems: 'center', padding: 24, gap: 4 },
  h1: { fontSize: 26, fontWeight: '900', color: T.ink, marginVertical: 8 },
  h2: { fontSize: 18, fontWeight: '800', color: T.ink, marginTop: 18, marginBottom: 8 },
  back: { color: T.teal, fontWeight: '700', fontSize: 16 },
  seg: { backgroundColor: T.chip, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  segOn: { backgroundColor: T.teal },
  segText: { fontWeight: '700', color: T.ink },
  post: { backgroundColor: T.card, borderRadius: 14, padding: 12, marginVertical: 5 },
  input: { flex: 1, backgroundColor: T.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: T.line },
  footer: { padding: 14, paddingBottom: 26, backgroundColor: T.card, borderTopWidth: 1, borderTopColor: T.line, gap: 8 },
  redBtn: { backgroundColor: T.red, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center' },
  tealBtn: { backgroundColor: T.teal, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center' },
  redBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  disabled: { backgroundColor: '#C9C2B8' },
  joinedText: { fontWeight: '900', color: T.teal, fontSize: 16 },
  exitText: { color: T.muted, fontWeight: '700' },
  stage: { borderRadius: T.radius, padding: 20, alignItems: 'center', gap: 6, marginVertical: 12 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  tile: { backgroundColor: T.card, borderRadius: 14, padding: 10, alignItems: 'center', minWidth: 84 },
  badgeMini: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF1C9', borderRadius: 12, padding: 6, borderWidth: 1, borderColor: T.gold },
  badgeMiniText: { fontWeight: '900', color: '#7A5200' },
  badgeCard: { backgroundColor: T.card, borderRadius: T.radius, padding: 12, gap: 5, alignItems: 'center', marginBottom: 12 },
  medallion: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFD34D', borderWidth: 3, borderColor: T.gold, alignItems: 'center', justifyContent: 'center', marginTop: -34 },
  badgeHead: { fontSize: 19, fontWeight: '900', color: T.ink, textAlign: 'center' },
  arrow: { fontSize: 40, color: T.teal, fontWeight: '900', paddingHorizontal: 4 },
  listCard: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: T.card, borderRadius: T.radius, padding: 14, marginVertical: 6 },
  tabBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: T.card, borderTopWidth: 1, borderTopColor: T.line, paddingTop: 8, paddingBottom: 24 },
  tabItem: { alignItems: 'center', minWidth: 62 },
  tabLabel: { fontSize: 12, color: T.muted },
  aiLabel: { color: '#7A5200', fontWeight: '800', fontSize: 12 },
  chatImage: { width: '100%', height: 220, borderRadius: 12, marginVertical: 6, backgroundColor: T.chip },
  notice: { backgroundColor: '#FFF1C9', padding: 12, margin: 12, borderRadius: 12 },
  plus: { width: 58, height: 58, borderRadius: 29, backgroundColor: T.red, alignItems: 'center', justifyContent: 'center', marginTop: -26, elevation: 4 },
});
