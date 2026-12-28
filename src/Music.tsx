import Slider from '@react-native-community/slider';
import { useCalls } from './calls/CallContext';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  setAudioModeAsync,
  useAudioPlaylist,
  type AudioPlayer,
  type AudioPlaylist,
  type AudioPlaylistStatus,
} from 'expo-audio';
import { useIsFocused, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from './AppTheme';
import { TrackLibraryButton } from './TrackLibrary';
import { PlayGlyph } from './PlayGlyph';
import { useSession } from './Session';
import type { MediaItem } from './media';
import { musicSourceExpired, refreshMusicSource } from './musicSource';
import { Equalizer } from './Equalizer';

function playbackError(status: object): string | undefined {
  const error = (status as { error?: string | { message?: string } }).error;
  return typeof error === 'string' ? error : error?.message;
}

function usePlaybackStatus(player: AudioPlayer | AudioPlaylist) {
  const snapshot = useCallback(() => ({ ...player.currentStatus, error: playbackError(player.currentStatus) }), [player]);
  const [status, setStatus] = useState(snapshot);
  useEffect(() => {
    const update = (value: object) => setStatus({ ...snapshot(), ...value, error: playbackError(value) });
    const subscription = 'trackCount' in player
      ? player.addListener('playlistStatusUpdate', (value: AudioPlaylistStatus) => update(value))
      : player.addListener('playbackStatusUpdate', update);
    return () => subscription.remove();
  }, [player, snapshot]);
  return status;
}

const Music = createContext<{
  track?: MediaItem;
  player: AudioPlaylist;
  play: (item: MediaItem, list?: MediaItem[]) => void;
  queue: MediaItem[];
  index: number;
  next: () => void;
  previous: () => void;
  pause: () => void;
  close: () => void;
  togglePlayback: () => void;
  recover: () => void;
  error?: string;
} | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlaylist({ updateInterval: 150, loop: 'none' });
  const { busy } = useCalls();
  const [track, setTrack] = useState<MediaItem>();
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [index, setIndex] = useState(-1);
  const [error, setError] = useState<string>();
  const sequence = useRef<{ items: MediaItem[]; index: number }>({ items: [], index: -1 });
  const playRequest = useRef(0);
  const pending = useRef<AbortController | undefined>(undefined);
  const loadingListener = useRef<{ remove(): void } | undefined>(undefined);
  const watch = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const position = useRef(0);
  const needsRecovery = useRef(false);
  const rebuilding = useRef(false);

  const cancelPending = useCallback(() => {
    playRequest.current++;
    pending.current?.abort();
    loadingListener.current?.remove();
    loadingListener.current = undefined;
    clearTimeout(watch.current);
  }, []);

  const pause = useCallback(() => {
    cancelPending();
    player.pause();
  }, [cancelPending, player]);

  useEffect(() => {
    if (busy) pause();
  }, [busy, pause]);

  useEffect(() => {
    const updates = player.addListener('playlistStatusUpdate', (status) => {
      const current = sequence.current;
      if (
        rebuilding.current || status.currentIndex !== player.currentIndex ||
        status.trackCount !== current.items.length
      ) return;
      const selected = current.items[status.currentIndex];
      if (!selected) return;
      if (current.index !== status.currentIndex) {
        cancelPending();
        current.index = status.currentIndex;
        position.current = 0;
        needsRecovery.current = false;
        setIndex(current.index);
        setTrack(selected);
        setError(undefined);
        if (Platform.OS !== 'web') {
          player.updateLockScreenMetadata({
            title: selected.title,
            artist: selected.detail,
            artworkUrl: selected.poster || selected.artistImage,
          });
        }
      }
      if (status.isLoaded && Number.isFinite(status.currentTime)) position.current = status.currentTime;
    });
    let backgroundAt = 0;
    const lifecycle = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        backgroundAt = Date.now();
      } else if (
        backgroundAt &&
        Date.now() - backgroundAt > 60_000 &&
        (!player.playing || !player.isLoaded || playbackError(player.currentStatus))
      ) {
        needsRecovery.current = true;
      }
    });
    return () => {
      cancelPending();
      updates.remove();
      lifecycle.remove();
    };
  }, [cancelPending, player]);

  async function start(item: MediaItem, list?: MediaItem[], resumeAt = 0, force = false) {
    if (!item.sources.length || busy) return;
    cancelPending();
    const request = playRequest.current;
    const controller = new AbortController();
    pending.current = controller;
    setError(undefined);
    watch.current = setTimeout(() => {
      if (request !== playRequest.current) return;
      controller.abort();
      needsRecovery.current = true;
      setError('The track could not be refreshed. Tap play to retry.');
    }, 15_000);
    try {
      await setAudioModeAsync({
        shouldPlayInBackground: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
      });
      const fresh = await refreshMusicSource(item, controller.signal, force);
      if (request !== playRequest.current || controller.signal.aborted) return;
      clearTimeout(watch.current);
      const candidates = list?.filter((entry) => entry.sources.length);
      const items = candidates?.length
        ? [...new Map(candidates.map((entry) => [entry.id, entry])).values()]
        : [...sequence.current.items];
      let target = items.findIndex((entry) => entry.id === fresh.id);
      if (target < 0) {
        items.push(fresh);
        target = items.length - 1;
      } else items[target] = fresh;
      sequence.current = { items, index: target };
      setQueue(items);
      setIndex(target);
      setTrack(fresh);
      player.pause();
      let ready = false;
      loadingListener.current = player.addListener('playlistStatusUpdate', (status) => {
        if (
          !status.isLoaded || status.currentIndex !== target || player.currentIndex !== target ||
          ready || request !== playRequest.current
        ) return;
        ready = true;
        loadingListener.current?.remove();
        loadingListener.current = undefined;
        const seek = resumeAt > 0 ? Math.min(resumeAt, Math.max(0, status.duration - 0.2)) : 0;
        void player
          .seekTo(seek)
          .then(() => {
            if (request === playRequest.current) player.play();
          })
          .catch(() => {
            if (request === playRequest.current) setError('Could not resume this track. Tap play to retry.');
          });
      });
      position.current = resumeAt;
      needsRecovery.current = false;
      rebuilding.current = true;
      try {
        player.clear();
        // Playlist mutations cross the native bridge directly in SDK 58.
        for (const entry of items) player.add({ uri: entry.sources[0] });
        player.skipTo(target);
      } finally {
        rebuilding.current = false;
      }
      if (Platform.OS !== 'web') {
        player.setActiveForLockScreen(
          true,
          { title: fresh.title, artist: fresh.detail, artworkUrl: fresh.poster || fresh.artistImage },
          { showPreviousTrack: true, showNextTrack: true },
        );
      }
      if (!resumeAt) player.play();
      watch.current = setTimeout(() => {
        if (
          request !== playRequest.current ||
          (player.playing && player.isLoaded && !playbackError(player.currentStatus))
        )
          return;
        needsRecovery.current = true;
        setError('Could not start playback. Tap play to retry.');
      }, 12_000);
    } catch {
      if (request === playRequest.current && !controller.signal.aborted) {
        needsRecovery.current = true;
        setError('Could not load this track. Check your connection and tap play to retry.');
      }
    }
  }

  function play(item: MediaItem, list?: MediaItem[]) {
    void start(item, list);
  }

  function recover() {
    const item = sequence.current.items[sequence.current.index];
    if (item) void start(item, undefined, position.current, true);
  }

  function togglePlayback() {
    const item = sequence.current.items[sequence.current.index];
    if (!item || busy) return;
    if (player.playing && !playbackError(player.currentStatus) && !needsRecovery.current) {
      pause();
      return;
    }
    if (
      needsRecovery.current ||
      error ||
      playbackError(player.currentStatus) ||
      !player.isLoaded ||
      item.sources.some((source) => musicSourceExpired(source))
    ) {
      recover();
      return;
    }
    if (player.duration && player.currentTime >= player.duration) void player.seekTo(0);
    player.play();
  }

  function close() {
    pause();
    if (Platform.OS !== 'web') player.setActiveForLockScreen(false);
    player.clear();
    setTrack(undefined);
    setError(undefined);
    sequence.current = { items: [], index: -1 };
    setQueue([]);
    setIndex(-1);
    position.current = 0;
  }

  function next() {
    const current = sequence.current;
    const item = current.items[current.index + 1];
    if (item) {
      if (item.sources.some(musicSourceExpired)) play(item);
      else {
        player.next();
        player.play();
      }
    }
  }

  function previous() {
    const current = sequence.current;
    const item = current.items[current.index - 1];
    if (item) {
      if (item.sources.some(musicSourceExpired)) play(item);
      else {
        player.previous();
        player.play();
      }
    } else void player.seekTo(0);
  }

  return (
    <Music.Provider
      value={{
        track,
        player,
        play,
        pause,
        close,
        queue,
        index,
        next,
        previous,
        togglePlayback,
        recover,
        error,
      }}
    >
      {track && <PlaybackFallback key={track.id} track={track} player={player} />}
      {children}
    </Music.Provider>
  );
}

