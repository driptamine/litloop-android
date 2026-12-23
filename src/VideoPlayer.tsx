import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import { useEvent, useEventListener } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView, type VideoPlayer as ExpoVideoPlayer } from 'expo-video';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCalls } from './calls/CallContext';
import type { MediaItem } from './media';
import { clock, usePauseMusic } from './Music';
import { PlayGlyph } from './PlayGlyph';

export function VideoPlayer({
  item,
  autoPlay = false,
  inline = false,
  renderDetails,
}: {
  item: MediaItem;
  autoPlay?: boolean;
  inline?: boolean;
  renderDetails?: (close: () => void) => ReactNode;
}) {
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
      inline={inline}
      renderDetails={renderDetails}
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
  inline,
  renderDetails,
  fullscreen,
  expand,
  onError,
}: {
  uri: string;
  item: MediaItem;
  autoPlay: boolean;
  inline: boolean;
  renderDetails?: (close: () => void) => ReactNode;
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
  const [centerVisible, setCenterVisible] = useState(false);
  const centerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(centerTimer.current), []);
  function showCenterControl() {
    clearTimeout(centerTimer.current);
    setCenterVisible(true);
    centerTimer.current = setTimeout(() => setCenterVisible(false), 2200);
  }
  const [hideControls, setHideControls] = useState(false);
  const player = useVideoPlayer(uri, (instance) => {
    instance.timeUpdateEventInterval = 0.2;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const currentTime = useEvent(player, 'timeUpdate')?.currentTime ?? player.currentTime;
  const duration = player.duration;
  const playable = Number.isFinite(duration) && duration > 0;
  const position = seek ?? currentTime;
  const overlayVisible = fullscreen || !inline || !isPlaying || !hideControls;

  useEffect(() => {
    if (!isPlaying || fullscreen || !inline || drag || hideControls) return;
    const timer = setTimeout(() => setHideControls(true), 3200);
    return () => clearTimeout(timer);
  }, [drag, fullscreen, hideControls, inline, isPlaying]);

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
    setHideControls(false);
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Show playback control"
          style={StyleSheet.absoluteFill}
          onPress={showCenterControl}
        />
        {inline && !fullscreen && !overlayVisible && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Full screen"
            onPress={() => expand(true)}
            style={styles.quickExpand}
          >
            <Ionicons name="expand-outline" size={21} color="#fff" />
          </Pressable>
        )}
        {centerVisible && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'}
            onPress={() => {
              toggle();
              showCenterControl();
            }}
            style={styles.centerControl}
          >
            <PlayGlyph playing={isPlaying} size={28} color="#fff" />
          </Pressable>
        )}
      </View>
      {overlayVisible && (
        <View style={styles.controls} pointerEvents="box-none">
          {fullscreen && renderDetails?.(() => expand(false))}
          <Slider
            accessibilityLabel="Video progress"
            style={styles.slider}
            minimumValue={0}
            maximumValue={playable ? duration : 1}
            step={playable ? Math.min(0.25, duration / 100) : 0}
            value={drag?.start ?? position}
            disabled={!playable}
            minimumTrackTintColor="#fff"
            maximumTrackTintColor="#ffffff70"
            thumbTintColor="#fff"
            onSlidingStart={(time) => {
              setHideControls(false);
              setDrag({ start: position, time });
            }}
            onValueChange={(time) => setDrag((previous) => (previous ? { ...previous, time } : previous))}
            onSlidingComplete={(time) => {
              setDrag(undefined);
              setSeek(time);
              seekTo(player, time);
            }}
          />
          <View style={styles.transport}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'}
              onPress={toggle}
              style={styles.button}
            >
              <PlayGlyph playing={isPlaying} size={22} color="#fff" />
            </Pressable>
            <Text style={styles.time}>
              {clock(drag?.time ?? position)} / {clock(duration)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fullscreen ? 'Exit full screen' : 'Full screen'}
              onPress={() => {
                setHideControls(false);
                expand(!fullscreen);
              }}
              style={[styles.button, styles.expand]}
            >
              <Ionicons name={fullscreen ? 'contract-outline' : 'expand-outline'} size={23} color="#fff" />
            </Pressable>
          </View>
        </View>
      )}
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
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    paddingHorizontal: 8,
    paddingTop: 7,
    backgroundColor: '#0007',
  },
  centerControl: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#000a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickExpand: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: '#0007',
  },
  slider: { height: 28 },
  transport: { flexDirection: 'row', alignItems: 'center' },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  expand: { marginLeft: 'auto' },
  time: { color: '#fff', fontSize: 12, fontVariant: ['tabular-nums'] },
  text: { color: '#fff' },
});
