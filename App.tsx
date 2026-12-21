import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { LANGS, TEMPLATES } from './src/data';
import { repository, seedState } from './src/services';
import { SWIPE_BACK_EDGE_WIDTH, SwipeBackTracker, badgeProgress, earningsHelper, isSwipeBack, mediaConfig, shouldAutoCheckin, type MediaStatus } from './src/domain';
import { LiveClassroom } from './src/classroom/LiveClassroom';
import { autoCheckin, fetchClassroomToken, postRoomMessage, setAttendeeAv, type ClassroomToken } from './src/services/classroom';
import { shareBadgeImage, shareBadgeLink } from './src/services/badgeShare';
import { Activity, ChatMsg, Lang, Post } from './src/types';
import { T, money } from './src/theme';

// Instepa MVP — data via repository layer (src/services): local persistence
// by default, local backend when EXPO_PUBLIC_API_URL is set, Supabase when
// EXPO_PUBLIC_SUPABASE_URL is set. See README.
type Tab = 'explore' | 'host' | 'following' | 'joining';
type Screen = { kind: 'tabs' } | { kind: 'activity'; id: string } | { kind: 'room'; id: string }
  | { kind: 'start' } | { kind: 'me' } | { kind: 'badge'; id: string };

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
  // Swipe right = Back. Primary path in standalone/dev-client builds is
  // a native Gesture.Pan restricted to the left edge: it activates only
  // on a clearly horizontal drag and fails on vertical movement, so
  // ScrollView scrolling and taps keep working. The raw-touch tracker
  // below remains as a non-blocking fallback (web / Expo Go); a short
  // de-dupe window prevents both paths popping history twice for one
  // physical swipe. See src/domain/gesture.ts for thresholds/tests.
  const lastSwipeBackAt = useRef(0);
  const swipeBack = () => {
    const now = Date.now();
    if (now - lastSwipeBackAt.current < 700) return;
    lastSwipeBackAt.current = now;
    goBackRef.current();
  };
  const nativeSwipeFired = useRef(false);
  const swipeBackGesture = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .hitSlop({ left: 0, width: SWIPE_BACK_EDGE_WIDTH })
    .activeOffsetX([-10000, 14])
    .failOffsetY([-18, 18])
    .maxPointers(1)
    .onBegin(() => { nativeSwipeFired.current = false; })
    .onUpdate(e => {
      if (nativeSwipeFired.current) return;
      if (isSwipeBack({
        dx: e.translationX,
        dy: e.translationY,
        vx: e.velocityX / 1000, // gesture-handler reports px/s; domain uses px/ms
        x0: e.absoluteX - e.translationX,
      })) {
        nativeSwipeFired.current = true;
        swipeBack();
      }
    })
    .onFinalize(() => { nativeSwipeFired.current = false; }),
  // swipeBack/goBack read latest state through refs; gesture is stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);
  const swipeTracker = useRef(new SwipeBackTracker()).current;
  const touchPoint = (t: { identifier: number; pageX: number; pageY: number; timestamp: number }) =>
    ({ id: t.identifier, x: t.pageX, y: t.pageY, t: t.timestamp });
  const swipeHandlers = {
    onTouchStart: (e: GestureResponderEvent) =>
      swipeTracker.touchStart(e.nativeEvent.touches.map(touchPoint)),
    onTouchMove: (e: GestureResponderEvent) => {
      const t = e.nativeEvent.changedTouches[0];
      if (t && swipeTracker.touchMove(touchPoint(t))) swipeBack();
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      const t = e.nativeEvent.changedTouches[0];
      if (t && swipeTracker.touchMove(touchPoint(t))) swipeBack();
      swipeTracker.touchEnd();
    },
    onTouchCancel: () => swipeTracker.touchEnd(),
  };
  const seed = useRef(seedState()).current;
  const [joined, setJoined] = useState<Set<string>>(new Set(seed.joined));
  const [following, setFollowing] = useState<Set<string>>(new Set(seed.following));
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [membership, setMembership] = useState<'free' | 'monthly' | 'yearly'>(seed.membership);
  const [lang, setLang] = useState<Lang>('en');
  const [onlyLang, setOnlyLang] = useState(true);
  const [feedTab, setFeedTab] = useState<'foryou' | 'new' | 'free' | 'paid'>('foryou');
  const [chat, setChat] = useState<ChatMsg[]>(seed.chat);
  const [posts, setPosts] = useState<Post[]>(seed.posts);
  const [acts, setActs] = useState<Activity[]>(seed.activities);
  const [reminder, setReminder] = useState(true);

  const hydrated = useRef(false);
  useEffect(() => { // load persisted / backend state once
    repository.load().then(st => {
      if (!st) return;
      setActs(st.activities); setJoined(new Set(st.joined)); setFollowing(new Set(st.following));
      setLiked(new Set(st.liked)); setMembership(st.membership); setLang(st.lang);
      setChat(st.chat); setPosts(st.posts); hydrated.current = true;
    }).catch(() => { hydrated.current = true; });
  }, []);
  useEffect(() => { // persist on change (after hydration)
    if (!hydrated.current) return;
    repository.save({ activities: acts, joined: [...joined], following: [...following], liked: [...liked],
      membership, lang, timezone: 'America/Vancouver', chat, posts, checkinDays: seed.checkinDays }).catch(() => {});
  }, [acts, joined, following, liked, membership, lang, chat, posts]);

  const byId = (id: string) => acts.find(a => a.id === id)!;
  const toggle = (s: Set<string>, v: string) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const nextRoutine = acts.find(a => joined.has(a.id) && !a.finished);
  const feed = useMemo(() => {
    let list = acts.filter(a => !onlyLang || a.language === lang || a.mine);
    if (feedTab === 'free') list = list.filter(a => a.price === 0);
    if (feedTab === 'paid') list = list.filter(a => a.price > 0);
    if (feedTab === 'foryou') list = [...list].sort((a, b) => b.likes - a.likes);
    return list;
  }, [acts, feedTab, onlyLang, lang]);

  return (
    <GestureHandlerRootView style={s.root}>
    <GestureDetector gesture={swipeBackGesture}>
    <View style={s.root} {...swipeHandlers}>
      <StatusBar style="dark" />
      {screen.kind === 'tabs' && (<>
        {tab === 'explore' && <Explore feed={feed} feedTab={feedTab} setFeedTab={setFeedTab} onlyLang={onlyLang}
          setOnlyLang={setOnlyLang} lang={lang} nextRoutine={nextRoutine} reminder={reminder} setReminder={setReminder}
          liked={liked} setLiked={setLiked} toggle={toggle}
          open={(id: string) => navigate({ kind: 'activity', id })} me={() => navigate({ kind: 'me' })}
          joinSession={(id: string) => navigate({ kind: 'room', id })} />}
        {tab === 'host' && <Host acts={acts.filter(a => a.mine)} membership={membership}
          open={(id: string) => navigate({ kind: 'activity', id })} start={() => navigate({ kind: 'start' })}
          me={() => navigate({ kind: 'me' })} />}
        {tab === 'following' && <SimpleList title="Following" acts={acts.filter(a => following.has(a.hostId))}
          open={(id: string) => navigate({ kind: 'activity', id })} empty="Follow a host and their routines appear here." />}
        {tab === 'joining' && <Joining acts={acts.filter(a => joined.has(a.id))} nextRoutine={nextRoutine}
          open={(id: string) => navigate({ kind: 'activity', id })} joinSession={(id: string) => navigate({ kind: 'room', id })} />}
        <TabBar tab={tab} setTab={setTab} start={() => navigate({ kind: 'start' })} />
      </>)}
      {screen.kind === 'activity' && <ActivityScreen a={byId(screen.id)} joined={joined.has(screen.id)}
        following={following.has(byId(screen.id).hostId)} posts={posts} setPosts={setPosts}
        back={goBack} onJoin={() => { const joining = !joined.has(screen.id); setJoined(toggle(joined, screen.id)); (joining ? repository.join(screen.id) : repository.exit(screen.id)).catch(() => {}); }}
        onFollow={() => setFollowing(toggle(following, byId(screen.id).hostId))}
        joinSession={() => navigate({ kind: 'room', id: screen.id })} />}
      {screen.kind === 'room' && <Room a={byId(screen.id)} chat={chat} setChat={setChat}
        back={goBack} badge={() => navigate({ kind: 'badge', id: screen.id })} />}
      {screen.kind === 'badge' && <BadgeScreen a={byId(screen.id)} back={goBack} />}
      {screen.kind === 'start' && <Start membership={membership} back={goBack}
        create={(a: Activity) => { setActs([a, ...acts]); repository.createActivity(a).catch(() => {}); setTab('host'); setHistory([]); setScreen({ kind: 'tabs' }); }} />}
      {screen.kind === 'me' && <Me acts={acts} joined={joined} membership={membership} setMembership={setMembership}
        lang={lang} setLang={setLang} back={goBack}
        badge={(id: string) => navigate({ kind: 'badge', id })} />}
    </View>
    </GestureDetector>
    </GestureHandlerRootView>
  );
}

