import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { comments, reply, resolveMediaUrl, type Comment, type Upload } from './api';
import { themedStyles, useAppTheme } from './AppTheme';
import { Attachments, PendingFiles } from './Attachments';
import { ChatAvatar } from './ChatAvatar';
import { MediaPreview, MediaViewer } from './MediaView';
import { readMedia, type MediaItem } from './media';
import { TrackRow } from './Music';
import { useSession } from './Session';

type TreeEntry = {
  row: Comment;
  depth: number;
  continuing: { level: number; id: number }[];
  hasNextSibling: boolean;
  parentId?: number;
};
type ThreadRow = TreeEntry & { count: number };
const indentWidth = 22;
const maxIndent = 6;
const avatarSize = 32;
const rowPadding = 6;
const lineX = (depth: number) => depth * indentWidth + avatarSize / 2;
type Vote = -1 | 0 | 1;

function flatten(rows: Comment[], hiddenReplies: Set<number>, collapsed: Set<number>) {
  const ids = new Map(rows.map((row) => [row.uid, row.id]));
  const known = new Set(rows.map((row) => row.id));
  const children = new Map<number, Comment[]>();
  for (const row of rows) {
    const key = row.parent_id ?? (row.parent ? ids.get(row.parent) : undefined);
    const parent = key && key !== row.id && known.has(key) ? key : 0;
    const siblings = children.get(parent) ?? [];
    siblings.push(row);
    children.set(parent, siblings);
  }
  const result: ThreadRow[] = [];
  const stack: TreeEntry[] = (children.get(0) ?? [])
    .map((row) => ({ row, depth: 0, continuing: [], hasNextSibling: false }))
    .reverse();
  const visited = new Set<number>();
  while (stack.length) {
    const item = stack.pop()!;
    if (visited.has(item.row.id)) continue;
    visited.add(item.row.id);
    const replies = children.get(item.row.id) ?? [];
    result.push({ ...item, count: replies.length });
    if (!hiddenReplies.has(item.row.id) && !collapsed.has(item.row.id)) {
      const continuing =
        item.depth > 0 && item.hasNextSibling
          ? [...item.continuing, { level: item.depth - 1, id: item.parentId! }]
          : item.continuing;
      for (let i = replies.length - 1; i >= 0; i--) {
        stack.push({
          row: replies[i],
          depth: item.depth + 1,
          parentId: item.row.id,
          continuing,
          hasNextSibling: i < replies.length - 1,
        });
      }
    }
  }
  return result;
}

