import Ionicons from '@expo/vector-icons/Ionicons';
import * as Documents from 'expo-document-picker';
import * as Picker from 'expo-image-picker';
import * as Library from 'expo-media-library/legacy';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProfileTracks, type Upload } from './api';
import { useAppTheme } from './AppTheme';
import { PhoneMusic } from './PhoneMusic';
import { readMedia } from './media';
import { clock } from './Music';
import { useSession } from './Session';
import { usePagedList } from './usePagedList';

const tabs = [
  ['photo', 'Images', 'images-outline'],
  ['video', 'Videos', 'videocam-outline'],
  ['track', 'Music', 'musical-notes-outline'],
  ['file', 'Documents', 'document-outline'],
] as const;

export function Attachments({
  files,
  setFiles,
  close,
  post = false,
  sending = false,
  children,
}: {
  files: Upload[];
  setFiles: (items: Upload[]) => void;
  close: () => void;
  post?: boolean;
  sending?: boolean;
  children?: ReactNode;
}) {
  const { colors } = useAppTheme();
  const { session } = useSession();
  const [tab, selectTab] = useState<Upload['kind']>('photo');
  const [phoneMusic, selectPhoneMusic] = useState(false);
  const [busy, setBusy] = useState(false);
  const disabled = sending || busy;
  const gallery = tab === 'photo' || tab === 'video';

  async function toggleAsset(asset: Library.Asset, kind: 'photo' | 'video') {
    if (disabled) return;
    if (files.some((file) => file.kind === kind && file.assetId === asset.id)) {
      setFiles(files.filter((file) => file.kind !== kind || file.assetId !== asset.id));
      return;
    }
    setBusy(true);
    try {
      const info = Platform.OS === 'ios' ? await Library.getAssetInfoAsync(asset) : null;
      const collection = kind === 'photo' ? 'images' : 'video';
      const uri =
        Platform.OS === 'android'
          ? 'content://media/external/' + collection + '/media/' + asset.id
          : info?.localUri;
      if (!uri) throw new Error('Missing local media');
      const extension = asset.filename.split('.').pop()?.toLowerCase();
      const type =
        kind === 'photo'
          ? 'image/' + (!extension || extension === 'jpg' ? 'jpeg' : extension)
          : extension === 'mov'
            ? 'video/quicktime'
            : extension === 'webm'
              ? 'video/webm'
              : 'video/mp4';
      setFiles([...files, { kind, uri, name: asset.filename, assetId: asset.id, type }]);
    } catch {
      Alert.alert('Could not open this file. Try the system picker.');
    } finally {
      setBusy(false);
    }
  }

  async function choose(kind: Upload['kind']) {
    if (disabled) return;
    setBusy(true);
    try {
      let extra: Upload[];
      if (kind === 'photo' || kind === 'video') {
        const result = await Picker.launchImageLibraryAsync({
          mediaTypes: [kind === 'photo' ? 'images' : 'videos'],
          allowsMultipleSelection: true,
        });
        if (result.canceled) return;
        extra = result.assets.map((asset) => ({
          kind,
          uri: asset.uri,
          name: asset.fileName || (kind === 'photo' ? 'image.jpg' : 'video.mp4'),
          type: asset.mimeType || (kind === 'photo' ? 'image/jpeg' : 'video/mp4'),
          file: asset.file,
          size: asset.fileSize,
          assetId: asset.assetId ?? undefined,
        }));
      } else {
        const result = await Documents.getDocumentAsync({
          type: kind === 'track' ? 'audio/*' : '*/*',
          multiple: true,
          copyToCacheDirectory: true,
          base64: false,
        });
        if (result.canceled) return;
        extra = result.assets.map((asset) => ({
          kind,
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType || 'application/octet-stream',
          file: asset.file,
          size: asset.size,
        }));
      }
      setFiles([
        ...files,
        ...extra.filter(
          (item) =>
            !files.some(
              (file) =>
                file.kind === item.kind &&
                (file.uri === item.uri || (item.assetId && file.assetId === item.assetId)),
            ),
        ),
      ]);
    } catch {
      Alert.alert('Could not open the selected files. Try the system picker.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable
          accessibilityLabel="Close attachments"
          disabled={busy}
          style={{ flex: 1 }}
          onPress={close}
        />
        <SafeAreaView
          edges={['bottom']}
          style={[styles.sheet, { height: files.length ? '86%' : '70%', backgroundColor: colors.surface }]}
        >
          <View style={styles.header}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
              {tab === 'photo' ? 'Gallery' : tabs.find(([kind]) => kind === tab)?.[1]}
            </Text>
            {gallery && (
              <Text
                accessibilityRole="button"
                onPress={() => void choose(tab)}
                style={{ color: colors.accent, fontWeight: '700' }}
              >
                {tab === 'photo' ? 'All photos' : 'All videos'}
              </Text>
            )}
          </View>
          {gallery ? (
            <GalleryGrid
              key={tab}
              kind={tab}
              files={files}
              disabled={disabled}
              toggle={(asset) => void toggleAsset(asset, tab)}
              choose={() => void choose(tab)}
            />
          ) : tab === 'track' ? (
            <>
              <View style={styles.musicTabs}>
                {(['My music', 'From phone'] as const).map((label, index) => (
                  <Pressable
                    key={label}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: phoneMusic === Boolean(index) }}
                    disabled={disabled}
                    onPress={() => selectPhoneMusic(Boolean(index))}
                    style={[
                      styles.pill,
                      {
                        backgroundColor:
                          phoneMusic === Boolean(index) ? colors.accentSoft : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              {phoneMusic ? (
                Platform.OS === 'android' ? (
                  <PhoneMusic files={files} setFiles={setFiles} disabled={disabled} />
                ) : (
                  <PickerButton
                    label="Choose audio files"
                    onPress={() => void choose('track')}
                    disabled={disabled}
                  />
                )
              ) : session?.account.username ? (
                <MyTracks
                  key={session.account.id}
                  username={session.account.username}
                  files={files}
                  disabled={disabled}
                  toggle={(item) =>
                    setFiles(
                      files.some((file) => file.trackId === item.trackId)
                        ? files.filter((file) => file.trackId !== item.trackId)
                        : [...files, item],
                    )
                  }
                />
              ) : (
                <Text style={{ color: colors.secondary, padding: 16, flex: 1 }}>
                  Sign in to see your music.
                </Text>
              )}
            </>
          ) : (
            <PickerButton label="Choose documents" disabled={disabled} onPress={() => void choose('file')} />
          )}
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={styles.categories}
          >
            {tabs.map(([kind, label, icon]) =>
              post && kind === 'file' ? null : (
                <Pressable
                  key={kind}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === kind }}
                  disabled={disabled}
                  onPress={() => {
                    selectTab(kind);
                    if (kind !== 'track') selectPhoneMusic(false);
                  }}
                  style={[styles.category, { backgroundColor: tab === kind ? colors.accentSoft : undefined }]}
                >
                  <Ionicons name={icon} size={24} color={colors.accent} />
                  <Text style={{ fontSize: 13, color: colors.text }}>{label}</Text>
                </Pressable>
              ),
            )}
          </ScrollView>
          {files.length > 0 &&
            (post ? (
              <Pressable
                accessibilityRole="button"
                onPress={close}
                disabled={disabled}
                style={[styles.attach, { backgroundColor: colors.action }]}
              >
                <Text style={{ color: colors.onAction, fontWeight: '700' }}>Attach · {files.length}</Text>
              </Pressable>
            ) : (
              <View style={{ paddingBottom: 8 }}>{children}</View>
            ))}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function GalleryGrid({
  kind,
  files,
  disabled,
  toggle,
  choose,
}: {
  kind: 'photo' | 'video';
  files: Upload[];
  disabled: boolean;
  toggle: (asset: Library.Asset) => void;
  choose: () => void;
}) {
  const { colors } = useAppTheme();
  const cursor = useRef<string | undefined>(undefined);
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      if (Platform.OS === 'web') return { items: [], next: null };
      if (page === 1) {
        const existing = await Library.getPermissionsAsync(false, [kind]);
        const permission =
          existing.granted || !existing.canAskAgain
            ? existing
            : await Library.requestPermissionsAsync(false, [kind]);
        if (!permission.granted || signal.aborted) return { items: [], next: null };
      }
      const result = await Library.getAssetsAsync({
        first: 45,
        after: page === 1 ? undefined : cursor.current,
        mediaType: kind,
        sortBy: [['creationTime', false]],
      });
      if (signal.aborted) return { items: [], next: null };
      const hasNext = result.hasNextPage && !!result.endCursor && result.endCursor !== cursor.current;
      cursor.current = result.endCursor;
      return { items: result.assets, next: hasNext ? page + 1 : null };
    },
    [kind],
  );
  const { items, loading, loadMore, failedPage, retry } = usePagedList(getPage);

  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={items}
      numColumns={3}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      keyExtractor={(asset) => asset.id}
      style={{ flex: 1 }}
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <PickerButton
            label={kind === 'photo' ? 'Choose photos' : 'Choose videos'}
            onPress={choose}
            disabled={disabled}
          />
        ) : undefined
      }
      ListFooterComponent={<ListStatus loading={loading} failed={failedPage !== null} retry={retry} />}
      renderItem={({ item }) => {
        const checked = files.some((file) => file.kind === kind && file.assetId === item.id);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.filename}
            accessibilityState={{ selected: checked }}
            disabled={disabled}
            onPress={() => toggle(item)}
            style={[styles.tile, { backgroundColor: checked ? colors.accentSoft : colors.surfaceMuted }]}
          >
            {kind === 'photo' ? (
              <Image
                source={{ uri: item.uri }}
                style={[StyleSheet.absoluteFill, { opacity: checked ? 0.55 : 1 }]}
              />
            ) : (
              <View style={styles.videoTile}>
                <Ionicons name="videocam-outline" size={24} color={colors.accent} />
                <Text numberOfLines={2} style={{ color: colors.text, textAlign: 'center', fontSize: 11 }}>
                  {item.filename}
                </Text>
                <Text style={{ color: colors.secondary, fontSize: 11 }}>{clock(item.duration)}</Text>
              </View>
            )}
            {checked && (
              <Ionicons name="checkmark-circle" size={26} color={colors.action} style={styles.check} />
            )}
          </Pressable>
        );
      }}
    />
  );
}