function Header({ me, lang, onlyLang, setOnlyLang }: any) {
  return (<View style={s.header}>
    <Text style={s.logo}>Instepa<Text style={{ color: T.red }}>.</Text></Text>
    <Pressable style={s.pill} onPress={() => setOnlyLang(!onlyLang)}>
      <Text style={s.pillText}>{onlyLang ? `Only ${LANGS.find(l => l.code === lang)?.label}` : 'All languages'} ▾</Text></Pressable>
    <Text style={s.icon}>⌕</Text>
    <Pressable style={s.avatar} onPress={me}><Text style={{ color: '#fff', fontWeight: '800' }}>T</Text></Pressable>
  </View>);
}

function Explore(p: any) {
  const cols: Activity[][] = [[], []];
  p.feed.forEach((a: Activity, i: number) => cols[i % 2].push(a));
  return (<ScrollView contentContainerStyle={s.page}>
    <Header me={p.me} lang={p.lang} onlyLang={p.onlyLang} setOnlyLang={p.setOnlyLang} />
    <View style={s.row}>{(['foryou', 'new', 'free', 'paid'] as const).map(t => (
      <Pressable key={t} onPress={() => p.setFeedTab(t)}>
        <Text style={[s.feedTab, p.feedTab === t && s.feedTabOn]}>{t === 'foryou' ? 'For you' : t[0].toUpperCase() + t.slice(1)}</Text>
      </Pressable>))}</View>
    {p.nextRoutine && (<View style={s.hero}>
      <Text style={s.heroKicker}>YOUR NEXT ROUTINE</Text>
      <Text style={s.heroTitle}>{p.nextRoutine.emoji} {p.nextRoutine.title}</Text>
      <Text style={s.muted}>Today {p.nextRoutine.timeLabel} · {p.nextRoutine.mode === 'live' ? '● Live together' : '◐ In your time'} · Day {p.nextRoutine.currentDay} of {p.nextRoutine.days}</Text>
      <View style={[s.row, { marginTop: 10 }]}>
        <Pressable style={s.redBtn} onPress={() => p.joinSession(p.nextRoutine.id)}><Text style={s.redBtnText}>Join session</Text></Pressable>
        <Pressable style={s.pill} onPress={() => p.setReminder(!p.reminder)}>
          <Text style={s.pillText}>{p.reminder ? '🔔 Reminder on' : '🔕 Reminder off'}</Text></Pressable>
      </View></View>)}
    <View style={s.cols}>{cols.map((col, i) => (<View key={i} style={s.col}>
      {col.map(a => (<Pressable key={a.id} style={s.card} onPress={() => p.open(a.id)}>
        <View style={[s.cover, { backgroundColor: a.color }]}><Text style={{ fontSize: 44 }}>{a.emoji}</Text></View>
        <Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{a.mode === 'live' ? '●' : '◐'} {a.timeLabel} · {a.minutes} min × {a.days} days</Text>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.muted}>{a.host}{a.price > 0 ? ' ◆' : ''}</Text>
          <Pressable onPress={() => p.setLiked(p.toggle(p.liked, a.id))}>
            <Text>{p.liked.has(a.id) ? '❤️' : '🤍'} {a.likes + (p.liked.has(a.id) ? 1 : 0)}</Text></Pressable>
        </View>
        {a.price > 0 && <Text style={s.price}>{money(a.price)}{a.firstFree ? ' · 1st free' : ''}</Text>}
      </Pressable>))}
    </View>))}</View>
    <View style={s.endCard}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: T.ink }}>You’re caught up ✓</Text>
      <Text style={s.muted}>No infinite scroll here. Go do your routine.</Text>
      {p.nextRoutine && <Pressable style={[s.redBtn, { marginTop: 10 }]} onPress={() => p.joinSession(p.nextRoutine.id)}>
        <Text style={s.redBtnText}>Join session</Text></Pressable>}
    </View>
  </ScrollView>);
}

