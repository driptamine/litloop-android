import { router } from 'expo-router';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { comments, reply, type Comment } from './api';
import { useAppTheme } from './AppTheme';
import { useSession } from './Session';

function flatten(rows: Comment[], folded: Set<number>) {
  const ids = new Map(rows.map((row) => [row.uid, row.id]));
  const children = new Map<number, Comment[]>();
  for (const row of rows) {
    const parent = row.parent_id ?? (row.parent ? ids.get(row.parent) : undefined) ?? 0;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(row);
  }
  const result: { row: Comment; depth: number; count: number }[] = [];
  const stack = (children.get(0) ?? []).map((row) => ({ row, depth: 0 })).reverse();
  while (stack.length) {
    const item = stack.pop()!;
    const replies = children.get(item.row.id) ?? [];
    result.push({ ...item, count: replies.length });
    if (!folded.has(item.row.id)) {
      for (let i = replies.length - 1; i >= 0; i--) stack.push({ row: replies[i], depth: item.depth + 1 });
    }
  }
  return result;
}

export function CommentThread({ id, post }: { id: number; post?: ReactElement }) {
  const { colors } = useAppTheme();
  const { session } = useSession();
  const [rows, setRows] = useState<Comment[]>();
  const [folded, setFolded] = useState(new Set<number>());
  const [parent, target] = useState<Comment>();
  const [draft, edit] = useState('');
  const [busy, sending] = useState(false);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const data = useMemo(() => flatten(rows ?? [], folded), [rows, folded]);
  useEffect(() => {
    const controller = new AbortController();
    comments(id, controller.signal)
      .then((result) => setRows(result.comments))
      .catch(() => {
        if (!controller.signal.aborted) fail('Could not load comments. Tap to retry.');
      });
    return () => controller.abort();
  }, [id, attempt]);
  async function send() {
    if (!session) return router.navigate('/profile');
    if (!draft.trim() || busy || !rows) return;
    sending(true);
    fail('');
    try {
      const row = await reply(id, draft.trim(), parent?.id);
      setRows((prev) => [...(prev ?? []), row]);
      if (parent)
        setFolded((prev) => {
          const next = new Set(prev);
          next.delete(parent.id);
          return next;
        });
      edit('');
      target(undefined);
    } catch {
      fail('Could not send. Try again.');
    } finally {
      sending(false);
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ListHeaderComponent={
          post && (
            <View style={{ padding: 12, gap: 18 }}>
              {post}
              <Text
                accessibilityRole="header"
                style={{ color: colors.text, fontWeight: '700', fontSize: 18 }}
              >
                Comments{rows ? ' · ' + rows.length : ''}
              </Text>
            </View>
          )
        }
        data={data}
        keyExtractor={(item) => String(item.row.id)}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={{ color: colors.secondary, padding: 16 }}>
            {rows ? 'Be the first to comment' : error ? '' : 'Loading…'}
          </Text>
        }
        renderItem={({ item: { row, depth, count } }) => {
          const hidden = folded.has(row.id);
          return (
            <View
              style={{
                marginLeft: 12 + Math.min(depth, 9) * 14,
                padding: 10,
                borderLeftWidth: 2,
                borderColor: depth ? colors.accentSoft : colors.border,
              }}
            >
              <Pressable
                disabled={!count}
                onPress={() => {
                  const next = new Set(folded);
                  if (hidden) next.delete(row.id);
                  else next.add(row.id);
                  setFolded(next);
                }}
              >
                <Text style={{ color: colors.accent, fontWeight: '700', paddingVertical: 5 }}>
                  {row.username}
                  {count ? (hidden ? '  [+] ' + count : '  [−]') : ''}
                </Text>
              </Pressable>
              {!hidden && (
                <>
                  <Text selectable style={{ color: colors.text, lineHeight: 21 }}>
                    {row.text}
                  </Text>
                  <Pressable
                    disabled={busy}
                    onPress={() => {
                      if (!session) return router.navigate('/profile');
                      target(row);
                      input.current?.focus();
                    }}
                  >
                    <Text style={{ paddingVertical: 8, color: colors.secondary }}>Reply</Text>
                  </Pressable>
                </>
              )}
            </View>
          );
        }}
      />
      {error && (
        <Text
          onPress={() => {
            if (!rows) {
              fail('');
              retry((x) => x + 1);
            }
          }}
          style={{ padding: 12, color: colors.error }}
        >
          {error}
        </Text>
      )}
      {parent && (
        <Text onPress={() => target(undefined)} style={{ padding: 10, color: colors.accent }}>
          Reply to {parent.username} ×
        </Text>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 10, gap: 10 }}>
        <TextInput
          ref={input}
          multiline
          maxLength={10000}
          editable={!busy}
          value={draft}
          onChangeText={edit}
          placeholder="Add a comment…"
          placeholderTextColor={colors.secondary}
          style={{
            flex: 1,
            maxHeight: 120,
            padding: 12,
            borderRadius: 20,
            backgroundColor: colors.surfaceMuted,
            color: colors.text,
          }}
        />
        <Text onPress={send} style={{ padding: 8, color: colors.accent, fontWeight: '700' }}>
          {busy ? '…' : 'Send'}
        </Text>
      </View>
    </View>
  );
}