export function BottomMiniPlayer() {
  const { session } = useSession();
  const path = usePathname();
  const music = useContext(Music);
  if (!music?.track || (session && path.startsWith('/chat/'))) return null;
  return (
    <NowPlaying track={music.track} player={music.player} close={music.close} chat={path === '/chat'} dock />
  );
}

export function ChatMiniPlayer() {
  const music = useContext(Music);
  const focused = useIsFocused();
  return focused && music?.track ? (
    <NowPlaying track={music.track} player={music.player} close={music.close} chat />
  ) : null;
}

export function clock(time: number) {
  const n = Number.isFinite(time) ? Math.floor(time) : 0;
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

export function Timeline({ player, aligned = false }: { player: AudioPlayer | AudioPlaylist; aligned?: boolean }) {
  const { colors } = useAppTheme();
  const { currentTime, duration } = usePlaybackStatus(player);
  const [drag, setDrag] = useState<{ start: number; time: number }>();
  const [pending, setPending] = useState<number>();
  // Drop the temporary position as soon as playback catches up to the seek.
  const reached = pending !== undefined && Math.abs(currentTime - pending) < 0.5;
  useEffect(() => {
    if (pending === undefined) return;
    const timer = setTimeout(() => setPending(undefined), reached ? 0 : 800);
    return () => clearTimeout(timer);
  }, [pending, reached]);
  const target = reached ? currentTime : (pending ?? currentTime);
  const limit = Number.isFinite(duration) && duration > 0 ? duration : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Slider
          accessibilityLabel="Seek"
          style={{ height: 32, marginHorizontal: aligned && Platform.OS === 'android' ? -16 : -6 }}
          minimumValue={0}
          maximumValue={limit || 1}
          disabled={!limit}
          value={drag?.start ?? target}
          thumbTintColor={colors.text}
          minimumTrackTintColor={colors.text}
          maximumTrackTintColor={colors.disabled}
          onSlidingStart={(time) => {
            setPending(undefined);
            setDrag({ start: target, time });
          }}
          onValueChange={(time) => setDrag((previous) => (previous ? { ...previous, time } : previous))}
          onSlidingComplete={(time) => {
            setDrag(undefined);
            setPending(time);
            void player.seekTo(time).catch(() => setPending((value) => (value === time ? undefined : value)));
          }}
        />
      </View>
      <Text
        style={{ fontSize: 11, color: colors.secondary, fontVariant: ['tabular-nums'], textAlign: 'right' }}
      >
        {clock(drag?.time ?? target)} / {clock(limit)}
      </Text>
    </View>
  );
}