function ActivityScreen(p: any) {
  const [tab, setTab] = useState<'overview' | 'discussion'>('overview');
  const [confirmExit, setConfirmExit] = useState(false);
  const [draft, setDraft] = useState('');
  const a: Activity = p.a;
  const canEnter = p.joined || a.mine;
  return (<View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.page}>
      <Pressable onPress={p.back}><Text style={s.back}>‹ Back</Text></Pressable>
      <View style={[s.coverBig, { backgroundColor: a.color }]}><Text style={{ fontSize: 72 }}>{a.emoji}</Text></View>
      <Text style={s.h1}>{a.title}</Text>
      <Text style={s.muted}>{a.host}{a.price > 0 ? ' · ◆ Paid member' : ''} · {a.attendees} joined · ❤️ {a.likes}</Text>
      <View style={[s.row, { marginVertical: 12 }]}>
        {(['overview', 'discussion'] as const).map(t => (
          <Pressable key={t} style={[s.seg, tab === t && s.segOn]} onPress={() => setTab(t)}>
            <Text style={[s.segText, tab === t && { color: '#fff' }]}>{t === 'overview' ? 'Overview' : 'Discussion'}</Text>
          </Pressable>))}
        <Pressable style={s.pill} onPress={p.onFollow}><Text style={s.pillText}>{p.following ? '✓ Following' : '+ Follow'}</Text></Pressable>
      </View>
      {tab === 'overview' ? (<>
        <Text style={s.body}>{a.description}</Text>
        <Text style={s.body}>🕐 {a.timeLabel} · {a.minutes} min × {a.days} days · {a.mode === 'live' ? '● Live together (shown in your time zone)' : '◐ In your time (same clock time everywhere)'}</Text>
        <Text style={s.body}>{a.guidance === 'video' ? '🎥 Live video' : a.guidance === 'audio' ? '🎧 Audio guide' : '📋 Step instructions'} — {a.instructions}</Text>
        <Text style={s.body}>{a.price === 0 ? 'Free' : `${money(a.price)} for the series${a.firstFree ? ' · first class free' : ''}`}</Text>
        {a.doneDays != null && <Text style={s.body}>Progress: {a.doneDays} of {a.days} appearances {'●'.repeat(a.doneDays)}{'○'.repeat(Math.max(0, a.days - a.doneDays))}</Text>}
      </>) : (<>
        <Text style={s.muted}>Casual discussion — open to everyone, joined or not.</Text>
        {p.posts.map((post: Post) => (<View key={post.id} style={s.post}>
          <Text style={{ fontWeight: '700', color: T.ink }}>{post.from}{post.host ? ' · Host' : ''}</Text>
          <Text style={s.body}>{post.text}</Text><Text style={s.muted}>🤍 {post.likes}</Text></View>))}
        <View style={s.row}>
          <TextInput style={s.input} value={draft} onChangeText={setDraft} placeholder="Join the discussion…" />
          <Pressable style={s.redBtn} onPress={() => { if (draft.trim()) { p.setPosts([...p.posts, { id: Date.now() + '', from: 'You', text: draft, likes: 0 }]); setDraft(''); } }}>
            <Text style={s.redBtnText}>Post</Text></Pressable>
        </View>
      </>)}
    </ScrollView>
    <View style={s.footer}>
      {canEnter ? (<View style={s.row}>
        <Text style={s.joinedText}>✓ Joined</Text>
        {!a.mine && <Pressable onPress={() => { if (confirmExit) { p.onJoin(); setConfirmExit(false); } else setConfirmExit(true); }}>
          <Text style={[s.exitText, confirmExit && { color: T.red }]}>
            {confirmExit ? (a.price > 0 ? 'Tap again to exit — refund: full before session 2, pro-rata after. Badge stays in Me.' : 'Tap again to exit') : '↩ Exit'}</Text>
        </Pressable>}
      </View>) : (
        <Pressable style={s.tealBtn} onPress={p.onJoin}><Text style={s.redBtnText}>Join{a.price > 0 ? ` · ${money(a.price)}${a.firstFree ? ' (1st free)' : ''}` : ' · Free'}</Text></Pressable>)}
      <Pressable style={[s.redBtn, !canEnter && s.disabled]} disabled={!canEnter} onPress={p.joinSession}>
        <Text style={s.redBtnText}>{canEnter ? 'Join session' : '🔒 Join session'}</Text></Pressable>
      {!canEnter && <Text style={s.muted}>Join this activity first — then Join session opens the classroom.</Text>}
    </View>
  </View>);
}