function flip(ids: Set<number>, id: number) {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function CommentThread({ id, post }: { id: number; post?: ReactElement }) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const { session } = useSession();
  const [rows, setRows] = useState<Comment[]>();
  const [hiddenReplies, setHiddenReplies] = useState(new Set<number>());
  const [collapsed, setCollapsed] = useState(new Set<number>());
  const [votes, setVotes] = useState<Record<number, Vote>>({});
  const [parent, setParent] = useState<number>();
  const [draft, setDraft] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [files, setFiles] = useState<Upload[]>([]);
  const [replyFiles, setReplyFiles] = useState<Upload[]>([]);
  const [picker, setPicker] = useState<'root' | 'reply'>();
  const [media, setMedia] = useState<MediaItem>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [sendError, setSendError] = useState<number | 'root'>();
  const [attempt, retry] = useState(0);
  const sending = useRef(false);
  const data = useMemo(() => flatten(rows ?? [], hiddenReplies, collapsed), [rows, hiddenReplies, collapsed]);

  useEffect(() => {
    const controller = new AbortController();
    comments(id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRows(result.comments);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [id, attempt]);

  function requireSession() {
    if (session) return true;
    router.navigate('/profile');
    return false;
  }

  async function send(parentId?: number) {
    if (!requireSession() || sending.current || !rows) return;
    const text = (parentId === undefined ? draft : replyDraft).trim();
    const attachments = parentId === undefined ? files : replyFiles;
    if (!text && !attachments.length) return;
    sending.current = true;
    setBusy(true);
    setSendError(undefined);
    try {
      const row = await reply(id, text, parentId, attachments);
      setRows((previous) => [...(previous ?? []), row]);
      if (parentId !== undefined) {
        setHiddenReplies((previous) => {
          const next = new Set(previous);
          next.delete(parentId);
          return next;
        });
        setReplyDraft('');
        setReplyFiles([]);
        setParent(undefined);
      } else {
        setDraft('');
        setFiles([]);
      }
    } catch {
      setSendError(parentId ?? 'root');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function composer(isReply: boolean, parentId?: number) {
    const value = isReply ? replyDraft : draft;
    const selectedFiles = isReply ? replyFiles : files;
    const disabled = (!value.trim() && !selectedFiles.length) || busy || !rows;
    return (
      <View style={styles.composer}>
        <TextInput
          accessibilityLabel={isReply ? 'Write a reply' : 'Write a comment'}
          autoFocus={isReply}
          editable={!busy}
          multiline
          maxLength={10000}
          value={value}
          onChangeText={isReply ? setReplyDraft : setDraft}
          placeholder={isReply ? 'Write a reply…' : 'Write a comment…'}
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        <PendingFiles files={selectedFiles} setFiles={isReply ? setReplyFiles : setFiles} disabled={busy} />
        <View style={styles.composerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Attach media"
            disabled={busy}
            onPress={() => {
              if (!requireSession()) return;
              Keyboard.dismiss();
              setPicker(isReply ? 'reply' : 'root');
            }}
            style={[styles.action, styles.attach]}
          >
            <Ionicons name="attach-outline" size={22} color={colors.accent} />
          </Pressable>
          {isReply && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setParent(undefined);
                setReplyDraft('');
                setReplyFiles([]);
              }}
              style={styles.action}
            >
              <Text style={styles.metadata}>Cancel</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            onPress={() => void send(parentId)}
            style={[styles.send, disabled && { opacity: 0.55 }]}
          >
            <Text style={styles.sendText}>{isReply ? 'Reply' : 'Post'}</Text>
          </Pressable>
        </View>
        {sendError === (parentId ?? 'root') && (
          <Text accessibilityRole="alert" style={styles.error}>
            Could not send. Try again.
          </Text>
        )}
      </View>
    );
  }

  return (
    <>
      <FlatList
        style={{ flex: 1 }}
        data={data}
        keyExtractor={({ row }) => String(row.id)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            {post}
            <Text accessibilityRole="header" style={styles.title}>
              Comments{rows ? ` · ${rows.length}` : ''}
            </Text>
            {composer(false)}
          </View>
        }
        ListEmptyComponent={
          loadError ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoadError(false);
                retry((value) => value + 1);
              }}
              style={styles.empty}
            >
              <Text style={styles.error}>Could not load comments. Tap to retry.</Text>
            </Pressable>
          ) : rows ? (
            <Text style={styles.empty}>No comments yet.</Text>
          ) : (
            <ActivityIndicator color={colors.accent} style={styles.empty} />
          )
        }
        renderItem={({ item: { row, depth, count, continuing, hasNextSibling, parentId } }) => {
          const name = row.username || 'Anonymous';
          const isCollapsed = collapsed.has(row.id);
          const repliesVisible = !hiddenReplies.has(row.id);
          const vote = votes[row.id] ?? 0;
          const level = Math.min(depth, maxIndent);
          const indent = level * indentWidth;
          const parentRail = level - 1;
          return (
            <View style={[styles.comment, { paddingLeft: indent }]}>
              <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                {continuing
                  .filter((rail) => rail.level < parentRail)
                  .map((rail) => (
                    <Pressable
                      key={rail.level}
                      accessibilityRole="button"
                      accessibilityLabel="Collapse ancestor thread"
                      hitSlop={{ left: 8, right: 8 }}
                      style={[styles.stem, { left: lineX(rail.level) }]}
                      onPress={() => setCollapsed((ids) => flip(ids, rail.id))}
                    />
                  ))}
                {parentRail >= 0 && (
                  <>
                    {hasNextSibling && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Collapse parent thread"
                        hitSlop={{ left: 8, right: 8 }}
                        style={[styles.stem, { left: lineX(parentRail) }]}
                        onPress={() => {
                          if (parentId) setCollapsed((ids) => flip(ids, parentId));
                        }}
                      />
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isCollapsed ? 'Expand reply' : 'Collapse reply'}
                      style={[styles.branch, { left: lineX(parentRail) }]}
                      onPress={() => setCollapsed((ids) => flip(ids, row.id))}
                    />
                  </>
                )}
                {count > 0 && !isCollapsed && repliesVisible && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Collapse thread"
                    hitSlop={{ left: 9, right: 9 }}
                    style={[styles.stem, { left: lineX(level), top: rowPadding + avatarSize }]}
                    onPress={() => setCollapsed((ids) => flip(ids, row.id))}
                  />
                )}
              </View>
              <View pointerEvents="box-none" style={styles.rail}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isCollapsed ? 'Expand comment' : 'Collapse comment'}
                  accessibilityState={{ expanded: !isCollapsed }}
                  onPress={() => setCollapsed((ids) => flip(ids, row.id))}
                >
                  {isCollapsed ? (
                    <View style={styles.toggle}>
                      <Ionicons name="add" size={18} color={colors.secondary} />
                    </View>
                  ) : (
                    <ChatAvatar label={name} uri={resolveMediaUrl(row.avatar)} round size={32} />
                  )}
                </Pressable>
              </View>
              {isCollapsed ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setCollapsed((ids) => flip(ids, row.id))}
                  style={styles.body}
                >
                  <Text numberOfLines={1} style={styles.metadata}>
                    {name} · {row.text}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.body}>
                  <Pressable
                    disabled={!row.username}
                    onPress={() =>
                      router.push({ pathname: '/[username]', params: { username: row.username } })
                    }
                  >
                    <Text style={styles.author}>{name}</Text>
                  </Pressable>
                  <Text selectable style={styles.text}>
                    {row.text}
                  </Text>
                  {(['photo', 'video', 'track'] as const).flatMap((category) =>
                    (row[`${category}s`] ?? []).map((entry, index) => {
                      const item = readMedia(entry, `comment-${row.id}-${category}-${index}`, category);
                      if (!item?.sources.length) return null;
                      return category === 'track' ? (
                        <TrackRow key={item.id} item={item} />
                      ) : (
                        <MediaPreview key={item.id} item={item} onOpen={() => setMedia(item)} />
                      );
                    }),
                  )}
                  <View style={styles.stats}>
                    {count > 0 && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={repliesVisible ? 'Hide replies' : 'Show replies'}
                        accessibilityState={{ expanded: repliesVisible }}
                        onPress={() => setHiddenReplies((ids) => flip(ids, row.id))}
                        style={styles.action}
                      >
                        <Ionicons
                          name={repliesVisible ? 'remove-circle-outline' : 'add-circle-outline'}
                          size={18}
                          color={colors.secondary}
                        />
                        {!repliesVisible && <Text style={styles.metadata}>{count}</Text>}
                      </Pressable>
                    )}
                    {([1, -1] as const).map((direction) => (
                      <View key={direction} style={styles.stats}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={direction === 1 ? 'Upvote' : 'Downvote'}
                          accessibilityState={{ selected: vote === direction }}
                          style={styles.action}
                          onPress={() => {
                            if (requireSession())
                              setVotes((current) => ({
                                ...current,
                                [row.id]: vote === direction ? 0 : direction,
                              }));
                          }}
                        >
                          <Ionicons
                            name={direction === 1 ? 'arrow-up' : 'arrow-down'}
                            size={19}
                            color={vote === direction ? colors.accent : colors.secondary}
                          />
                        </Pressable>
                        {direction === 1 && (
                          <Text style={[styles.metadata, vote !== 0 && { color: colors.accent }]}>
                            {(row.score ?? 0) + vote}
                          </Text>
                        )}
                      </View>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      disabled={busy}
                      style={styles.action}
                      onPress={() => {
                        if (!requireSession()) return;
                        if (parent !== row.id) {
                          setReplyDraft('');
                          setReplyFiles([]);
                        }
                        setParent(row.id);
                      }}
                    >
                      <Ionicons name="chatbubble-outline" size={15} color={colors.secondary} />
                      <Text style={styles.metadata}>Reply</Text>
                    </Pressable>
                  </View>
                  {parent === row.id && composer(true, row.id)}
                </View>
              )}
            </View>
          );
        }}
      />
      {picker && (
        <Attachments
          post
          files={picker === 'root' ? files : replyFiles}
          setFiles={picker === 'root' ? setFiles : setReplyFiles}
          close={() => setPicker(undefined)}
        />
      )}
      {media && <MediaViewer item={media} onClose={() => setMedia(undefined)} />}
    </>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    list: { padding: 12, paddingBottom: 24 },
    header: { gap: 14, marginBottom: 12 },
    title: { color: colors.text, fontSize: 18, fontWeight: '800' },
    composer: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 8,
    },
    input: { minHeight: 42, maxHeight: 115, paddingHorizontal: 8, paddingVertical: 6, color: colors.text },
    composerActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
    attach: { marginRight: 'auto', minWidth: 42 },
    send: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: colors.action },
    sendText: { color: colors.onAction, fontWeight: '700' },
    empty: { padding: 12, color: colors.secondary },
    comment: { flexDirection: 'row', gap: 9, paddingVertical: rowPadding, position: 'relative' },
    rail: { width: 32, alignItems: 'center', gap: 3 },
    stem: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      width: 1,
      backgroundColor: colors.border,
    },
    branch: {
      position: 'absolute',
      top: 0,
      width: indentWidth,
      height: rowPadding + avatarSize / 2,
      borderLeftWidth: 1,
      borderBottomWidth: 1,
      borderBottomLeftRadius: 8,
      borderColor: colors.border,
    },
    toggle: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
    body: { flex: 1, minWidth: 0, paddingTop: 3, gap: 5 },
    author: { color: colors.text, fontWeight: '700' },
    text: { color: colors.body, lineHeight: 21 },
    metadata: { color: colors.secondary, fontSize: 12, fontWeight: '600' },
    stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 2 },
    action: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 38,
      minWidth: 30,
      paddingHorizontal: 5,
      gap: 4,
    },
    error: { color: colors.error, fontSize: 13, padding: 6 },
  }),
);