function MyTracks({
  username,
  files,
  disabled,
  toggle,
}: {
  username: string;
  files: Upload[];
  disabled: boolean;
  toggle: (item: Upload) => void;
}) {
  const { colors } = useAppTheme();
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      const result = await getProfileTracks(username, page, signal);
      const items = (result.tracks ?? []).flatMap((track) => {
        const id = Number(track.pk ?? track.id);
        const item = readMedia(track, String(id), 'track');
        return Number.isSafeInteger(id) && id > 0 && item ? [{ ...item, trackId: id }] : [];
      });
      return { items, next: page < result.num_pages ? page + 1 : null };
    },
    [username],
  );
  const { items, loading, loadMore, failedPage, retry } = usePagedList(getPage);
  return (
    <FlatList
      data={items}
      style={{ flex: 1 }}
      keyExtractor={(item) => item.id}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <Text style={{ padding: 16, color: colors.secondary }}>No tracks in your library yet.</Text>
        ) : undefined
      }
      ListFooterComponent={<ListStatus loading={loading} failed={failedPage !== null} retry={retry} />}
      renderItem={({ item }) => {
        const selected = files.some((file) => file.trackId === item.trackId);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            disabled={disabled || !item.sources.length}
            onPress={() =>
              toggle({
                kind: 'track',
                trackId: item.trackId,
                uri: item.sources[0],
                name: item.title,
                type: 'audio/*',
              })
            }
            style={[styles.track, { backgroundColor: selected ? colors.accentSoft : colors.surface }]}
          >
            <Ionicons name="musical-note-outline" size={22} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '600' }}>
                {item.title}
              </Text>
              {item.detail && (
                <Text numberOfLines={1} style={{ color: colors.secondary }}>
                  {item.detail}
                </Text>
              )}
            </View>
            <Ionicons
              name={selected ? 'checkmark-circle' : 'add-circle-outline'}
              size={24}
              color={colors.accent}
            />
          </Pressable>
        );
      }}
    />
  );
}