function Room(p: any) {
  const [draft, setDraft] = useState('');
  const [started, setStarted] = useState(false);
  const [allowAV, setAllowAV] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [checkedIn, setCheckedIn] = useState(false);
  const [presence, setPresence] = useState<string[]>([]);
  const [token, setToken] = useState<ClassroomToken | undefined>();
  const cfg = useMemo(() => mediaConfig(process.env), []);
  const [mediaStatus, setMediaStatus] = useState<MediaStatus>(cfg.mode === 'live' ? 'connecting' : 'preview');
  const [mediaNote, setMediaNote] = useState(cfg.mode === 'live' ? 'Connecting to live classroom…' : cfg.reason);
  const a: Activity = p.a;
  const isHost = !!a.mine;

  // Live media: fetch a joined/host-only token from the backend. Any
  // failure (no keys, no server, Expo Go) keeps the local preview below.
  useEffect(() => {
    if (cfg.mode !== 'live') return;
    let cancelled = false;
    fetchClassroomToken(a.id, a.currentDay)
      .then(t => { if (!cancelled) { setToken(t); setAllowAV(t.attendeeAvAllowed); } })
      .catch(e => { if (!cancelled) { setMediaStatus('error'); setMediaNote(`Live media unavailable (${e.message}) — local preview`); } });
    return () => { cancelled = true; };
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSession = () => {
    const next = !started;
    setStarted(next);
    if (shouldAutoCheckin({ started: next, present: true, alreadyCheckedIn: checkedIn })) {
      setCheckedIn(true);
      autoCheckin(a.id, a.currentDay ?? 1);
    }
  };
  const toggleAllowAV = () => {
    const next = !allowAV;
    setAllowAV(next);
    if (isHost) setAttendeeAv(a.id, next); // server grants + live room update
  };
  const send = (kind: ChatMsg['kind'], text: string) => {
    p.setChat([...p.chat, { id: Date.now() + '', from: 'You', text, kind }]);
    postRoomMessage(a.id, text, kind); // texting/pictures/voice always allowed
  };
  const previewStage = (<>
    <View style={[s.stage, { backgroundColor: a.color }]}>
      <Text style={{ fontSize: 64 }}>{a.emoji}</Text>
      <Text style={{ fontWeight: '800', color: T.ink }}>{a.host} {a.guidance === 'video' ? '· live video' : a.guidance === 'audio' ? '· audio guide' : '· instructions'}</Text>
      <Text style={s.muted}>{started ? `● Live · ${a.minutes}:00 · checked in ✓` : 'Lobby open — session starts soon. Chat, pictures and voice notes work now.'}</Text>
      <Text style={s.muted}>{a.instructions}</Text>
      <Text style={s.muted}>Local preview — {mediaNote}</Text>
    </View>
    <View style={s.tiles}>{['Ana', 'Ben', 'Cho', 'Dee', 'Eli', 'Fay'].map(n => (
      <View key={n} style={s.tile}><Text style={{ fontSize: 22 }}>🙂</Text>
        <Text style={s.muted}>{n}{started ? ' · online ✓' : ''}</Text></View>))}</View>
  </>);
  return (<View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.page}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Pressable onPress={p.back}><Text style={s.back}>‹ {a.title}</Text></Pressable>
        <View style={s.row}>
          <Pressable style={s.pill} onPress={() => {}}><Text style={s.pillText}>💬 2</Text></Pressable>
          <Pressable style={s.badgeMini} onPress={p.badge}>
            <Text style={{ fontSize: 20 }}>{a.emoji}</Text>
            <Text style={s.badgeMiniText}>🏅 {a.doneDays ?? 0}/{a.days}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={s.muted}>
        {mediaStatus === 'live' ? `● Live classroom · ${presence.length} online${checkedIn ? ' · checked in ✓' : ''}`
          : mediaStatus === 'connecting' ? 'Connecting to live classroom…'
          : `Classroom preview${checkedIn ? ' · checked in ✓' : ''}`}
      </Text>
      {token && mediaStatus !== 'error'
        ? <LiveClassroom url={token.url} token={token.token} activity={a} isHost={token.role === 'host'}
            attendeeAvAllowed={allowAV} micOn={micOn} camOn={camOn}
            onStatus={(st, msg) => { setMediaStatus(st); if (msg) setMediaNote(msg); }}
            onPresence={setPresence} fallback={previewStage} />
        : previewStage}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pressable style={s.redBtn} onPress={startSession}>
          <Text style={s.redBtnText}>{started ? 'Finish session' : isHost ? '▶ Start session (host)' : '▶ Session started — check in'}</Text></Pressable>
        {isHost && <Pressable style={s.pill} onPress={toggleAllowAV}>
          <Text style={s.pillText}>Attendee audio/video: {allowAV ? 'allowed' : 'disabled'} (host)</Text></Pressable>}
        <Pressable style={s.pill} onPress={() => setMicOn(!micOn)}><Text style={s.pillText}>{micOn ? '🎙 Mic on' : '🔇 Mic off'}</Text></Pressable>
        <Pressable style={s.pill} onPress={() => setCamOn(!camOn)}><Text style={s.pillText}>{camOn ? '🎥 Camera on' : '📷 Camera off'}</Text></Pressable>
        <Text style={s.muted}>Texting always allowed</Text>
      </View>
      <Text style={s.h2}>Conversations · History</Text>
      {p.chat.map((m: ChatMsg) => (<View key={m.id} style={s.post}>
        <Text style={{ fontWeight: '700', color: T.ink }}>{m.from}</Text><Text style={s.body}>{m.text}</Text></View>))}
    </ScrollView>
    <View style={[s.footer, s.row]}>
      <Pressable onPress={() => send('picture', '[picture]')}><Text style={s.icon}>🖼</Text></Pressable>
      <Pressable onPress={() => send('voice', '[voice note 0:08]')}><Text style={s.icon}>🎙</Text></Pressable>
      <TextInput style={s.input} value={draft} onChangeText={setDraft} placeholder="Message the classroom…" />
      <Pressable style={s.redBtn} onPress={() => { if (draft.trim()) { send('text', draft); setDraft(''); } }}>
        <Text style={s.redBtnText}>Send</Text></Pressable>
    </View>
  </View>);
}

function BadgeCard({ a, day }: { a: Activity; day: number }) {
  const progress = badgeProgress(Array.from({ length: a.doneDays ?? 0 }, (_, i) => i + 1), a.days, a.currentDay ?? day);
  const earned = progress.statuses[day - 1] === 'earned';
  return (<View style={[s.badgeCard, !earned && { opacity: 0.55 }]}>
    <View style={[s.cover, { backgroundColor: a.color, height: 120 }]}><Text style={{ fontSize: 56 }}>{a.emoji}</Text></View>
    <View style={s.medallion}><Text style={{ fontWeight: '900', color: '#7A5200' }}>{earned ? `${day}/${a.days}` : '🔒'}</Text></View>
    <Text style={s.badgeHead}>{earned ? `Wow, I achieved ${day} of ${a.days}!` : `Day ${day} — ${progress.statuses[day - 1]}`}</Text>
    <Text style={s.cardTitle}>{a.title}</Text>
    <Text style={s.muted}>with {a.host} and {a.attendees} others</Text>
    <Text style={{ letterSpacing: 3 }}>{Array.from({ length: a.days }, (_, i) => i < day ? '●' : '○').join('')}</Text>
    <Text style={s.muted}>Instepa. Get in step with your people · instepa.app/a/{a.id} ▦</Text>
  </View>);
}

function BadgeScreen(p: any) {
  const a: Activity = p.a;
  const [day, setDay] = useState(Math.max(1, a.doneDays ?? 1));
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>‹ Back</Text></Pressable>
    <Text style={s.h1}>Badge {day} of {a.days}</Text>
    <View style={[s.row, { alignItems: 'center' }]}>
      <Pressable onPress={() => setDay(Math.max(1, day - 1))}><Text style={s.arrow}>‹</Text></Pressable>
      <View style={{ flex: 1 }}><BadgeCard a={a} day={day} /></View>
      <Pressable onPress={() => setDay(Math.min(a.days, day + 1))}><Text style={s.arrow}>›</Text></Pressable>
    </View>
    <Text style={s.muted}>Only this activity’s badges. Share as picture: square · story · link.</Text>
    <View style={[s.row, { marginTop: 10, flexWrap: 'wrap' }]}>
      <Pressable style={s.redBtn} onPress={() => shareBadgeImage(a, day, 'square')}><Text style={s.redBtnText}>Share badge picture</Text></Pressable>
      <Pressable style={s.pill} onPress={() => shareBadgeImage(a, day, 'story')}><Text style={s.pillText}>Story size</Text></Pressable>
      <Pressable style={s.pill} onPress={() => shareBadgeLink(a)}><Text style={s.pillText}>Share link</Text></Pressable>
    </View>
  </ScrollView>);
}

