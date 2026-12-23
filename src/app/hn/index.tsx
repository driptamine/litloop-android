import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import {
  getHnItem,
  getHnStories,
  hnFeeds,
  hnSource,
  hnText,
  type HnFeed,
  type HnItem,
} from '../../hackerNews';
import { HnBookmark } from '../../HnDiscussion';
import { useHnBookmarks } from '../../hnBookmarks';
import { HnText } from '../../HnText';
import { PageHeader } from '../../PageHeader';
import { usePagedList } from '../../usePagedList';

export default function HackerNewsScreen() {
  const { colors } = useAppTheme();
  const [feed, setFeed] = useState<HnFeed | 'bookmarks'>('top');
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Hacker News" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={styles.tabs}
      >
        {([...Object.keys(hnFeeds), 'bookmarks'] as (HnFeed | 'bookmarks')[]).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: key === feed }}
            onPress={() => setFeed(key)}
            style={[styles.tab, { backgroundColor: key === feed ? colors.accentSoft : colors.surfaceMuted }]}
          >
            <HnText style={{ color: key === feed ? colors.accent : colors.text, fontWeight: '700' }}>
              {key === 'bookmarks' ? 'Bookmarks' : hnFeeds[key]}
            </HnText>
          </Pressable>
        ))}
      </ScrollView>
      {feed === 'bookmarks' ? <Bookmarks /> : <Feed key={feed} feed={feed} />}
    </View>
  );
}

function Feed({ feed }: { feed: HnFeed }) {
  const { colors } = useAppTheme();
  const ids = useRef<number[]>([]);
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      if (page === 1) ids.current = await getHnStories(feed, signal);
      const size = 18;
      const start = (page - 1) * size;
      const data = await Promise.all(
        ids.current.slice(start, start + size).map((id) => getHnItem(id, signal)),
      );
      const items = data.filter(
        (item): item is HnItem =>
          !!item?.title && !item.deleted && !item.dead && ['story', 'job', 'poll'].includes(item.type),
      );
      return { items, next: start + size < ids.current.length ? page + 1 : null };
    },
    [feed],
  );
  const { items, loading, refreshing, failedPage, refresh, loadMore, retry } = usePagedList(getPage);

  return (
    <FlatList
      data={items}
      keyExtractor={({ id }) => String(id)}
      refreshing={refreshing}
      onRefresh={refresh}
      onEndReached={loadMore}
      onEndReachedThreshold={0.45}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <HnText style={{ color: colors.secondary }}>No stories.</HnText>
        ) : undefined
      }
      ListFooterComponent={
        loading && !refreshing ? (
          <ActivityIndicator color={colors.accent} />
        ) : failedPage !== null ? (
          <HnText accessibilityRole="button" onPress={retry} style={{ color: colors.accent, padding: 12 }}>
            Could not load stories. Retry
          </HnText>
        ) : undefined
      }
      renderItem={({ item }) => {
        const source = hnSource(item.url);
        return (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.id) } })}
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <HnText headline style={[styles.title, { color: colors.text }]}>
              {hnText(item.title ?? '')}
            </HnText>
            <View style={styles.meta}>
              <HnText numberOfLines={1} style={{ color: colors.secondary, flexShrink: 1 }}>
                {[source?.hostname, item.by, item.score === undefined ? undefined : `${item.score} points`]
                  .filter(Boolean)
                  .join(' · ')}
              </HnText>
              <HnBookmark id={item.id} title={hnText(item.title ?? '')} />
              <View style={styles.replies}>
                <Ionicons name="chatbubble-outline" size={15} color={colors.secondary} />
                <HnText style={{ color: colors.secondary }}>
                  {item.descendants ?? item.kids?.length ?? 0}
                </HnText>
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Bookmarks() {
  const { colors } = useAppTheme();
  const bookmarks = useHnBookmarks();
  return (
    <FlatList
      data={bookmarks}
      keyExtractor={(item) => String(item.id)}
      contentContainerStyle={styles.list}
      ListEmptyComponent={<HnText style={{ color: colors.secondary }}>No Hacker News bookmarks yet.</HnText>}
      renderItem={({ item }) => (
        <View
          style={[styles.card, styles.meta, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <HnText
            headline
            accessibilityRole="link"
            style={[styles.title, { color: colors.text, flex: 1 }]}
            onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.id) } })}
          >
            {item.title}
          </HnText>
          <HnBookmark id={item.id} title={item.title} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  tabs: { gap: 7, paddingHorizontal: 12, paddingVertical: 8 },
  tab: { minHeight: 40, borderRadius: 20, justifyContent: 'center', paddingHorizontal: 14 },
  list: { padding: 12, gap: 8 },
  card: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 8 },
  title: { fontWeight: '700', fontSize: 16, lineHeight: 22 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  replies: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
