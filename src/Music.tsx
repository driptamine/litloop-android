import Slider from '@react-native-community/slider';
import { useCalls } from './calls/CallContext';
import Ionicons from '@expo/vector-icons/Ionicons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { useIsFocused, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from './AppTheme';
import { PlayGlyph } from './PlayGlyph';
import { useSession } from './Session';
import type { MediaItem } from './media';

const Music = createContext<{
  track?: MediaItem;
  player: AudioPlayer;
  play: (item: MediaItem, list?: MediaItem[]) => void;
  queue: MediaItem[];
  index: number;
  next: () => void;
  previous: () => void;
  pause: () => void;
  close: () => void;
} | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 150 });
  const { busy } = useCalls();
  const [track, setTrack] = useState<MediaItem>();
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [index, setIndex] = useState(-1);
  const sequence = useRef<{ items: MediaItem[]; index: number }>({ items: [], index: -1 });
  const playRequest = useRef(0);

  const pause = useCallback(() => {
    playRequest.current++;
    player.pause();
  }, [player]);

  useEffect(() => {
    if (busy) {
      playRequest.current++;
      player.pause();
    }
  }, [busy, player]);

  useEffect(
    () => () => {
      playRequest.current++;
    },
    [],
  );

  async function play(item: MediaItem, list?: MediaItem[]) {
    if (!item.sources.length || busy) return;
    const request = ++playRequest.current;
    try {
      await setAudioModeAsync({
        shouldPlayInBackground: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
      });
    } catch {
      // Foreground playback can still work if the system audio session cannot be configured.
    }
    if (request !== playRequest.current) return;
    const candidates = list?.filter((entry) => entry.sources.length);
    const items = candidates?.length
      ? [...new Map(candidates.map((entry) => [entry.id, entry])).values()]
      : [...sequence.current.items];
    let position = items.findIndex((entry) => entry.id === item.id);
    if (position < 0) {
      items.push(item);
      position = items.length - 1;
    } else items[position] = item;
    sequence.current = { items, index: position };
    setQueue(items);
    setIndex(position);
    player.replace(item.sources[0]);
    if (Platform.OS !== 'web') {
      player.setActiveForLockScreen(
        true,
        {
          title: item.title,
          artist: item.detail,
          artworkUrl: item.poster || item.artistImage,
        },
        { showSeekBackward: true, showSeekForward: true },
      );
    }
    player.play();
    setTrack(item);
  }

  function close() {
    pause();
    if (Platform.OS !== 'web') player.setActiveForLockScreen(false);
    player.replace(null);
    setTrack(undefined);
    sequence.current = { items: [], index: -1 };
    setQueue([]);
    setIndex(-1);
  }

  function next() {
    const current = sequence.current;
    const item = current.items[current.index + 1];
    if (item) void play(item);
  }

  function previous() {
    const current = sequence.current;
    const item = current.items[current.index - 1];
    if (item) void play(item);
    else void player.seekTo(0);
  }

  return (
    <Music.Provider value={{ track, player, play, pause, close, queue, index, next, previous }}>
      {track && <PlaybackFallback key={track.id} track={track} player={player} />}
      {track && <QueueCompletion key={track.id} player={player} next={next} />}
      {children}
    </Music.Provider>
  );
}

export function BottomMiniPlayer() {
  const { session } = useSession();
  const path = usePathname();
  const music = useContext(Music);
  if (!music?.track || (session && path.startsWith('/chat/'))) return null;
  return <NowPlaying track={music.track} player={music.player} close={music.close} chat={path === '/chat'} />;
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

function toggle(player: AudioPlayer) {
  if (player.playing) return player.pause();
  if (player.duration && player.currentTime >= player.duration) void player.seekTo(0);
  player.play();
}

export function Timeline({ player, aligned = false }: { player: AudioPlayer; aligned?: boolean }) {
  const { colors } = useAppTheme();
  const { currentTime, duration } = useAudioPlayerStatus(player);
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
    <View>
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
      <Text style={{ fontSize: 11, color: colors.secondary, fontVariant: ['tabular-nums'] }}>
        {clock(drag?.time ?? target)} / {clock(limit)}
      </Text>
    </View>
  );
}