function Host(p: any) {
  return (<ScrollView contentContainerStyle={s.page}>
    <Header me={p.me} lang="en" onlyLang={false} setOnlyLang={() => {}} />
    <Text style={s.h1}>Host</Text>
    <View style={s.hero}>
      <Text style={s.heroKicker}>EARN WHILE HELPING OTHERS</Text>
      <Text style={s.body}>Membership: {p.membership === 'free' ? 'Free (free activities only)' : p.membership === 'monthly' ? '◆ Paid member · $14.99/month' : '◆ Paid member · $119.99/year'}</Text>
      <Text style={s.body}>Earnings: $734.51 earned · $0 pending · payout via Stripe Connect</Text>
      <Pressable style={[s.redBtn, { marginTop: 8 }]} onPress={p.start}><Text style={s.redBtnText}>Start from a template</Text></Pressable>
    </View>
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{a.attendees} joined · {a.price === 0 ? 'Free' : money(a.price)} · instepa.app/a/{a.id}</Text></View>
      <Text style={s.icon}>↗</Text></Pressable>))}
  </ScrollView>);
}

function Start(p: any) {
  const [tpl, setTpl] = useState(TEMPLATES[0]);
  const [attendees, setAttendees] = useState(50);
  const { gross, take } = earningsHelper(attendees, tpl.price, tpl.days);
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>‹ Back</Text></Pressable>
    <Text style={s.h1}>Start an activity</Text>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{TEMPLATES.map(t => (
      <Pressable key={t.id} style={[s.pill, tpl.id === t.id && s.pillOn]} onPress={() => setTpl(t)}>
        <Text style={s.pillText}>{t.name}</Text></Pressable>))}</View>
    <Text style={s.body}>{tpl.title}</Text>
    <Text style={s.muted}>{tpl.minutes} min × {tpl.days} days · {tpl.guidance} guidance · Live together or In your time</Text>
    {tpl.price > 0 && p.membership === 'free'
      ? <Text style={s.body}>🔒 Paid activities need paid membership ($14.99/month or $119.99/year).</Text>
      : (<>
        <Text style={s.h2}>Earnings helper</Text>
        <View style={s.row}>{[10, 25, 50, 100].map(n => (
          <Pressable key={n} style={[s.pill, attendees === n && s.pillOn]} onPress={() => setAttendees(n)}>
            <Text style={s.pillText}>{n} attendees</Text></Pressable>))}</View>
        <Text style={s.body}>{attendees} × {money(tpl.price)} = {money(gross)}{tpl.price > 0 ? ` − $14.99 membership = ${money(take)} your take` : ' · free series'}</Text>
      </>)}
    <Pressable style={[s.redBtn, { marginTop: 14 }]} onPress={() => p.create({
      id: 'new' + Date.now(), title: tpl.title, host: 'You', hostId: 'me', emoji: tpl.name.split(' ')[0],
      color: '#FFE9B8', minutes: tpl.minutes, days: tpl.days, timeLabel: '6:00 PM', mode: 'local', language: 'en',
      price: tpl.price, firstFree: tpl.price > 0, guidance: tpl.guidance, attendees: 0, likes: 0,
      description: 'New series — edit me.', instructions: 'Host guidance here.', mine: true, doneDays: 0, currentDay: 1,
    })}><Text style={s.redBtnText}>Create & get share link</Text></Pressable>
  </ScrollView>);
}

