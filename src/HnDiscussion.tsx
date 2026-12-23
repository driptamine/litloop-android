import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { getHnItem, hnSource, hnText, type HnItem } from './hackerNews';
import { toggleHnBookmark, useHnBookmarks } from './hnBookmarks';
import { HnText } from './HnText';
import { usePagedList } from './usePagedList';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function openLink(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Could not open the link.'));
}

export function HnRichText({ html }: { html: string }) {
  const { colors } = useAppTheme();
  // Render plain text and http(s) links as React Native nodes, never as executable HTML.
  const segments: { text: string; href?: string }[] = [];
  const links = /<a\s+[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a\s*>/gi;
  let offset = 0;
  for (const match of html.matchAll(links)) {
    const index = match.index ?? 0;
    segments.push({ text: hnText(html.slice(offset, index), false) });
    const href = hnSource(hnText(match[1] ?? match[2]))?.href;
    segments.push({ text: hnText(match[3], false), href });
    offset = index + match[0].length;
  }
  segments.push({ text: hnText(html.slice(offset), false) });
  return (
    <HnText selectable style={[styles.body, { color: colors.text }]}>
      {segments.map(({ text, href }, i) =>
        href ? (
          <HnText
            key={i}
            accessibilityRole="link"
            onPress={() => openLink(href)}
            style={{ color: colors.accent, textDecorationLine: 'underline' }}
          >
            {text}
          </HnText>
        ) : (
          text
        ),
      )}
    </HnText>
  );
}

export function HnBookmark({ id, title }: { id: number; title: string }) {
  const { colors } = useAppTheme();
  const selected = useHnBookmarks().some((item) => item.id === id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Bookmark"
      accessibilityState={{ selected }}
      onPress={() => {
        try {
          toggleHnBookmark(id, title);
        } catch {
          Alert.alert('Could not save bookmark.');
        }
      }}
      style={styles.action}
    >
      <Ionicons
        name={selected ? 'bookmark' : 'bookmark-outline'}
        color={selected ? colors.accent : colors.secondary}
        size={17}
      />
    </Pressable>
  );
}

const noAncestors: number[] = [];

export function HnComments({
  ids,
  depth = 0,
  ancestors = noAncestors,
}: {
  ids: number[];
  depth?: number;
  ancestors?: number[];
}) {
  const { colors } = useAppTheme();
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      const end = page * 12;
      const candidates = ids.slice(end - 12, end).filter((id) => !ancestors.includes(id));
      const responses = await Promise.all(candidates.map((id) => getHnItem(id, signal)));
      return {
        items: responses.filter(
          (item): item is HnItem =>
            item?.type === 'comment' && (!(item.deleted || item.dead) || !!item.kids?.length),
        ),
        next: end < ids.length ? page + 1 : null,
      };
    },
    [ancestors, ids],
  );
  const { items, loading, failedPage, hasMore, retry, loadMore } = usePagedList(getPage);
  return (
    <View>
      {items.map((item) => (
        <HnComment key={item.id} item={item} depth={depth} ancestors={ancestors} />
      ))}
      {loading ? (
        <ActivityIndicator style={styles.loader} color={colors.accent} />
      ) : failedPage !== null ? (
        <HnText accessibilityRole="button" onPress={retry} style={{ color: colors.accent, padding: 10 }}>
          Could not load comments. Retry
        </HnText>
      ) : hasMore ? (
        <HnText accessibilityRole="button" onPress={loadMore} style={{ color: colors.accent, padding: 10 }}>
          {depth ? 'Load more replies' : 'Load more comments'}
        </HnText>
      ) : !items.length ? (
        <HnText style={{ color: colors.secondary, padding: 10 }}>No comments yet.</HnText>
      ) : null}
    </View>
  );
}

export function HnComment({
  item,
  depth = 0,
  ancestors,
}: {
  item: HnItem;
  depth?: number;
  ancestors: number[];
}) {
  const { colors } = useAppTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const removed = item.dead || item.deleted;
  const name = removed ? 'Anonymous' : item.by || 'Anonymous';
  const html = removed ? '[comment removed]' : (item.text ?? '');
  const replies = item.kids ?? [];
  const date = item.time ? new Date(item.time * 1000) : undefined;
  const [path] = useState(() => [...ancestors, item.id]);

  return (
    <View style={[styles.comment, { borderColor: colors.border }]}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Expand comment' : 'Collapse comment'}
          accessibilityState={{ expanded: !collapsed }}
          onPress={() => setCollapsed((value) => !value)}
          style={[styles.avatar, { backgroundColor: colors.surfaceMuted }]}
        >
          <HnText style={{ color: colors.secondary, fontWeight: '700' }}>
            {collapsed ? '+' : name[0]?.toUpperCase()}
          </HnText>
        </Pressable>
        {collapsed ? (
          <Pressable style={{ flex: 1 }} onPress={() => setCollapsed(false)}>
            <HnText numberOfLines={1} style={{ color: colors.secondary }}>
              {name} · {hnText(html)}
            </HnText>
          </Pressable>
        ) : (
          <View style={styles.content}>
            <View style={styles.stats}>
              <HnText style={{ color: colors.text, fontWeight: '700' }}>{name}</HnText>
              {date && Number.isFinite(date.getTime()) && (
                <HnText
                  accessibilityRole="link"
                  onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.id) } })}
                  style={{ color: colors.secondary, fontSize: 12 }}
                >
                  {dateFormat.format(date)}
                </HnText>
              )}
              <HnText
                accessibilityRole="link"
                onPress={() => openLink(`https://news.ycombinator.com/item?id=${item.id}`)}
                style={{ color: colors.accent, fontSize: 12 }}
              >
                Hacker News ↗
              </HnText>
            </View>
            <HnRichText html={html} />
            <View style={styles.stats}>
              {replies.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={open ? 'Hide replies' : 'Show replies'}
                  accessibilityState={{ expanded: open }}
                  onPress={() => setOpen((value) => !value)}
                  style={styles.action}
                >
                  <Ionicons
                    name={open ? 'remove-circle-outline' : 'add-circle-outline'}
                    color={colors.secondary}
                    size={18}
                  />
                  <HnText style={{ color: colors.secondary, fontSize: 12 }}>
                    {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                  </HnText>
                </Pressable>
              )}
              <HnBookmark id={item.id} title={`${name} — ${hnText(html).slice(0, 150)}`} />
            </View>
          </View>
        )}
      </View>
      {!collapsed && open && replies.length > 0 && (
        <View style={[styles.branch, { marginLeft: depth < 6 ? 15 : 0, borderColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Collapse thread"
            style={styles.rail}
            hitSlop={{ left: 8, right: 4 }}
            onPress={() => setCollapsed(true)}
          />
          <HnComments ids={replies} depth={depth + 1} ancestors={path} />
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  comment: { paddingVertical: 7 },
  row: { flexDirection: 'row', gap: 9, alignItems: 'flex-start' },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minWidth: 0, gap: 6 },
  body: { fontSize: 15, lineHeight: 23 },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  action: {
    minWidth: 34,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  branch: { borderLeftWidth: 1, paddingLeft: 8 },
  rail: { position: 'absolute', top: 0, bottom: 0, width: 8, left: -3 },
  loader: { margin: 12 },
});