function Transport({
  player,
  size = 22,
  plain = false,
  iconColor,
}: {
  player: AudioPlaylist;
  size?: number;
  plain?: boolean;
  iconColor?: string;
}) {
  const { playing } = usePlaybackStatus(player);
  const music = useContext(Music)!;
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityLabel={playing ? 'Pause' : 'Play'}
      accessibilityRole="button"
      hitSlop={5}
      onPress={music.togglePlayback}
      style={{
        borderRadius: 50,
        backgroundColor: plain ? 'transparent' : '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        width: size + 20,
        height: size + 20,
        borderWidth: plain ? 0 : 1,
        borderColor: '#ddd',
      }}
    >
      <PlayGlyph playing={playing} size={size} color={iconColor ?? (plain ? colors.text : '#121212')} />
    </Pressable>
  );
}

function Artwork({ track, size }: { track: MediaItem; size: number }) {
  const [failed, setFailed] = useState(false);
  const uri = track.poster || track.artistImage;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.18,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#323237',
      }}
    >
      {uri && !failed ? (
        <Image source={{ uri }} onError={() => setFailed(true)} style={{ height: size, width: size }} />
      ) : (
        <Ionicons name="musical-notes" color="#fff" size={size * 0.55} />
      )}
    </View>
  );
}

