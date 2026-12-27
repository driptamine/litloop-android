import Slider from '@react-native-community/slider';
import { useTrackLibrary } from './TrackLibrary';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Documents from 'expo-document-picker';
import * as Picker from 'expo-image-picker';
import * as Library from 'expo-media-library/legacy';
import { type ComponentRef, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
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
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UploadProgressView } from './UploadProgress';
import { getProfileTracks, uploadLibraryTrack, type Upload, type UploadProgress } from './api';
import { useAppTheme } from './AppTheme';
import { PhoneMusic } from './PhoneMusic';
import { readMedia, type MediaItem } from './media';
import { clock, TrackCoverButton, TrackRow } from './Music';
import { useBottomOverlayHeight } from './Navigation';
import { useSession } from './Session';
import { usePagedList } from './usePagedList';

const tabs = [
  ['photo', 'Photos & videos', 'images-outline'],
  ['track', 'Music', 'musical-notes-outline'],
  ['file', 'Documents', 'document-outline'],
] as const;
const galleryMedia: ('photo' | 'video')[] = ['photo', 'video'];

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
  const [tab, selectTab] = useState<(typeof tabs)[number][0]>('photo');
  const [phoneMusic, selectPhoneMusic] = useState(false);
  const [libraryUpload, setLibraryUpload] = useState(false);
  const uploadingTrack = useRef(false);
  const [transfer, setTransfer] = useState<UploadProgress>();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const disabled = sending || busy;
  const gallery = tab === 'photo';

  async function toggleAsset(asset: Library.Asset) {
    if (disabled) return;
    const kind = asset.mediaType === 'video' ? 'video' : 'photo';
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

  async function savePhoneTrack(file: Upload) {
    if (disabled || uploadingTrack.current) return;
    uploadingTrack.current = true;
    setBusy(true);
    try {
      await uploadLibraryTrack(file, setTransfer);
      setLibraryUpload(false);
      selectPhoneMusic(false);
    } catch {
      Alert.alert('Could not upload the track. Try again.');
    } finally {
      setTransfer(undefined);
      uploadingTrack.current = false;
      setBusy(false);
    }
  }

  async function choose(kind: typeof tab, saveToLibrary = false) {
    if (disabled) return;
    setBusy(true);
    try {
      let extra: Upload[];
      if (kind === 'photo') {
        const result = await Picker.launchImageLibraryAsync({
          mediaTypes: ['images', 'videos'],
          allowsMultipleSelection: true,
        });
        if (result.canceled) return;
        extra = result.assets.map((asset) => {
          const video = asset.type === 'video' || asset.mimeType?.startsWith('video/');
          return {
            kind: video ? 'video' : 'photo',
            uri: asset.uri,
            name: asset.fileName || (video ? 'video.mp4' : 'image.jpg'),
            type: asset.mimeType || (video ? 'video/mp4' : 'image/jpeg'),
            file: asset.file,
            size: asset.fileSize,
            assetId: asset.assetId ?? undefined,
          };
        });
      } else {
        const result = await Documents.getDocumentAsync({
          type: kind === 'track' ? 'audio/*' : '*/*',
          multiple: !saveToLibrary,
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
      if (saveToLibrary) {
        if (extra[0]) await uploadLibraryTrack(extra[0], setTransfer);
        setLibraryUpload(false);
        selectPhoneMusic(false);
        return;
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
      Alert.alert(
        saveToLibrary
          ? 'Could not upload the track. Try again.'
          : 'Could not open the selected files. Try the system picker.',
      );
    } finally {
      setTransfer(undefined);
      setBusy(false);
    }
  }

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={close}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        {!expanded && (
          <Pressable
            accessibilityLabel="Close attachments"
            disabled={busy}
            style={{ flex: 1 }}
            onPress={close}
          />
        )}
        <SafeAreaView
          edges={expanded ? ['top', 'bottom'] : ['bottom']}
          style={[
            !expanded && styles.sheet,
            { height: expanded ? '100%' : files.length ? '86%' : '70%', backgroundColor: colors.surface },
          ]}
        >
          <View style={styles.header}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
              {tab === 'photo' ? 'Gallery' : tabs.find(([kind]) => kind === tab)?.[1]}
            </Text>
            <View style={styles.headerActions}>
              {gallery && (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => void choose('photo')}
                >
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>All media</Text>
                </Pressable>
              )}
              {(gallery || expanded) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={expanded ? 'Close attachments' : 'Expand gallery'}
                  disabled={disabled}
                  hitSlop={10}
                  onPress={expanded ? close : () => setExpanded(true)}
                >
                  <Ionicons name={expanded ? 'close' : 'expand-outline'} size={22} color={colors.text} />
                </Pressable>
              )}
            </View>
          </View>
          {gallery ? (
            <GalleryGrid
              files={files}
              disabled={disabled}
              toggle={(asset) => void toggleAsset(asset)}
              choose={() => void choose('photo')}
              onExpand={() => setExpanded(true)}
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
                    onPress={() => {
                      setLibraryUpload(false);
                      selectPhoneMusic(Boolean(index));
                    }}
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
              {!phoneMusic && session && (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => {
                    setLibraryUpload(true);
                    selectPhoneMusic(true);
                    if (Platform.OS !== 'android') void choose('track', true);
                  }}
                  style={styles.uploadMusic}
                >
                  <Ionicons name="cloud-upload-outline" size={21} color={colors.accent} />
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>Upload from phone</Text>
                </Pressable>
              )}
              {busy && transfer && <UploadProgressView progress={transfer} />}
              {phoneMusic && libraryUpload && (
                <Text style={[styles.uploadMusic, { color: colors.secondary }]}>
                  {busy ? 'Uploading track…' : 'Choose a track to upload to My music.'}
                </Text>
              )}
              {phoneMusic ? (
                Platform.OS === 'android' ? (
                  <PhoneMusic
                    files={files}
                    setFiles={setFiles}
                    disabled={disabled}
                    onUpload={libraryUpload ? (item) => void savePhoneTrack(item) : undefined}
                  />
                ) : (
                  <PickerButton
                    label="Choose audio files"
                    onPress={() => void choose('track', libraryUpload)}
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

type GalleryProps = {
  files: Upload[];
  disabled: boolean;
  toggle: (asset: Library.Asset) => void;
  choose: () => void;
  onExpand: () => void;
};

function monthIndex(timestamp: number) {
  const date = new Date(timestamp);
  return date.getFullYear() * 12 + date.getMonth();
}

function monthStart(index: number) {
  return new Date(Math.floor(index / 12), index % 12, 1).getTime();
}

const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });

function GalleryGrid(props: GalleryProps) {
  const { colors } = useAppTheme();
  const { choose, disabled } = props;
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(Platform.OS !== 'web');
  const [range, setRange] = useState<{ earliest: number; latest: number }>();
  const [selected, select] = useState<number>();
  const [dragging, drag] = useState<number>();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    async function prepare() {
      const existing = await Library.getPermissionsAsync(false, galleryMedia);
      const permission =
        existing.granted || !existing.canAskAgain
          ? existing
          : await Library.requestPermissionsAsync(false, galleryMedia);
      if (!active || !permission.granted) return;
      setAllowed(true);
      const [oldest, newest] = await Promise.all([
        Library.getAssetsAsync({ first: 1, mediaType: galleryMedia, sortBy: [['creationTime', true]] }),
        Library.getAssetsAsync({ first: 1, mediaType: galleryMedia, sortBy: [['creationTime', false]] }),
      ]);
      const from = oldest.assets[0]?.creationTime;
      const to = newest.assets[0]?.creationTime;
      if (active && from && to && Number.isFinite(from) && Number.isFinite(to)) {
        setRange({ earliest: monthIndex(from), latest: monthIndex(to) });
      }
    }
    void prepare()
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!allowed)
    return loading ? (
      <ListStatus loading failed={false} retry={() => {}} />
    ) : (
      <PickerButton label="Choose photos and videos" onPress={choose} disabled={disabled} />
    );

  const shown = dragging ?? selected ?? range?.latest;
  return (
    <View style={{ flex: 1 }}>
      {range && shown !== undefined && (
        <View style={styles.dateBar}>
          {selected !== undefined && (
            <Pressable accessibilityRole="button" onPress={() => select(undefined)} style={styles.allDates}>
              <Text style={{ color: colors.accent, fontWeight: '700' }}>All dates</Text>
            </Pressable>
          )}
          <View style={[styles.datePill, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
              {monthLabel.format(monthStart(shown))}
            </Text>
            <Slider
              accessibilityLabel="Gallery month and year"
              accessibilityValue={{ text: monthLabel.format(monthStart(shown)) }}
              minimumValue={0}
              maximumValue={Math.max(1, range.latest - range.earliest)}
              step={1}
              value={(selected ?? range.latest) - range.earliest}
              disabled={disabled || range.earliest === range.latest}
              thumbTintColor={colors.accent}
              minimumTrackTintColor={colors.accent}
              maximumTrackTintColor={colors.border}
              style={styles.dateSlider}
              onValueChange={(value) => drag(range.earliest + Math.round(value))}
              onSlidingComplete={(value) => {
                select(range.earliest + Math.round(value));
                drag(undefined);
              }}
            />
          </View>
        </View>
      )}
      <GalleryResults key={selected ?? 'all'} {...props} selectedMonth={selected} />
    </View>
  );
}

function GalleryResults({
  files,
  disabled,
  toggle,
  choose,
  onExpand,
  selectedMonth,
}: GalleryProps & { selectedMonth?: number }) {
  const { colors } = useAppTheme();
  const cursor = useRef<string | undefined>(undefined);
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      const result = await Library.getAssetsAsync({
        first: 45,
        after: page === 1 ? undefined : cursor.current,
        mediaType: galleryMedia,
        sortBy: [['creationTime', false]],
        ...(selectedMonth === undefined
          ? {}
          : {
              createdAfter: monthStart(selectedMonth),
              createdBefore: monthStart(selectedMonth + 1) - 1,
            }),
      });
      if (signal.aborted) return { items: [], next: null };
      const hasNext = result.hasNextPage && !!result.endCursor && result.endCursor !== cursor.current;
      cursor.current = result.endCursor;
      return { items: result.assets, next: hasNext ? page + 1 : null };
    },
    [selectedMonth],
  );
  const { items, loading, loadMore, failedPage, retry } = usePagedList(getPage);

  return (
    <FlatList
      keyboardShouldPersistTaps="handled"
      data={items}
      numColumns={3}
      onScrollBeginDrag={onExpand}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      keyExtractor={(asset) => asset.id}
      style={{ flex: 1 }}
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <PickerButton label="Choose photos and videos" onPress={choose} disabled={disabled} />
        ) : undefined
      }
      ListFooterComponent={<ListStatus loading={loading} failed={failedPage !== null} retry={retry} />}
      renderItem={({ item }) => {
        const kind = item.mediaType === 'video' ? 'video' : 'photo';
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

export function MyTracks({
  username,
  files = [],
  disabled = false,
  toggle,
  header,
  topPadding = 0,
  searchRef,
  listRef,
}: {
  username: string;
  files?: Upload[];
  disabled?: boolean;
  toggle?: (item: Upload) => void;
  header?: ReactNode;
  topPadding?: number;
  searchRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  listRef?: RefObject<FlatList<MediaItem> | null>;
}) {
  const { colors } = useAppTheme();
  const overlayHeight = useBottomOverlayHeight();
  const library = useTrackLibrary();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim().toLowerCase()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      for (let current = page; !signal.aborted; current += 1) {
        const result = await getProfileTracks(username, current, signal);
        const uploaded = (result.tracks ?? []).flatMap((track) => {
          const id = Number(track.pk ?? track.id);
          const item = readMedia(track, String(id), 'track');
          if (!Number.isSafeInteger(id) || id < 1 || !item) return [];
          return !query || `${item.title} ${item.detail ?? ''}`.toLowerCase().includes(query)
            ? [{ ...item, trackId: id }]
            : [];
        });
        const saved = current === 1
          ? library.tracks.filter((item) => !query || `${item.title} ${item.detail ?? ''}`.toLowerCase().includes(query))
          : [];
        const items = [...new Map([...saved, ...uploaded].map((item) => [item.id, item])).values()];
        const next = current < result.num_pages ? current + 1 : null;
        if (!query || items.length || next === null) return { items, next };
      }
      return { items: [], next: null };
    },
    [query, username, library.tracks],
  );
  const { items, loading, loadMore, failedPage, retry, refreshing, refresh } = usePagedList(getPage);
  return (
    <FlatList
      ref={listRef}
      ListHeaderComponent={
        <>
          {header}
          <TextInput
            ref={searchRef}
            accessibilityLabel="Search My music"
            placeholder="Search My music"
            placeholderTextColor={colors.secondary}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            style={[styles.trackSearch, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
          />
          {library.failed && (
            <Text accessibilityRole="button" onPress={library.retry} style={{ padding: 12, color: colors.accent }}>
              Could not load saved music. Retry
            </Text>
          )}
        </>
      }
      data={items}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: topPadding, paddingBottom: toggle ? 0 : overlayHeight + 12 }}
      progressViewOffset={topPadding}
      refreshing={refreshing}
      onRefresh={() => {
        library.retry();
        refresh();
      }}
      keyExtractor={(item) => item.id}
      onEndReached={loadMore}
      onEndReachedThreshold={0.6}
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <Text style={{ padding: 16, color: colors.secondary }}>
            {query ? 'No matching tracks.' : 'No tracks in your library yet.'}
          </Text>
        ) : undefined
      }
      ListFooterComponent={<ListStatus loading={loading} failed={failedPage !== null} retry={retry} />}
      renderItem={({ item }) => {
        if (!toggle) return <TrackRow item={item} coverButton queue={items} flat />;
        const selected = files.some((file) => file.trackId === item.trackId);
        return (
          <View style={[styles.track, { backgroundColor: selected ? colors.accentSoft : colors.surface }]}>
            <TrackCoverButton item={item} disabled={disabled} queue={items} />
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
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 }}
            >
              <View style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}>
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
          </View>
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  trackSearch: {
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 42,
  },
  uploadMusic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  musicTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  pill: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20 },
  categories: { flexGrow: 1, justifyContent: 'space-evenly', padding: 8 },
  category: { alignItems: 'center', borderRadius: 12, padding: 8, minWidth: 74, gap: 4 },
  dateBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  allDates: { minHeight: 36, justifyContent: 'center' },
  datePill: {
    width: 178,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    minHeight: 36,
  },
  dateSlider: { flex: 1, height: 32, marginRight: -10 },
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
