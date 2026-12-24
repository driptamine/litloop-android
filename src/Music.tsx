import Slider from '@react-native-community/slider';
import { useCalls } from './calls/CallContext';
import Ionicons from '@expo/vector-icons/Ionicons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { useIsFocused, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Image, Modal, Pressable, Text, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { PlayGlyph } from './PlayGlyph';
import { useSession } from './Session';
import type { MediaItem } from './media';

const Music = createContext<{
  track?: MediaItem;
  player: AudioPlayer;
  play: (item: MediaItem) => void;
  pause: () => void;
  close: () => void;
} | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 150 });
  const { busy } = useCalls();
  const [track, setTrack] = useState<MediaItem>();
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

  async function play(item: MediaItem) {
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
  }

  return (
    <Music.Provider value={{ track, player, play, pause, close }}>
      {track && <PlaybackFallback key={track.id} track={track} player={player} />}
      {children}
    </Music.Provider>
  );
}

export function BottomMiniPlayer() {
  const { session } = useSession();
  const path = usePathname();
  const music = useContext(Music);
  if (!music?.track || (session && (path === '/chat' || path.startsWith('/chat/')))) return null;
  return <NowPlaying key={music.track.id} track={music.track} player={music.player} close={music.close} />;
}

export function ChatMiniPlayer() {
  const music = useContext(Music);
  const focused = useIsFocused();
  return focused && music?.track ? (
    <NowPlaying key={music.track.id} track={music.track} player={music.player} close={music.close} />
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

function NowPlaying({ track, player, close }: { track: MediaItem; player: AudioPlayer; close: () => void }) {
  const { colors } = useAppTheme();
  const { error } = useAudioPlayerStatus(player);
  const [expanded, expand] = useState(false);
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surfaceMuted,
          paddingHorizontal: 14,
          paddingVertical: 10,
          gap: 14,
        }}
      >
        <Pressable
          accessibilityLabel="Open player"
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
          onPress={() => expand(true)}
        >
          <Artwork track={track} size={48} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={{ color: colors.secondary, fontSize: 13 }}>
              {track.detail || 'Audio'}
            </Text>
          </View>
        </Pressable>
        <Transport player={player} />
        <Pressable accessibilityLabel="Stop music" hitSlop={8} onPress={close}>
          <Ionicons name="close" color={colors.secondary} size={22} />
        </Pressable>
      </View>
      <Modal
        visible={expanded}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => expand(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 24 }}
          onPress={() => expand(false)}
        >
          <Pressable style={{ backgroundColor: colors.surface, borderRadius: 24, padding: 24, gap: 14 }}>
            <Pressable accessibilityLabel="Minimize" onPress={() => expand(false)}>
              <Ionicons name="chevron-down" color={colors.secondary} size={26} />
            </Pressable>
            <View style={{ alignItems: 'center' }}>
              <Artwork track={track} size={168} />
            </View>
            <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700' }}>{track.title}</Text>
            <Text style={{ color: colors.secondary }}>{track.detail}</Text>
            <Timeline player={player} />
            <View style={{ alignItems: 'center' }}>
              {error ? (
                <Text style={{ color: colors.error }}>Could not play this track.</Text>
              ) : (
                <Transport size={46} player={player} />
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

export function usePauseMusic() {
  return useContext(Music)?.pause;
}

export function TrackCoverButton({ item, disabled }: { item: MediaItem; disabled?: boolean }) {
  const { track, player, play } = useContext(Music)!;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play or pause ${item.title}`}
      disabled={disabled || !item.sources.length}
      onPress={() => (item.id === track?.id && !player.currentStatus.error ? toggle(player) : play(item))}
    >
      <Artwork key={item.poster || item.artistImage} track={item} size={44} />
    </Pressable>
  );
}

export function TrackRow({
  item,
  prepare,
  coverButton,
}: {
  item: MediaItem;
  prepare?: () => MediaItem;
  coverButton?: boolean;
}) {
  const { track, player, play } = useContext(Music)!;
  const { colors } = useAppTheme();
  const current = item.id === track?.id;
  const press = () => (current && !player.currentStatus.error ? toggle(player) : play(prepare?.() ?? item));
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
        <TrackCoverButton item={item} />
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
