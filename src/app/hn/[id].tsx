import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { getHnItem, hnSource, hnText, type HnItem } from '../../hackerNews';
import { PageHeader } from '../../PageHeader';
import { usePagedList } from '../../usePagedList';

export default function HackerNewsStory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Story key={id} id={Number(id)} />;
}

function Story({ id }: { id: number }) {
  const { colors } = useAppTheme();
  const [story, setStory] = useState<HnItem>();
  const [openError, setOpenError] = useState(false);

  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      if (!Number.isSafeInteger(id) || id < 1) return { items: [], next: null };
      const result = await getHnItem(id, signal);
      if (!result?.title || result.deleted || result.dead) return { items: [], next: null };
      if (!signal.aborted) setStory(result);
      const kids = result.kids ?? [];
      const end = page * 12;
      const data = await Promise.all(kids.slice(end - 12, end).map((child) => getHnItem(child, signal)));
      return {
        items: data.filter((item): item is HnItem => !!item?.text && !item.deleted && !item.dead),
        next: end < kids.length ? page + 1 : null,
      };
    },
    [id],
  );

  const { items, loading, failedPage, retry, loadMore } = usePagedList(getPage);
  const source = hnSource(story?.url);
  function open(url: string) {
    setOpenError(false);
    void Linking.openURL(url).catch(() => setOpenError(true));
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Hacker News" />
      <FlatList
        data={items}
        keyExtractor={({ id: commentId }) => String(commentId)}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          story ? (
            <View style={styles.heading}>
              <Text
                accessibilityRole="header"
                style={{ color: colors.text, fontSize: 23, fontWeight: '800' }}
              >
                {hnText(story.title ?? '')}
              </Text>
              <Text style={{ color: colors.secondary }}>
                {[story.by, story.score === undefined ? undefined : `${story.score} points`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {story.text && (
                <Text selectable style={[styles.text, { color: colors.text }]}>
                  {hnText(story.text)}
                </Text>
              )}
              {source && (
                <Pressable accessibilityRole="link" onPress={() => open(source.href)}>
                  <Text style={{ color: colors.accent }}>{source.hostname} ↗</Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="link"
                onPress={() => open(`https://news.ycombinator.com/item?id=${id}`)}
              >
                <Text style={{ color: colors.accent }}>Open discussion on Hacker News ↗</Text>
              </Pressable>
              {openError && (
                <Text accessibilityRole="alert" style={{ color: colors.error }}>
                  Could not open the link.
                </Text>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          !loading && failedPage === null ? (
            <Text style={{ color: colors.secondary }}>{story ? 'No comments yet.' : 'Story not found.'}</Text>
          ) : undefined
        }
        ListFooterComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} />
          ) : failedPage !== null ? (
            <Text accessibilityRole="button" onPress={retry} style={{ color: colors.accent }}>
              Could not load the discussion. Retry
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={[styles.comment, { borderColor: colors.border }]}>
            <Text style={{ color: colors.secondary, fontWeight: '700' }}>{item.by ?? 'Anonymous'}</Text>
            <Text selectable style={[styles.text, { color: colors.text }]}>
              {hnText(item.text ?? '')}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 14 },
  heading: { gap: 9, paddingBottom: 12 },
  text: { lineHeight: 22 },
  comment: { gap: 6, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
});
