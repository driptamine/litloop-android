import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { getHnItem, hnSource, hnText, type HnItem } from '../../hackerNews';
import { HnBookmark, HnComment, HnComments, HnRichText } from '../../HnDiscussion';
import { HnText } from '../../HnText';
import { PageHeader } from '../../PageHeader';

const emptyPath: number[] = [];

export default function HackerNewsStory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Story key={id} id={Number(id)} />;
}

function Story({ id }: { id: number }) {
  const { colors } = useAppTheme();
  const [item, setItem] = useState<HnItem | null>();
  const [failure, setFailure] = useState(false);
  const [attempt, retry] = useState(0);
  const valid = Number.isSafeInteger(id) && id > 0;
  useEffect(() => {
    if (!valid) return;
    const request = new AbortController();
    getHnItem(id, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setItem(result);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailure(true);
      });
    return () => request.abort();
  }, [id, valid, attempt]);

  const [openError, setOpenError] = useState(false);
  const source = hnSource(item?.url);
  function open(url: string) {
    setOpenError(false);
    void Linking.openURL(url).catch(() => setOpenError(true));
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Hacker News" />
      <ScrollView contentContainerStyle={styles.content}>
        {!valid || item === null ? (
          <HnText style={{ color: colors.secondary }}>Item not found.</HnText>
        ) : failure ? (
          <HnText
            accessibilityRole="button"
            onPress={() => {
              setFailure(false);
              retry((previous) => previous + 1);
            }}
            style={{ color: colors.accent }}
          >
            Could not load the discussion. Retry
          </HnText>
        ) : item === undefined ? (
          <ActivityIndicator color={colors.accent} />
        ) : item.type === 'comment' ? (
          <>
            <HnText headline style={[styles.title, { color: colors.text }]}>
              Comment
            </HnText>
            {item.parent && (
              <HnText
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.parent) } })}
                style={{ color: colors.accent }}
              >
                Parent item
              </HnText>
            )}
            <HnComment item={item} ancestors={emptyPath} />
          </>
        ) : item.title && !item.deleted && !item.dead ? (
          <>
            <HnText headline accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {hnText(item.title)}
            </HnText>
            <View style={styles.meta}>
              <HnText style={{ color: colors.secondary }}>
                {[item.by, item.score === undefined ? undefined : `${item.score} points`]
                  .filter(Boolean)
                  .join(' · ')}
              </HnText>
              <HnBookmark id={id} title={hnText(item.title)} />
            </View>
            {source && (
              <HnText
                accessibilityRole="link"
                onPress={() => open(source.href)}
                style={{ color: colors.accent }}
              >
                Open article · {source.hostname} ↗
              </HnText>
            )}
            <HnText
              accessibilityRole="link"
              onPress={() => open(`https://news.ycombinator.com/item?id=${id}`)}
              style={{ color: colors.accent }}
            >
              View on Hacker News ↗
            </HnText>
            {openError && (
              <HnText accessibilityRole="alert" style={{ color: colors.error }}>
                Could not open the link.
              </HnText>
            )}
            {item.text && <HnRichText html={item.text} />}
            <HnText
              accessibilityRole="header"
              style={[styles.discussion, { color: colors.text, borderColor: colors.border }]}
            >
              Comments{item.descendants === undefined ? '' : ` (${item.descendants})`}
            </HnText>
            {item.kids?.length ? (
              <HnComments ids={item.kids} />
            ) : (
              <HnText style={{ color: colors.secondary }}>No comments yet.</HnText>
            )}
          </>
        ) : (
          <HnText style={{ color: colors.secondary }}>Item unavailable.</HnText>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  title: { fontSize: 24, lineHeight: 29, fontWeight: '700' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: -6 },
  discussion: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 16,
    fontSize: 18,
    fontWeight: '700',
  },
});