function PlaybackFallback({ track, player }: { track: MediaItem; player: AudioPlaylist }) {
  const { error } = usePlaybackStatus(player);
  const source = useRef(0);
  const refreshed = useRef(false);
  const music = useContext(Music)!;
  useEffect(() => {
    if (!error) return;
    if (track.sources[source.current + 1]) {
      source.current++;
      music.play({ ...track, sources: track.sources.slice(source.current) });
    } else if (!refreshed.current) {
      refreshed.current = true;
      music.recover();
    }
  }, [error, player, track, music]);
  return null;
}

function NowPlaying({
  track,
  player,
  close,
  chat = false,
  dock = false,
}: {
  track: MediaItem;
  player: AudioPlaylist;
  close: () => void;
  chat?: boolean;
  dock?: boolean;
}) {
  const { colors } = useAppTheme();
  const { error, currentTime, duration, playing } = usePlaybackStatus(player);
  const music = useContext(Music)!;
  const [expanded, expand] = useState(false);
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  return (
    <>
      <View style={{ backgroundColor: '#111114' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            paddingVertical: chat ? 7 : 10,
            gap: 12,
          }}
        >
          {!dock && <Transport player={player} />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open full screen player"
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            onPress={() => expand(true)}
          >
            {(!chat || dock) && <Artwork key={track.id} track={track} size={48} />}
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={1} style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={{ color: '#b8b8c2', fontSize: 12 }}>
                {track.detail || 'Audio'}
              </Text>
            </View>
          </Pressable>
          {dock && <Transport player={player} plain size={26} iconColor="#fff" />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={dock && playing ? 'Next track' : 'Stop music'}
            disabled={dock && playing && music.index >= music.queue.length - 1}
            hitSlop={4}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            onPress={dock && playing ? music.next : close}
          >
            <Ionicons
              name={dock && playing ? 'play-skip-forward' : 'close'}
              color={
                dock && playing && music.index >= music.queue.length - 1 ? '#60606b' : '#eeeef4'
              }
              size={23}
            />
          </Pressable>
        </View>
        {chat && (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Playback progress"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            pointerEvents="none"
            style={{ height: 2, backgroundColor: '#ffffff24' }}
          >
            <View style={{ height: 2, width: `${progress * 100}%`, backgroundColor: '#fff' }} />
          </View>
        )}
      </View>
      <Modal
        visible={expanded}
        statusBarTranslucent
        navigationBarTranslucent
        animationType="slide"
        onRequestClose={() => expand(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
          <View style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Minimize player"
              onPress={() => expand(false)}
              hitSlop={12}
            >
              <Ionicons name="chevron-down" color={colors.text} size={28} />
            </Pressable>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>Now playing</Text>
          </View>
          <ScrollView contentContainerStyle={{ padding: 24, gap: 18, flexGrow: 1 }}>
            <View style={{ alignItems: 'center', paddingVertical: 12 }}>
              <Artwork key={track.id} track={track} size={220} />
            </View>
            <Text style={{ color: colors.text, fontSize: 24, fontWeight: '700' }}>{track.title}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ flex: 1, color: colors.secondary, fontSize: 16 }}>{track.detail}</Text>
              <TrackLibraryButton item={track} heart onSignIn={() => expand(false)} />
            </View>
            <Timeline key={track.id} player={player} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 28 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous track"
                disabled={music.index < 0}
                onPress={music.previous}
                style={{ padding: 12 }}
              >
                <Ionicons name="play-skip-back" size={30} color={colors.text} />
              </Pressable>
              <Transport size={46} player={player} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next track"
                disabled={music.index >= music.queue.length - 1}
                onPress={music.next}
                style={{ padding: 12 }}
              >
                <Ionicons
                  name="play-skip-forward"
                  size={30}
                  color={music.index >= music.queue.length - 1 ? colors.disabled : colors.text}
                />
              </Pressable>
            </View>
            {(error || music.error) && (
              <Text style={{ color: colors.error }}>
                {music.error || 'Could not play this track. Tap play to retry.'}
              </Text>
            )}
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17 }}>
              Queue · {music.queue.length}
            </Text>
            {music.queue.map((item, position) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: position === music.index }}
                onPress={() => music.play(item)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 10,
                  borderRadius: 12,
                  backgroundColor: position === music.index ? colors.accentSoft : colors.surface,
                }}
              >
                <Artwork track={item} size={36} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '600' }}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.secondary }}>
                    {item.detail}
                  </Text>
                </View>
                {position === music.index && (
                  <Ionicons name="musical-notes" size={20} color={colors.accent} />
                )}
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

