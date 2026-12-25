import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { getHnItem, hnSource, hnText, type HnItem } from './hackerNews';
import { toggleHnBookmark, useHnBookmarks } from './hnBookmarks';
import { HnText } from './HnText';
import type { Comment } from './api';
import { flattenComments } from './commentTree';
import { ThreadLines, indentWidth, maxIndent, rowPadding } from './ThreadLines';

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
      onPress={(event) => {
        event.stopPropagation();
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

export function HnComments({ ids }: { ids: number[] }) {
  return <HnThread ids={ids} />;
}

export function HnComment({ item }: { item: HnItem; depth?: number; ancestors: number[] }) {
  return <HnThread initial={item} />;
}

const noRoots: number[] = [];

function HnThread({ ids = noRoots, initial }: { ids?: number[]; initial?: HnItem }) {
  const { colors } = useAppTheme();
  const [items, setItems] = useState<HnItem[]>(initial ? [initial] : []);
  const [collapsed, setCollapsed] = useState(new Set<number>());
  const [hidden, setHidden] = useState(new Set<number>(initial ? [initial.id] : []));
  const [cursors, setCursors] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(new Set<number>());
  const [failures, setFailures] = useState(new Set<number>());
  const pending = useRef(new Set<number>());
  const cursorRef = useRef<Record<number, number>>({});
  const requests = useRef(new Set<AbortController>());

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  function flip(set: Set<number>, id: number) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }

  async function load(parent = 0, children = ids) {
    if (pending.current.has(parent)) return;
    pending.current.add(parent);
    setLoading((current) => new Set(current).add(parent));
    setFailures((current) => {
      const next = new Set(current);
      next.delete(parent);
      return next;
    });
    const request = new AbortController();
    requests.current.add(request);
    try {
      const start = cursorRef.current[parent] ?? 0;
      const batch = children.slice(start, start + 12);
      const result = await Promise.all(batch.map((id) => getHnItem(id, request.signal)));
      if (request.signal.aborted) return;
      setHidden((current) => {
        const next = new Set(current);
        for (const item of result) if (item && !byId.has(item.id)) next.add(item.id);
        return next;
      });
      setItems((current) => {
        const known = new Map(current.map((item) => [item.id, item]));
        for (const item of result) {
          if (item?.type === 'comment' && item.id !== parent) known.set(item.id, item);
        }
        return [...known.values()];
      });
      cursorRef.current[parent] = start + batch.length;
      setCursors({ ...cursorRef.current });
    } catch {
      if (!request.signal.aborted) setFailures((current) => new Set(current).add(parent));
    } finally {
      requests.current.delete(request);
      if (!request.signal.aborted) {
        pending.current.delete(parent);
        setLoading((current) => {
          const next = new Set(current);
          next.delete(parent);
          return next;
        });
      }
    }
  }

  useEffect(() => {
    if (!initial) void load();
    const active = requests.current;
    const pendingLoads = pending.current;
    return () => {
      for (const request of active) request.abort();
      active.clear();
      pendingLoads.clear();
    };
    // A discussion is mounted with a fixed set of root IDs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(
    () =>
      flattenComments(
        items.map((item): Comment => ({
          id: item.id,
          uid: String(item.id),
          parent_id: item.parent,
          username: item.by || 'Anonymous',
          text: item.text ?? '',
        })),
        hidden,
        collapsed,
      ),
    [items, hidden, collapsed],
  );

  function more(parent: number, children: number[]) {
    if (loading.has(parent)) return <ActivityIndicator color={colors.accent} style={styles.loader} />;
    const failed = failures.has(parent);
    if (failed || (cursors[parent] ?? 0) < children.length)
      return (
        <Pressable
          accessibilityRole="button"
          onPress={() => void load(parent, children)}
          style={styles.action}
        >
          <HnText style={{ color: colors.accent }}>
            {failed ? 'Could not load replies. Retry' : parent ? 'Load more replies' : 'Load more comments'}
          </HnText>
        </Pressable>
      );
    return null;
  }

  return (
    <View>
      {rows.map(({ row, depth, continuing, hasNextSibling, parentId }) => {
        const item = byId.get(row.id)!;
        const removed = item.dead || item.deleted;
        const name = removed ? 'Anonymous' : item.by || 'Anonymous';
        const html = removed ? '[comment removed]' : (item.text ?? '');
        const children = (item.kids ?? []).filter((id) => id !== item.id);
        const isCollapsed = collapsed.has(item.id);
        const repliesVisible = !hidden.has(item.id);
        const level = Math.min(depth, maxIndent);
        const date = item.time ? new Date(item.time * 1000) : undefined;
        return (
          <View key={item.id} style={[styles.comment, { paddingLeft: level * indentWidth }]}>
            <ThreadLines
              continuing={continuing}
              level={level}
              parentId={parentId}
              id={item.id}
              hasNextSibling={hasNextSibling}
              collapsed={isCollapsed}
              showChildren={children.length > 0 && !isCollapsed && repliesVisible}
              toggle={(id) => setCollapsed((current) => flip(current, id))}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isCollapsed ? 'Expand comment' : 'Collapse comment'}
              accessibilityState={{ expanded: !isCollapsed }}
              onPress={() => setCollapsed((current) => flip(current, item.id))}
              style={[styles.avatar, { backgroundColor: colors.surfaceMuted }]}
            >
              <HnText style={{ color: colors.secondary, fontWeight: '700' }}>
                {isCollapsed ? '+' : name[0]?.toUpperCase()}
              </HnText>
            </Pressable>
            {isCollapsed ? (
              <Pressable
                style={styles.content}
                onPress={() => setCollapsed((current) => flip(current, item.id))}
              >
                <HnText numberOfLines={1} style={{ color: colors.secondary }}>
                  {name} · {hnText(html)}
                </HnText>
              </Pressable>
            ) : (
              <View style={styles.content}>
                <View style={styles.stats}>
                  <HnText style={{ color: colors.text, fontWeight: '700' }}>{name}</HnText>
                  {date && Number.isFinite(date.getTime()) && (
                    <HnText style={{ color: colors.secondary, fontSize: 12 }}>
                      {dateFormat.format(date)}
                    </HnText>
                  )}
                  <HnText
                    accessibilityRole="link"
                    style={{ color: colors.accent, fontSize: 12 }}
                    onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.id) } })}
                  >
                    Permalink
                  </HnText>
                  <HnText
                    accessibilityRole="link"
                    style={{ color: colors.accent, fontSize: 12 }}
                    onPress={() => openLink(`https://news.ycombinator.com/item?id=${item.id}`)}
                  >
                    Hacker News ↗
                  </HnText>
                </View>
                <HnRichText html={html} />
                <View style={styles.stats}>
                  {children.length > 0 && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={repliesVisible ? 'Hide replies' : 'Show replies'}
                      accessibilityState={{ expanded: repliesVisible }}
                      onPress={() => {
                        setHidden((current) => flip(current, item.id));
                        if (!cursors[item.id] && !loading.has(item.id)) void load(item.id, children);
                      }}
                      style={styles.action}
                    >
                      <Ionicons
                        name={repliesVisible ? 'remove-circle-outline' : 'add-circle-outline'}
                        size={18}
                        color={colors.secondary}
                      />
                      <HnText style={{ color: colors.secondary, fontSize: 12 }}>
                        {children.length} replies
                      </HnText>
                    </Pressable>
                  )}
                  <HnBookmark id={item.id} title={name + ' — ' + hnText(html).slice(0, 150)} />
                </View>
                {children.length > 0 && repliesVisible && more(item.id, children)}
              </View>
            )}
          </View>
        );
      })}
      {!initial && more(0, ids)}
      {!initial && !rows.length && !loading.has(0) && !failures.has(0) && (cursors[0] ?? 0) >= ids.length && (
        <HnText style={{ color: colors.secondary, padding: 12 }}>No comments yet.</HnText>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: 9, paddingVertical: rowPadding, position: 'relative' },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minWidth: 0, gap: 5, paddingTop: 3 },
  body: { fontSize: 15, lineHeight: 23 },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  action: {
    minWidth: 44,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  loader: { margin: 12 },
});