function Transport({ player, size = 22 }: { player: AudioPlayer; size?: number }) {
  const { playing } = useAudioPlayerStatus(player);
  return (
    <Pressable
      accessibilityLabel={playing ? 'Pause' : 'Play'}
      hitSlop={5}
      onPress={() => toggle(player)}
      style={{
        borderRadius: 50,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
        width: size + 20,
        height: size + 20,
        borderWidth: 1,
        borderColor: '#ddd',
      }}
    >
      <PlayGlyph playing={playing} size={size} color="#121212" />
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

function PlaybackFallback({ track, player }: { track: MediaItem; player: AudioPlayer }) {
  const { error } = useAudioPlayerStatus(player);
  const source = useRef(0);
  useEffect(() => {
    if (!error || !track.sources[source.current + 1]) return;
    player.replace(track.sources[source.current + 1]);
    player.play();
    source.current++;
  }, [error, player, track]);
  return null;
}

function QueueCompletion({ player, next }: { player: AudioPlayer; next: () => void }) {
  const { playing, didJustFinish } = useAudioPlayerStatus(player);
  const started = useRef(false);
  useEffect(() => {
    if (playing) started.current = true;
    if (didJustFinish && started.current) {
      started.current = false;
      next();
    }
  }, [didJustFinish, playing, next]);
  return null;
}

function NowPlaying({
  track,
  player,
  close,
  chat = false,
}: {
  track: MediaItem;
  player: AudioPlayer;
  close: () => void;
  chat?: boolean;
}) {
  const { colors } = useAppTheme();
  const { error, currentTime, duration } = useAudioPlayerStatus(player);
  const music = useContext(Music)!;
  const [expanded, expand] = useState(false);
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  return (
    <>
      <View style={{ backgroundColor: colors.surfaceMuted }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            paddingVertical: chat ? 7 : 10,
            gap: 12,
          }}
        >
          <Transport player={player} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open full screen player"
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
            onPress={() => expand(true)}
          >
            {!chat && <Artwork key={track.id} track={track} size={48} />}
            <View style={{ flex: 1, gap: 3 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 12 }}>
                {track.detail || 'Audio'}
              </Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Stop music" hitSlop={8} onPress={close}>
            <Ionicons name="close" color={colors.secondary} size={22} />
          </Pressable>
        </View>
        {chat && (
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Playback progress"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            pointerEvents="none"
            style={{ height: 2, backgroundColor: colors.border }}
          >
            <View style={{ height: 2, width: `${progress * 100}%`, backgroundColor: colors.text }} />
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
            <Text style={{ color: colors.secondary, fontSize: 16 }}>{track.detail}</Text>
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
            {error && <Text style={{ color: colors.error }}>Could not play this track.</Text>}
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
  const { track, player, play } = useContext(Music)!;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play or pause ${item.title}`}
      disabled={disabled || !item.sources.length}
      onPress={() =>
        item.id === track?.id && !player.currentStatus.error ? toggle(player) : play(item, queue)
      }
    >
      <Artwork key={item.poster || item.artistImage} track={item} size={44} />
    </Pressable>
  );
}

export function TrackRow({
  item,
  prepare,
  coverButton,
  queue,
}: {
  item: MediaItem;
  prepare?: () => MediaItem;
  coverButton?: boolean;
  queue?: MediaItem[];
}) {
  const { track, player, play } = useContext(Music)!;
  const { colors } = useAppTheme();
  const current = item.id === track?.id;
  const press = () =>
    current && !player.currentStatus.error ? toggle(player) : play(prepare?.() ?? item, queue);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 10,
        minHeight: 70,
        borderRadius: 12,
        backgroundColor: colors.surfaceMuted,
      }}
    >
      {coverButton ? (
        <TrackCoverButton item={item} queue={queue} />
      ) : (
        <Pressable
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
          {current ? <ActiveIcon player={player} /> : <PlayGlyph playing={false} size={20} color="#121212" />}
        </Pressable>
      )}
      <View style={{ flex: 1, paddingRight: 5 }}>
        <Pressable onPress={press}>
          <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>
            {item.title}
          </Text>
          {!current && (
            <Text numberOfLines={1} style={{ color: colors.secondary }}>
              {item.sources.length ? item.detail || 'Audio' : 'Unavailable'}
            </Text>
          )}
        </Pressable>
        {current ? (
          <Timeline player={player} aligned />
        ) : (
          <Text style={{ fontSize: 11, color: colors.muted }}>
            {item.duration ? '0:00 / ' + clock(item.duration) : ''}
          </Text>
        )}
      </View>
    </View>
  );
}

function ActiveIcon({ player }: { player: AudioPlayer }) {
  const { playing } = useAudioPlayerStatus(player);
  return <PlayGlyph playing={playing} size={20} color="#121212" />;
}
