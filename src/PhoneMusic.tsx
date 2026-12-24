import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule } from 'expo';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Library from 'expo-media-library/legacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Upload } from './api';
import { useAppTheme } from './AppTheme';
import { useCalls } from './calls/CallContext';
import { clock, Timeline, usePauseMusic } from './Music';
import { PlayGlyph } from './PlayGlyph';
import { usePagedList } from './usePagedList';

type PhoneTrack = {
  id: string;
  uri: string;
  filename: string;
  title: string;
  artist?: string;
  duration: number;
  mimeType: string;
  size: number;
};

const music = requireOptionalNativeModule<{
  page(offset: number, query: string): Promise<{ items: PhoneTrack[]; nextOffset: number | null }>;
}>('LitLoopPhoneMusic');

export function PhoneMusic({
  files,
  setFiles,
  disabled,
  onUpload,
}: {
  files: Upload[];
  setFiles: (files: Upload[]) => void;
  disabled: boolean;
  onUpload?: (file: Upload) => void;
}) {
  const { colors } = useAppTheme();
  const { busy: callActive } = useCalls();
  const pauseMusic = usePauseMusic();
  const player = useAudioPlayer(null, { updateInterval: 150 });
  const status = useAudioPlayerStatus(player);
  const [preview, setPreview] = useState<PhoneTrack>();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const offset = useRef(0);
  const [permissionDenied, setPermissionDenied] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      if (!music) throw new Error('The phone library is unavailable.');
      if (page === 1) {
        offset.current = 0;
        const before = await Library.getPermissionsAsync(false, ['audio']);
        const permission =
          before.granted || !before.canAskAgain
            ? before
            : await Library.requestPermissionsAsync(false, ['audio']);
        if (!signal.aborted) setPermissionDenied(!permission.granted);
        if (!permission.granted || signal.aborted) return { items: [], next: null };
      }
      const result = await music.page(offset.current, query);
      if (!signal.aborted && result.nextOffset !== null) offset.current = result.nextOffset;
      return { items: result.items, next: result.nextOffset === null ? null : page + 1 };
    },
    [query],
  );
  const { items, loading, refreshing, failedPage, refresh, retry, loadMore } = usePagedList(getPage);

  useEffect(() => {
    if (callActive || disabled) player.pause();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') player.pause();
    });
    return () => subscription.remove();
  }, [callActive, disabled, player]);

  function togglePreview(item: PhoneTrack) {
    if (callActive || disabled) return;
    if (preview?.uri === item.uri && player.playing) {
      player.pause();
      return;
    }
    pauseMusic?.();
    if (preview?.uri !== item.uri) {
      player.replace({ uri: item.uri });
      setPreview(item);
    } else if (player.duration > 0 && player.currentTime >= player.duration) {
      void player.seekTo(0).catch(() => {});
    }
    player.play();
  }

  return (
    <>
      <TextInput
        accessibilityLabel="Search phone tracks"
        placeholder="Search phone tracks"
        placeholderTextColor={colors.secondary}
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
        style={[styles.search, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
      />
      {!query && <Text style={[styles.recent, { color: colors.secondary }]}>Recent</Text>}
      <FlatList
        style={{ flex: 1 }}
        data={items}
        refreshing={refreshing}
        keyboardShouldPersistTaps="handled"
        onRefresh={refresh}
        onEndReached={loadMore}
        onEndReachedThreshold={0.55}
        keyExtractor={({ id }) => id}
        ListEmptyComponent={
          !loading && failedPage === null ? (
            permissionDenied ? (
              <Text
                accessibilityRole="button"
                onPress={() => void Linking.openSettings()}
                style={[styles.message, { color: colors.accent }]}
              >
                Allow music access in Android settings, then pull down to refresh.
              </Text>
            ) : (
              <Text style={[styles.message, { color: colors.secondary }]}>
                {query ? 'No matching tracks.' : 'No music found on this phone.'}
              </Text>
            )
          ) : undefined
        }
        ListFooterComponent={
          loading && !refreshing ? (
            <ActivityIndicator color={colors.accent} />
          ) : failedPage !== null ? (
            <Text
              accessibilityRole="button"
              onPress={retry}
              style={[styles.message, { color: colors.accent }]}
            >
              Could not load music. Tap to retry.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => {
          const file: Upload = {
            kind: 'track',
            uri: item.uri,
            name: item.filename,
            title: item.title,
            artist: item.artist,
            duration: item.duration,
            type: item.mimeType,
            size: item.size,
          };
          const selected = files.some((file) => file.uri === item.uri);
          const playing = preview?.uri === item.uri && status.playing;
          return (
            <View style={[styles.track, { backgroundColor: selected ? colors.accentSoft : colors.surface }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${playing ? 'Pause' : 'Preview'} ${item.title}`}
                disabled={disabled || callActive}
                onPress={() => togglePreview(item)}
                style={styles.previewButton}
              >
                <PlayGlyph playing={playing} color={colors.accent} size={21} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>
                    {item.title}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.secondary }}>
                    {item.artist || 'Unknown artist'} · {clock(item.duration)}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole={onUpload ? 'button' : 'checkbox'}
                accessibilityLabel={`${onUpload ? 'Upload' : 'Attach'} ${item.title}`}
                accessibilityState={onUpload ? undefined : { checked: selected }}
                disabled={disabled}
                onPress={() => {
                  if (onUpload) onUpload(file);
                  else
                    setFiles(selected ? files.filter((entry) => entry.uri !== item.uri) : [...files, file]);
                }}
                style={styles.attachButton}
              >
                <Ionicons
                  name={
                    onUpload ? 'cloud-upload-outline' : selected ? 'checkmark-circle' : 'add-circle-outline'
                  }
                  color={colors.accent}
                  size={24}
                />
              </Pressable>
            </View>
          );
        }}
      />
      {preview && (
        <View style={[styles.previewPanel, { borderColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause preview' : 'Play preview'}
            disabled={disabled || callActive}
            onPress={() => togglePreview(preview)}
            style={styles.attachButton}
          >
            <PlayGlyph playing={status.playing} color={colors.accent} size={21} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>
              {preview.title}
            </Text>
            <Timeline key={preview.uri} player={player} />
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 56,
    gap: 12,
  },
  message: { padding: 16 },
  search: { marginHorizontal: 16, marginVertical: 4, borderRadius: 12, paddingHorizontal: 12, minHeight: 42 },
  recent: { marginHorizontal: 16, marginTop: 3, fontWeight: '600' },
  previewButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  attachButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  previewPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
