import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { parseRoleMetadata, publishPlan, sortParticipants } from '../domain/media';
import { T } from '../theme';
import type { LiveClassroomProps } from './types';

/**
 * Live classroom media via LiveKit (dev-client / standalone builds).
 * Lazy-required so Expo Go (no native WebRTC module) and any load failure
 * degrade gracefully to the simulated preview instead of crashing.
 * Requires a token from the backend (/livekit/token): joined/host only,
 * host roomAdmin grants, attendee publish sources per host AV toggle.
 */
let LK: any = null; let Track: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  LK = require('@livekit/react-native');
  LK.registerGlobals();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Track = require('livekit-client').Track;
} catch { LK = null; Track = null; }

export function LiveClassroom(p: LiveClassroomProps) {
  const [failed, setFailed] = useState(!LK);
  const plan = publishPlan({
    isHost: p.isHost, guidance: p.activity.guidance,
    attendeeAvAllowed: p.attendeeAvAllowed, micOn: p.micOn, camOn: p.camOn,
  });
  useEffect(() => {
    if (!LK) { p.onStatus('error', 'Live media needs a dev-client / standalone build (not Expo Go)'); return; }
    let stopped = false;
    LK.AudioSession.startAudioSession().catch(() => {});
    return () => { if (!stopped) { stopped = true; LK.AudioSession.stopAudioSession().catch(() => {}); } };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!LK || failed) return <>{p.fallback}</>;
  const { LiveKitRoom } = LK;
  return (
    <LiveKitRoom
      serverUrl={p.url}
      token={p.token}
      connect
      audio={plan.publishAudio}
      video={plan.publishVideo}
      options={{ adaptiveStream: { pixelDensity: 'screen' } }}
      onConnected={() => p.onStatus('live')}
      onDisconnected={() => p.onStatus('preview', 'Disconnected from live room')}
      onError={(e: Error) => { setFailed(true); p.onStatus('error', e.message); }}
    >
      <RoomStage {...p} plan={plan} />
    </LiveKitRoom>
  );
}

function RoomStage(p: LiveClassroomProps & { plan: ReturnType<typeof publishPlan> }) {
  const tracks = LK.useTracks([Track.Source.Camera, Track.Source.ScreenShare], { onlySubscribed: false });
  const participants = LK.useParticipants();
  const { localParticipant } = LK.useLocalParticipant();
  const presenceKey = participants.map((x: any) => x.identity).join(',');
  const onPresence = useRef(p.onPresence);
  useEffect(() => { onPresence.current = p.onPresence; }, [p.onPresence]);
  useEffect(() => {
    onPresence.current(participants.map((x: any) => x.name || x.identity));
  }, [presenceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mic/camera toggles + host AV control apply live, not just at connect.
  useEffect(() => {
    localParticipant?.setMicrophoneEnabled(p.plan.publishAudio).catch(() => {});
    localParticipant?.setCameraEnabled(p.plan.publishVideo).catch(() => {});
  }, [localParticipant, p.plan.publishAudio, p.plan.publishVideo]);

  const enriched: any[] = sortParticipants(participants.map((x: any) => ({
    identity: x.identity, name: x.name || x.identity,
    isHost: parseRoleMetadata(x.metadata) === 'host',
    isLocal: x.isLocal, participant: x,
  })));
  const hostIdentity = enriched.find(x => x.isHost)?.identity;
  const videoTracks = tracks.filter((t: any) => LK.isTrackReference(t));
  const stageTrack =
    videoTracks.find((t: any) => t.participant.identity === hostIdentity)
    ?? videoTracks.find((t: any) => !t.participant.isLocal)
    ?? videoTracks[0];
  const stageIdentity = stageTrack?.participant.identity ?? hostIdentity;
  const tiles = enriched.filter(x => x.identity !== stageIdentity);
  const { VideoTrack } = LK;

  return (
    <View>
      <View style={[s.stage, { backgroundColor: p.activity.color }]}>
        {stageTrack
          ? <VideoTrack trackRef={stageTrack} style={s.stageVideo} objectFit="cover" />
          : (<>
              <Text style={{ fontSize: 64 }}>{p.activity.emoji}</Text>
              <Text style={s.stageTitle}>{p.activity.host} · {p.activity.guidance === 'video' ? 'live video' : p.activity.guidance === 'audio' ? 'audio guide' : 'instructions'}</Text>
            </>)}
        <Text style={s.muted}>● Live · {participants.length} online · {p.activity.instructions}</Text>
      </View>
      <View style={s.tiles}>
        {tiles.map(x => {
          const track = videoTracks.find((t: any) => t.participant.identity === x.identity);
          return (
            <View key={x.identity} style={s.tile}>
              {track
                ? <VideoTrack trackRef={track} style={s.tileVideo} objectFit="cover" />
                : <Text style={{ fontSize: 22 }}>🙂</Text>}
              <Text style={s.muted}>
                {x.name}{x.isHost ? ' · Host' : ''} · online{x.participant.isMicrophoneEnabled ? ' 🎙' : ' 🔇'}
              </Text>
            </View>
          );
        })}
        {tiles.length === 0 && <Text style={s.muted}>You’re first here — others appear as they join.</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  stage: { borderRadius: T.radius, padding: 16, alignItems: 'center', gap: 6, marginVertical: 12, overflow: 'hidden' },
  stageVideo: { width: '100%', height: 260, borderRadius: 12 },
  stageTitle: { fontWeight: '800', color: T.ink },
  muted: { color: T.muted, fontSize: 13, textAlign: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  tile: { backgroundColor: T.card, borderRadius: 14, padding: 10, alignItems: 'center', minWidth: 92 },
  tileVideo: { width: 92, height: 70, borderRadius: 8 },
});