export function usePauseMusic() {
  return useContext(Music)?.pause;
}

export function TrackCoverButton({
  item,
  disabled,
  queue,
}: {
  item: MediaItem;
  disabled?: boolean;
  queue?: MediaItem[];
}) {
  const { track, player, play, togglePlayback } = useContext(Music)!;
  const current = item.id === track?.id;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play or pause ${item.title}`}
      disabled={disabled || !item.sources.length}
      onPress={() => (item.id === track?.id ? togglePlayback() : play(item, queue))}
    >
      <Artwork key={item.poster || item.artistImage} track={item} size={44} />
      {current && <CoverPlayback player={player} />}
    </Pressable>
  );
}

function CoverPlayback({ player }: { player: AudioPlaylist }) {
  const { playing } = usePlaybackStatus(player);
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderRadius: 8, backgroundColor: '#00000055', alignItems: 'center', justifyContent: 'center' }}>
    <Equalizer playing={playing} />
  </View>;
}

export function TrackRow({
  item,
  saveControl = false,
  prepare,
  coverButton,
  queue,
  flat = false,
}: {
  item: MediaItem;
  saveControl?: boolean;
  prepare?: () => MediaItem;
  coverButton?: boolean;
  queue?: MediaItem[];
  flat?: boolean;
}) {
  const { track, player, play, togglePlayback } = useContext(Music)!;
  const { colors } = useAppTheme();
  const current = item.id === track?.id;
  const press = () => (current ? togglePlayback() : play(prepare?.() ?? item, queue));
  return (
    <View
      style={{
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: flat ? 0 : 12,
        backgroundColor: colors.surfaceMuted,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {coverButton ? (
          <TrackCoverButton item={item} queue={queue} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            onPress={press}
            disabled={!item.sources.length}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: '#fff',
              borderWidth: 1,
              borderColor: '#ddd',
            }}
          >
            {item.poster && (
              <Image
                source={{ uri: item.poster }}
                style={{ position: 'absolute', width: 44, height: 44, opacity: 0.22 }}
              />
            )}
            {current ? (
              <ActiveIcon player={player} />
            ) : (
              <PlayGlyph playing={false} size={20} color="#121212" />
            )}
          </Pressable>
        )}
        <View style={{ flex: 1, minWidth: 0, minHeight: 50, justifyContent: 'center' }}>
          <Pressable
            accessibilityRole="button"
            onPress={press}
            disabled={!item.sources.length}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              height: 18,
            }}
          >
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', flexShrink: 1 }}>
              {item.title}
            </Text>
            {current && (
              <Text numberOfLines={1} style={{ color: colors.secondary, flexShrink: 1, maxWidth: '45%' }}>
                {item.sources.length ? item.detail || 'Audio' : 'Unavailable'}
              </Text>
            )}
          </Pressable>
          {current ? (
            <Timeline key={item.id} player={player} aligned />
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={press}
              disabled={!item.sources.length}
              style={{ height: 32, flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Text numberOfLines={1} style={{ flex: 1, color: colors.secondary }}>
                {item.sources.length ? item.detail || 'Audio' : 'Unavailable'}
              </Text>
              <Text style={{ fontSize: 11, color: colors.muted, textAlign: 'right' }}>
                {item.duration ? clock(item.duration) : ''}
              </Text>
            </Pressable>
          )}
        </View>
        {saveControl && <TrackLibraryButton item={item} />}
      </View>
    </View>
  );
}

function ActiveIcon({ player }: { player: AudioPlaylist }) {
  const { playing } = usePlaybackStatus(player);
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0, backgroundColor: '#00000077', alignItems: 'center', justifyContent: 'center' }}><Equalizer playing={playing} /></View>;
}
