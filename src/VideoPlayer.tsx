import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import { useEvent, useEventListener } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView, type VideoPlayer as ExpoVideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCalls } from './calls/CallContext';
import type { MediaItem } from './media';
import { clock, usePauseMusic } from './Music';
import { PlayGlyph } from './PlayGlyph';

export function VideoPlayer({ item, autoPlay = false }: { item: MediaItem; autoPlay?: boolean }) {
  const [sourceIndex, advance] = useState(0);
  const [fullscreen, expand] = useState(false);
  const uri = item.sources[sourceIndex];

  if (!uri) {
    return (
      <View style={styles.stage}>
        <Text style={styles.text}>Could not play this video.</Text>
        <Pressable accessibilityRole="button" onPress={() => advance(0)} style={styles.button}>
          <Text style={styles.text}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <VideoSurface
      key={uri}
      uri={uri}
      item={item}
      autoPlay={autoPlay}
      fullscreen={fullscreen}
      expand={expand}
      onError={() => {
        if (sourceIndex + 1 === item.sources.length) expand(false);
        advance(sourceIndex + 1);
      }}
    />
  );
}

function VideoSurface({
  uri,
  item,
  autoPlay,
  fullscreen,
  expand,
  onError,
}: {
  uri: string;
  item: MediaItem;
  autoPlay: boolean;
  fullscreen: boolean;
  expand: (fullscreen: boolean) => void;
  onError: () => void;
}) {
  const pauseMusic = usePauseMusic();
  const { busy } = useCalls();
  const autostarted = useRef(false);
  const [started, setStarted] = useState(autoPlay && !busy);
  const [drag, setDrag] = useState<{ start: number; time: number }>();
  const [seek, setSeek] = useState<number>();
  const player = useVideoPlayer(uri, (instance) => {
    instance.timeUpdateEventInterval = 0.2;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const currentTime = useEvent(player, 'timeUpdate')?.currentTime ?? player.currentTime;
  const duration = player.duration;
  const playable = Number.isFinite(duration) && duration > 0;
  const position = seek ?? currentTime;

  useEffect(() => {
    if (autoPlay && !busy && !autostarted.current) {
      autostarted.current = true;
      pauseMusic?.();
      player.play();
    }
  }, [autoPlay, busy, pauseMusic, player]);
  useEventListener(player, 'statusChange', (event) => {
    if (event.status === 'error') onError();
  });
  useEventListener(player, 'timeUpdate', (event) => {
    if (seek !== undefined && Math.abs(event.currentTime - seek) < 0.5) setSeek(undefined);
  });
  useEffect(() => {
    if (seek === undefined) return;
    const timer = setTimeout(() => setSeek(undefined), 800);
    return () => clearTimeout(timer);
  }, [seek]);
  useEffect(() => {
    if (busy) player.pause();
  }, [busy, player]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') player.pause();
    });
    return () => subscription.remove();
  }, [player]);

  function toggle() {
    if (player.playing) {
      player.pause();
    } else if (!busy) {
      pauseMusic?.();
      setStarted(true);
      if (playable && player.currentTime >= duration - 0.1) seekTo(player, 0);
      player.play();
    }
  }

  const stage = (
    <View style={styles.frame}>
      <View style={styles.stage}>
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          nativeControls={false}
          surfaceType="textureView"
          allowsPictureInPicture={false}
        />
        {!started && item.poster ? (
          <Image
            pointerEvents="none"
            source={{ uri: item.poster }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}
        {started && status === 'loading' ? <ActivityIndicator color="#fff" /> : null}
        {!isPlaying && status !== 'loading' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play video"
            onPress={toggle}
            style={styles.hero}
          >
            <PlayGlyph playing={false} size={26} color="#121212" />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'}
          onPress={toggle}
          style={styles.button}
        >
          <PlayGlyph playing={isPlaying} size={22} color="#fff" />
        </Pressable>
        <View style={styles.progress}>
          <Slider
            accessibilityLabel="Video progress"
            minimumValue={0}
            maximumValue={playable ? duration : 1}
            value={drag?.start ?? position}
            disabled={!playable}
            minimumTrackTintColor="#fff"
            maximumTrackTintColor="#687080"
            thumbTintColor="#fff"
            onSlidingStart={(time) => setDrag({ start: position, time })}
            onValueChange={(time) => setDrag((previous) => (previous ? { ...previous, time } : previous))}
            onSlidingComplete={(time) => {
              setDrag(undefined);
              setSeek(time);
              seekTo(player, time);
            }}
          />
          <Text style={styles.time}>
            {clock(drag?.time ?? position)} / {clock(duration)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fullscreen ? 'Exit full screen' : 'Full screen'}
          onPress={() => expand(!fullscreen)}
          style={styles.button}
        >
          <Ionicons name={fullscreen ? 'contract-outline' : 'expand-outline'} size={23} color="#fff" />
        </Pressable>
      </View>
    </View>
  );

  return fullscreen ? (
    <Modal onRequestClose={() => expand(false)} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView style={styles.fullscreen}>
        <StatusBar hidden />
        {stage}
      </SafeAreaView>
    </Modal>
  ) : (
    stage
  );
}

// expo-video exposes an imperative setter for precise seeking.
function seekTo(player: ExpoVideoPlayer, seconds: number) {
  player.currentTime = seconds;
}

const styles = StyleSheet.create({
  fullscreen: { flex: 1, backgroundColor: '#000' },
  frame: { flex: 1, backgroundColor: '#000' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  hero: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
    backgroundColor: '#fff',
  },
  controls: { minHeight: 50, flexDirection: 'row', alignItems: 'center', backgroundColor: '#101218' },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, gap: 1 },
  time: { color: '#fff', fontSize: 11, textAlign: 'center', fontVariant: ['tabular-nums'], paddingBottom: 4 },
  text: { color: '#fff' },
});
