import { TrackRow } from './Music';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { themedStyles, useAppTheme } from './AppTheme';
import type { MediaItem } from './media';
import MediaPlayer from './MediaPlayer';
import { VideoPlayer } from './VideoPlayer';

export function MediaImage({
  sources,
  style,
  contain,
  label,
}: {
  sources: string[];
  style?: StyleProp<ViewStyle>;
  contain?: boolean;
  label?: string;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const [failed, setFailed] = useState<string[]>([]);
  const uri = sources.find((source) => !failed.includes(source));
  return (
    <View style={[styles.imageFrame, style]}>
      {uri ? (
        <Image
          key={uri}
          source={{ uri }}
          accessibilityLabel={label}
          style={styles.image}
          resizeMode={contain ? 'contain' : 'cover'}
          onError={() => setFailed((current) => [...current, uri])}
        />
      ) : (
        <Ionicons name="image-outline" size={28} color={colors.muted} />
      )}
    </View>
  );
}

export function MediaPreview({
  item,
  onOpen,
  style,
  contain = false,
}: {
  item: MediaItem;
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
  contain?: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  if (item.category === 'track' && !item.voice) return <TrackRow item={item} />;
  const photo = item.category === 'photo';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${item.title}`}
      onPress={onOpen}
      style={[photo ? styles.photo : styles.mediaRow, style]}
    >
      {photo ? (
        <MediaImage sources={item.sources} style={styles.fill} contain={contain} />
      ) : (
        <>
          <View style={styles.mediaIcon}>
            <Ionicons
              name={item.category === 'track' ? 'musical-note' : 'play'}
              color={colors.accent}
              size={21}
            />
          </View>
          <View style={styles.details}>
            <Text style={styles.mediaTitle} numberOfLines={1}>
              {item.title}
            </Text>
            {item.detail ? (
              <Text style={styles.detail} numberOfLines={1}>
                {item.detail}
              </Text>
            ) : null}
          </View>
          <Ionicons name="play-circle-outline" color={colors.accent} size={24} />
        </>
      )}
    </Pressable>
  );
}

export function MediaViewer<T extends MediaItem>({
  item,
  onClose,
  reload,
}: {
  item: T;
  onClose: () => void;
  reload?: (item: T, signal: AbortSignal) => Promise<T | undefined>;
}) {
  const { mode } = useAppTheme();
  const styles = useStyles();
  const [media, setMedia] = useState(item);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function refresh() {
    if (!reload || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setReloading(true);
    setReloadError(false);
    try {
      const fresh = await reload(item, controller.signal);
      if (controller.signal.aborted) return;
      if (!fresh?.sources.length) {
        setReloadError(true);
        return;
      }
      setMedia(fresh);
      setRevision((value) => value + 1);
    } catch {
      if (!controller.signal.aborted) setReloadError(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setReloading(false);
    }
  }

  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView style={styles.viewer}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close media"
            onPress={onClose}
            style={styles.close}
          >
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
          <View style={styles.details}>
            <Text style={styles.viewerTitle} numberOfLines={2}>
              {media.title}
            </Text>
            {media.detail ? <Text style={styles.viewerDetail}>{media.detail}</Text> : null}
          </View>
        </View>
        <View style={styles.stage}>
          {!media.sources.length ? (
            <Text style={styles.viewerDetail}>Media unavailable.</Text>
          ) : media.category === 'photo' ? (
            <MediaImage
              key={revision}
              sources={media.sources}
              label={media.title}
              style={styles.fill}
              contain
            />
          ) : (
            <View style={media.category === 'video' ? styles.video : styles.audio}>
              {media.category === 'video' ? (
                <VideoPlayer key={revision} item={media} />
              ) : (
                <MediaPlayer
                  key={revision}
                  sources={media.sources}
                  title={media.title}
                  mode={mode}
                  dom={{ scrollEnabled: false, style: styles.player }}
                />
              )}
            </View>
          )}
        </View>
        {reload ? (
          <Pressable accessibilityRole="button" onPress={refresh} disabled={reloading} style={styles.reload}>
            <Text style={styles.viewerTitle}>{reloading ? 'Reloading…' : 'Reload media'}</Text>
          </Pressable>
        ) : null}
        {reloadError ? (
          <Text accessibilityRole="alert" style={styles.reloadError}>
            Could not refresh this media.
          </Text>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    fill: { width: '100%', height: '100%' },
    photo: {
      width: '100%',
      aspectRatio: 1.35,
      borderRadius: 10,
      overflow: 'hidden',
      backgroundColor: colors.surfaceMuted,
    },
    imageFrame: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    image: { width: '100%', height: '100%' },
    mediaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      padding: 8,
      gap: 8,
      borderRadius: 10,
      backgroundColor: colors.surfaceMuted,
    },
    mediaIcon: {
      width: 36,
      height: 36,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSoft,
    },
    details: { flex: 1, minWidth: 0 },
    mediaTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
    detail: { color: colors.secondary, fontSize: 13 },
    viewer: { flex: 1, backgroundColor: '#101820' },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
    close: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
    viewerTitle: { color: '#fff', fontSize: 16, fontWeight: '600' },
    viewerDetail: { color: '#bdc9d6', fontSize: 14 },
    stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    video: { alignSelf: 'stretch', flex: 1 },
    audio: { alignSelf: 'stretch', height: 72, marginHorizontal: 14 },
    player: { flex: 1, backgroundColor: '#101820' },
    reload: { alignSelf: 'center', padding: 14 },
    reloadError: { color: '#ffb7b7', textAlign: 'center', paddingBottom: 12 },
  }),
);
