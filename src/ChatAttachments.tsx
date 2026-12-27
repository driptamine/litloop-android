import { useScreenTopInset } from './ScreenTopInset';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getChatHistory } from './api';
import { themedStyles, useAppTheme } from './AppTheme';
import { ChatMediaPreview, ChatMediaViewer } from './ChatMedia';
import { messageMedia, type MediaCategory, type ChatAttachment } from './media';
import { ChatMiniPlayer } from './Music';

const tabs = [
  { category: 'photo', label: 'Photos' },
  { category: 'video', label: 'Videos' },
  { category: 'track', label: 'Tracks' },
] satisfies { category: MediaCategory; label: string }[];

const gridGap = 8;
const listPadding = 16;
const columns = 3;

type Props = {
  chatId: number;
  onBack: () => void;
};

export function ChatAttachments({ chatId, onBack }: Props) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const { width } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<MediaCategory>('photo');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<ChatAttachment>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        for await (const page of getChatHistory(chatId, controller.signal)) {
          if (controller.signal.aborted) return;
          const items = page.slice().reverse().flatMap(messageMedia);
          if (items.length) setAttachments((previous) => [...items, ...previous]);
        }
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [chatId, attempt]);

  function retry() {
    setAttachments([]);
    setLoadError(false);
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  const photos = activeTab === 'photo';
  const items = attachments.filter((item) => item.category === activeTab);
  const label = tabs.find((tab) => tab.category === activeTab)?.label.toLowerCase();
  const tileSize = Math.max(1, (width - 2 * listPadding - (columns - 1) * gridGap) / columns);

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={[styles.header, { paddingTop: topInset + 1 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to chat"
          onPress={onBack}
          style={styles.backButton}
        >
          <View style={styles.backArrow} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Attachments
        </Text>
      </View>
      <ChatMiniPlayer />
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((tab) => (
          <Pressable
            key={tab.category}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab.category === activeTab }}
            onPress={() => setActiveTab(tab.category)}
            style={[styles.tab, tab.category === activeTab && styles.activeTab]}
          >
            <Text style={[styles.tabLabel, tab.category === activeTab && styles.activeLabel]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        key={activeTab}
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={photos ? columns : 1}
        columnWrapperStyle={photos ? styles.columns : undefined}
        contentContainerStyle={styles.content}
        ListEmptyComponent={
          !loading && !loadError ? <Text style={styles.empty}>No {label} found</Text> : undefined
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator
              accessibilityLabel="Loading attachments"
              color={colors.positive}
              style={styles.loading}
            />
          ) : loadError ? (
            <View style={styles.status}>
              <Text style={styles.empty}>Could not load all attachments.</Text>
              <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
                <Text style={styles.activeLabel}>Try again</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ItemSeparatorComponent={photos ? undefined : () => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <ChatMediaPreview
            chatId={chatId}
            item={item}
            onOpen={() => setSelectedMedia(item)}
            style={photos ? { width: tileSize, height: tileSize } : undefined}
          />
        )}
      />
      {selectedMedia ? (
        <ChatMediaViewer
          chatId={chatId}
          key={selectedMedia.id}
          item={selectedMedia}
          onClose={() => setSelectedMedia(undefined)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 1 },
    backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    backArrow: {
      width: 11,
      height: 11,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: colors.accent,
      transform: [{ rotate: '45deg' }],
    },
    title: { color: colors.text, fontSize: 21, fontWeight: '700' },
    tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    tab: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderBottomWidth: 2,
      borderColor: 'transparent',
    },
    activeTab: { borderColor: colors.positive },
    tabLabel: { color: colors.secondary, fontSize: 14 },
    activeLabel: { color: colors.positive, fontWeight: '700' },
    content: { padding: listPadding },
    columns: { gap: gridGap, marginBottom: gridGap },
    separator: { height: gridGap },
    status: { alignItems: 'center' },
    empty: { color: colors.secondary, textAlign: 'center', paddingTop: 24, paddingBottom: 12 },
    retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
    loading: { marginTop: 24 },
  }),
);
