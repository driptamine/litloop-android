import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { listChats, openDirectChat, resolveMediaUrl, searchChatUsers, searchMovies } from './api';
import { ChatAvatar } from './ChatAvatar';
import { ChatRow, getChatTitle } from './ChatRow';
import { MovieCard } from './MovieCard';
import { useBottomOverlayHeight } from './Navigation';
import { PageHeader } from './PageHeader';
import { useSession } from './Session';
import type { ChatUser } from './types';
import { usePagedList } from './usePagedList';

export function ScopedSearch({ kind }: { kind: 'movies' | 'chats' }) {
  const { colors } = useAppTheme();
  const { session } = useSession();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  const title = kind === 'movies' ? 'Search movies' : 'Search chats and users';
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <PageHeader title={title} />
      <TextInput
        autoFocus
        accessibilityLabel={title}
        placeholder={title}
        placeholderTextColor={colors.secondary}
        value={text}
        onChangeText={setText}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        style={{ margin: 12, padding: 12, borderRadius: 12, color: colors.text, backgroundColor: colors.surfaceMuted }}
      />
      {kind === 'chats' && !session ? <Text style={{ padding: 16, color: colors.secondary }}>Sign in to search chats.</Text>
        : kind === 'movies' ? <MovieResults key={query} query={query} /> : <ChatResults key={`${session?.account.id}:${query}`} query={query} />}
    </View>
  );
}

function MovieResults({ query }: { query: string }) {
  const { colors } = useAppTheme();
  const overlayHeight = useBottomOverlayHeight();
  const getPage = useCallback((page: number, signal: AbortSignal) => searchMovies(query, page, signal), [query]);
  const { items, loading, failedPage, retry, loadMore } = usePagedList(getPage);
  return <FlatList
    data={items}
    keyExtractor={item => String(item.id)}
    keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag"
    contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: overlayHeight + 12 }}
    renderItem={({ item }) => <MovieCard movie={item} />}
    onEndReached={loadMore}
    onEndReachedThreshold={0.5}
    ListEmptyComponent={!loading && failedPage === null ? <Text style={{ color: colors.secondary }}>No matching movies.</Text> : undefined}
    ListFooterComponent={loading ? <ActivityIndicator color={colors.accent} /> : failedPage !== null ? <Pressable onPress={retry} style={{ padding: 16 }}><Text style={{ color: colors.accent }}>Could not load movies. Retry</Text></Pressable> : undefined}
  />;
}

function ChatResults({ query }: { query: string }) {
  const { colors } = useAppTheme();
  const overlayHeight = useBottomOverlayHeight();
  const { session, chats, setChats } = useSession();
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [opening, setOpening] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    Promise.all([
      listChats(controller.signal),
      query ? searchChatUsers(query, controller.signal) : Promise.resolve([]),
    ]).then(([conversations, people]) => {
      if (controller.signal.aborted) return;
      setChats(conversations);
      setUsers(people.filter(user => user.id !== session?.account.id));
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load search results.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { active.current = false; controller.abort(); };
  }, [query, attempt, setChats, session?.account.id]);

  const term = query.toLowerCase();
  const conversations = (chats ?? []).filter(chat => [getChatTitle(chat), chat.name, chat.other_participant?.full_name, chat.last_message?.text].some(value => value?.toLowerCase().includes(term)));
  const rows = [
    ...conversations.map(chat => ({ id: `chat:${chat.id}`, chat, user: undefined })),
    ...users.map(user => ({ id: `user:${user.id}`, user, chat: undefined })),
  ];
  async function openUser(user: ChatUser) {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    try {
      const chat = await openDirectChat(user.id);
      if (!active.current) return;
      setChats(previous => [...(previous ?? []).filter(item => item.id !== chat.id), chat]);
      router.push({ pathname: '/chat/[chatId]', params: { chatId: String(chat.id) } });
    } catch {
      if (active.current) setError('Could not open conversation. Try again.');
    } finally {
      pending.current = false;
      if (active.current) setOpening(false);
    }
  }
  return <FlatList
    data={rows}
    keyExtractor={item => item.id}
    keyboardShouldPersistTaps="handled"
    keyboardDismissMode="on-drag"
    contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: overlayHeight + 12 }}
    ListHeaderComponent={error ? <Pressable onPress={() => { setLoading(true); setError(''); setAttempt(value => value + 1); }} style={{ padding: 12 }}><Text style={{ color: colors.accent }}>{error} Retry</Text></Pressable> : undefined}
    ListEmptyComponent={!loading && !error ? <Text style={{ color: colors.secondary, padding: 12 }}>No matching chats or users.</Text> : undefined}
    ListFooterComponent={loading ? <ActivityIndicator color={colors.accent} /> : undefined}
    renderItem={({ item }) => item.chat ? <ChatRow chat={item.chat} onPress={() => router.push({ pathname: '/chat/[chatId]', params: { chatId: String(item.chat.id) } })} />
      : <Pressable disabled={opening} accessibilityRole="button" onPress={() => void openUser(item.user)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, minHeight: 72 }}>
        <ChatAvatar label={item.user.username || 'User'} uri={resolveMediaUrl(item.user.avatar)} />
        <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: '600' }}>{item.user.full_name || item.user.username}</Text><Text style={{ color: colors.secondary }}>@{item.user.username}</Text></View>
      </Pressable>}
  />;
}
