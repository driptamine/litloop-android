import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveMediaUrl } from '../api';
import { themedStyles, useAppTheme } from '../AppTheme';
import { ChatAvatar } from '../ChatAvatar';
import { CallStream } from './CallStream';
import type { CallPhase, CallView } from './types';

const stateLabel: Record<CallPhase, string> = {
  incoming: 'Incoming call',
  starting: 'Starting…',
  ringing: 'Calling…',
  connecting: 'Connecting…',
  connected: 'Connected',
  ended: 'Call ended',
};

export function CallOverlay({ view, avatar, onAccept, onEnd, onMute, onCamera, onSpeaker }: {
  view: CallView;
  avatar?: string;
  onAccept: () => void;
  onEnd: () => void;
  onMute: () => void;
  onCamera: () => void;
  onSpeaker: () => void;
}) {
  const { mode, colors } = useAppTheme();
  const styles = useStyles();
  const video = view.kind === 'video';
  const incoming = view.phase === 'incoming';
  const ended = view.phase === 'ended';
  const showControls = !incoming && !ended && !!view.local;

  return (
    <Modal animationType="fade" onRequestClose={onEnd} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView accessibilityViewIsModal style={styles.screen}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <View style={styles.profile}>
          <ChatAvatar label={view.name} uri={view.avatar ?? resolveMediaUrl(avatar)} size={view.remote && video ? 52 : 100} round />
          <Text accessibilityRole="header" style={styles.name} numberOfLines={2}>{view.name}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.status}>{stateLabel[view.phase]} · {video ? 'Video' : 'Voice'}</Text>
          {view.message ? <Text accessibilityRole="alert" style={styles.message}>{view.message}</Text> : null}
        </View>
        {video && view.local ? (
          <View style={styles.video}>
            {view.remote ? <CallStream stream={view.remote} style={styles.remote} /> : null}
            {!view.cameraOff ? <CallStream local stream={view.local} style={view.remote ? styles.preview : styles.remote} /> : null}
          </View>
        ) : view.remote ? <CallStream stream={view.remote} audioOnly /> : null}
        <View style={styles.controls}>
          {showControls ? (
            <Pressable accessibilityRole="button" accessibilityLabel={view.muted ? 'Unmute microphone' : 'Mute microphone'}
              accessibilityState={{ selected: view.muted }} onPress={onMute} style={styles.control}>
              <Ionicons name={view.muted ? 'mic-off-outline' : 'mic-outline'} color={colors.text} size={24} />
            </Pressable>
          ) : null}
          {showControls && view.speakerOn !== undefined ? (
            <Pressable accessibilityRole="switch" accessibilityLabel="Speakerphone" accessibilityState={{ checked: view.speakerOn }}
              onPress={onSpeaker} style={[styles.control, view.speakerOn && styles.speakerOn]}>
              <Ionicons name={view.speakerOn ? 'volume-high' : 'volume-medium-outline'}
                color={view.speakerOn ? colors.onAction : colors.text} size={24} />
            </Pressable>
          ) : null}
          {showControls && video ? (
            <Pressable accessibilityRole="button" accessibilityLabel={view.cameraOff ? 'Turn camera on' : 'Turn camera off'}
              accessibilityState={{ selected: view.cameraOff }} onPress={onCamera} style={styles.control}>
              <Ionicons name={view.cameraOff ? 'videocam-off-outline' : 'videocam-outline'} color={colors.text} size={24} />
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={incoming ? 'Decline call' : ended ? 'Close call' : 'End call'}
            onPress={onEnd} style={[styles.control, styles.end]}>
            <Ionicons name={ended ? 'close' : 'call'} color="#fff" size={24} style={ended ? undefined : styles.hangup} />
          </Pressable>
          {incoming ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Accept call" onPress={onAccept} style={[styles.control, styles.accept]}>
              <Ionicons name="call" color="#fff" size={24} />
            </Pressable>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 18, gap: 20 },
  profile: { alignItems: 'center', gap: 8, alignSelf: 'stretch' },
  name: { color: colors.text, fontWeight: '700', fontSize: 26, textAlign: 'center' },
  status: { color: colors.secondary, fontSize: 15, textAlign: 'center' },
  message: { color: colors.error, textAlign: 'center', fontSize: 15 },
  video: { flex: 1, width: '100%', minHeight: 120, maxWidth: 620, borderRadius: 18, overflow: 'hidden', backgroundColor: '#101820' },
  remote: { width: '100%', height: '100%' },
  preview: { position: 'absolute', right: 10, bottom: 10, width: '30%', maxWidth: 120, aspectRatio: 3 / 4, borderRadius: 10, overflow: 'hidden' },
  controls: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 14, paddingVertical: 12 },
  control: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfacePressed },
  speakerOn: { backgroundColor: colors.action },
  end: { backgroundColor: '#bf3341' },
  accept: { backgroundColor: '#19734e' },
  hangup: { transform: [{ rotate: '135deg' }] },
}));