function SimpleList(p: any) {
  return (<ScrollView contentContainerStyle={s.page}><Text style={s.h1}>{p.title}</Text>
    {p.acts.length === 0 && <Text style={s.muted}>{p.empty}</Text>}
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>{a.host} · {a.timeLabel}</Text></View></Pressable>))}
  </ScrollView>);
}

function Joining(p: any) {
  return (<ScrollView contentContainerStyle={s.page}><Text style={s.h1}>Joining</Text>
    {p.nextRoutine && <View style={s.hero}><Text style={s.heroKicker}>YOUR NEXT ROUTINE</Text>
      <Text style={s.heroTitle}>{p.nextRoutine.emoji} {p.nextRoutine.title}</Text>
      <Pressable style={[s.redBtn, { marginTop: 8 }]} onPress={() => p.joinSession(p.nextRoutine.id)}>
        <Text style={s.redBtnText}>Join session</Text></Pressable></View>}
    {p.acts.map((a: Activity) => (<Pressable key={a.id} style={s.listCard} onPress={() => p.open(a.id)}>
      <Text style={{ fontSize: 30 }}>{a.emoji}</Text>
      <View style={{ flex: 1 }}><Text style={s.cardTitle}>{a.title}</Text>
        <Text style={s.muted}>Day {a.currentDay ?? 1} of {a.days} · {a.doneDays ?? 0} appearances · 🔔 on</Text></View>
    </Pressable>))}
  </ScrollView>);
}