function ListStatus({ loading, failed, retry }: { loading: boolean; failed: boolean; retry: () => void }) {
  const { colors } = useAppTheme();
  if (loading)
    return (
      <ActivityIndicator
        accessibilityLabel="Loading attachments"
        color={colors.accent}
        style={{ padding: 12 }}
      />
    );
  if (failed) return <PickerButton label="Could not load. Tap to retry" onPress={retry} />;
  return null;
}

function PickerButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={styles.pickerButton}>
      <Text style={{ color: colors.accent, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0007' },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  musicTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  pill: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20 },
  categories: { flexGrow: 1, justifyContent: 'space-evenly', padding: 8 },
  category: { alignItems: 'center', borderRadius: 12, padding: 8, minWidth: 74, gap: 4 },
  tile: { width: '33.33%', aspectRatio: 1, borderWidth: 1, borderColor: 'transparent', overflow: 'hidden' },
  videoTile: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8, gap: 3 },
  check: { position: 'absolute', right: 6, top: 6 },
  attach: { margin: 12, padding: 14, borderRadius: 24, alignItems: 'center' },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 52,
    gap: 12,
  },
  pickerButton: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18 },
});

export function PendingFiles({
  files,
  setFiles,
  disabled,
}: {
  files: Upload[];
  setFiles: (items: Upload[]) => void;
  disabled: boolean;
}) {
  const { colors } = useAppTheme();
  if (!files.length) return null;
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, maxHeight: 66 }}>
      {files.map((item, index) => (
        <Pressable
          key={index}
          disabled={disabled}
          accessibilityLabel={'Remove ' + (item.title ?? item.name)}
          onPress={() => setFiles(files.filter((_, i) => i !== index))}
          style={{
            backgroundColor: colors.accentSoft,
            margin: 4,
            borderRadius: 12,
            padding: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {item.kind === 'photo' && (
            <Image source={{ uri: item.uri }} style={{ width: 36, height: 36, borderRadius: 6 }} />
          )}
          <Text numberOfLines={1} style={{ maxWidth: 124, color: colors.text }}>
            {item.title ?? item.name}
          </Text>
          <Ionicons name="close" color={colors.accent} size={18} />
        </Pressable>
      ))}
    </ScrollView>
  );
}