function Me(p: any) {
  const badges = p.acts.filter((a: Activity) => (p.joined.has(a.id) || a.mine) && (a.doneDays ?? 0) > 0);
  return (<ScrollView contentContainerStyle={s.page}>
    <Pressable onPress={p.back}><Text style={s.back}>‹ Back</Text></Pressable>
    <Text style={s.h1}>Thomas</Text>
    <Text style={s.muted}>Get in step with your people</Text>
    <Text style={s.h2}>Preferred language & time zone</Text>
    <View style={[s.row, { flexWrap: 'wrap' }]}>{LANGS.map(l => (
      <Pressable key={l.code} style={[s.pill, p.lang === l.code && s.pillOn]} onPress={() => p.setLang(l.code)}>
        <Text style={s.pillText}>{l.label}</Text></Pressable>))}</View>
    <Text style={s.body}>🌍 America/Vancouver (offset computed from date)</Text>
    <Text style={s.h2}>Host membership</Text>
    <View style={s.row}>
      <Pressable style={[s.pill, p.membership === 'monthly' && s.pillOn]} onPress={() => p.setMembership('monthly')}>
        <Text style={s.pillText}>$14.99/month</Text></Pressable>
      <Pressable style={[s.pill, p.membership === 'yearly' && s.pillOn]} onPress={() => p.setMembership('yearly')}>
        <Text style={s.pillText}>$119.99/year · save 33%</Text></Pressable>
      <Pressable style={[s.pill, p.membership === 'free' && s.pillOn]} onPress={() => p.setMembership('free')}>
        <Text style={s.pillText}>Free</Text></Pressable>
    </View>
    <Text style={s.muted}>Paid membership is required to charge attendees. Earnings: $734.51</Text>
    <Text style={s.h2}>🏅 My badges ({badges.length})</Text>
    <View style={s.cols}>{[badges.filter((_: any, i: number) => i % 2 === 0), badges.filter((_: any, i: number) => i % 2 === 1)]
      .map((col: Activity[], i: number) => (<View key={i} style={s.col}>
        {col.map(a => (<Pressable key={a.id} onPress={() => p.badge(a.id)}><BadgeCard a={a} day={a.doneDays ?? 1} /></Pressable>))}
      </View>))}</View>
  </ScrollView>);
}

function TabBar({ tab, setTab, start }: any) {
  const item = (key: Tab, icon: string, label: string) => (
    <Pressable style={s.tabItem} onPress={() => setTab(key)}>
      <Text style={{ fontSize: 20 }}>{icon}</Text>
      <Text style={[s.tabLabel, tab === key && { color: T.red, fontWeight: '800' }]}>{label}</Text>
    </Pressable>);
  return (<View style={s.tabBar}>
    {item('explore', '🧭', 'Explore')}{item('host', '🎙', 'Host')}
    <Pressable style={s.plus} onPress={start}><Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>+</Text></Pressable>
    {item('following', '👥', 'Following')}{item('joining', '✅', 'Joining')}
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
  plus: { width: 58, height: 58, borderRadius: 29, backgroundColor: T.red, alignItems: 'center', justifyContent: 'center', marginTop: -26, elevation: 4 },
});
