import { useScreenTopInset } from './ScreenTopInset';
import { FeedHeader, feedHeaderHeight } from './FeedHeader';
import { themedStyles, useAppTheme } from './AppTheme';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProfile, getProfilePosts, getProfileTracks, openDirectChat, resolveMediaUrl } from './api';
import { ChatAvatar } from './ChatAvatar';
import { InlinePostMedia } from './InlinePostMedia';
import { MediaImage, MediaViewer } from './MediaView';
import { readMedia, type MediaItem } from './media';
import { PostCard } from './PostCard';
import { useSession } from './Session';
import type { Post, UserProfile } from './types';
import { usePagedList } from './usePagedList';
import { useBottomOverlayHeight } from './Navigation';

export function Profile({ username, ownTab = false }: { username: string; ownTab?: boolean }) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const overlayHeight = useBottomOverlayHeight();
  const { session, setChats } = useSession();
  const [profile, setProfile] = useState<UserProfile | null>();
  const [posts, setPosts] = useState<Post[]>();
  const [error, setError] = useState('');
  const [postError, setPostError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [section, setSection] = useState<'Posts' | 'Tracks'>('Posts');
  const [media, setMedia] = useState<MediaItem>();
  const [activeMediaId, setActiveMediaId] = useState<string>();
  const [openingChat, setOpeningChat] = useState(false);
  const [chatError, setChatError] = useState(false);
  const chatPending = useRef(false);

  useFocusEffect(useCallback(() => () => setActiveMediaId(undefined), []));

  useEffect(() => {
    if (!username) return;
    const controller = new AbortController();
    getProfile(username, controller.signal)
      .then(data => { if (!controller.signal.aborted) setProfile(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load profile.'); });
    getProfilePosts(username, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPosts(data); })
      .catch(() => { if (!controller.signal.aborted) setPostError(true); });
    return () => controller.abort();
  }, [username, session, attempt]);

  function retry() {
    setError('');
    setPostError(false);
    setAttempt(value => value + 1);
  }

  async function messageUser() {
    if (!profile || chatPending.current) return;
    if (!session) {
      router.navigate('/profile');
      return;
    }
    chatPending.current = true;
    setOpeningChat(true);
    setChatError(false);
    try {
      const chat = await openDirectChat(profile.id);
      setChats(previous => [...(previous ?? []).filter(item => item.id !== chat.id), chat]);
      router.push({ pathname: '/chat/[chatId]', params: { chatId: String(chat.id) } });
    } catch {
      setChatError(true);
    } finally {
      chatPending.current = false;
      setOpeningChat(false);
    }
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/feed');
  }

  const fullName = (profile?.full_name ?? (ownTab ? session?.account.full_name : undefined)) || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ');
  const cover = resolveMediaUrl(profile?.cover_image);
  const isOwn = session?.account?.id === profile?.id || session?.account?.username === profile?.username;
  const header = profile ? (
    <View style={styles.profile}>
      {cover ? <MediaImage sources={[cover]} style={styles.cover} /> : <View style={styles.cover} />}
      <View style={styles.info}>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <ChatAvatar label={profile.username} uri={resolveMediaUrl(profile.avatar)} size={78} round />
          </View>
          {!isOwn ? (
            <Pressable accessibilityRole="button" onPress={messageUser} disabled={openingChat} style={styles.message}>
              <Ionicons name="chatbubble-outline" size={17} color={colors.accent} />
              <Text style={styles.action}>{openingChat ? 'Opening…' : 'Message'}</Text>
            </Pressable>
          ) : null}
        </View>
        <Text accessibilityRole="header" style={styles.name}>{fullName || profile.username}</Text>
        <Text style={styles.handle}>@{profile.username}</Text>
        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
        {chatError ? <Text accessibilityRole="alert" style={styles.error}>Could not open chat. Try again.</Text> : null}
      </View>
      <View accessibilityRole="tablist" style={styles.sections}>
        {(['Posts', 'Tracks'] as const).map(label => (
          <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: section === label }}
            onPress={() => {
              if (label === section) return;
              setActiveMediaId(undefined);
              setSection(label);
            }} style={[styles.section, section === label && styles.active]}>
            <Text style={section === label ? styles.action : styles.handle}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  ) : null;

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      {ownTab ? <FeedHeader title={username} /> : <View style={[styles.toolbar, { paddingTop: topInset }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={styles.back}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </Pressable>
        <Text style={styles.toolbarTitle} numberOfLines={1}>{username}</Text>
      </View>}
      {!profile || !header ? (
        error ? <Retry message={error} onPress={retry} />
          : profile === null || !username ? <Text style={styles.status}>Profile not found.</Text>
            : <ActivityIndicator style={styles.status} color={colors.accent} />
      ) : section === 'Tracks' ? (
        <Tracks username={profile.username} header={header} topPadding={ownTab ? feedHeaderHeight + topInset : 0} activeMediaId={activeMediaId} onPlayMedia={setActiveMediaId} />
      ) : (
        <FlatList
          data={posts}
          extraData={activeMediaId}
          contentContainerStyle={[styles.content, { paddingTop: ownTab ? feedHeaderHeight + topInset : 0, paddingBottom: overlayHeight + 14 }]}
          keyExtractor={post => String(post.id)}
          ListHeaderComponent={header}
          ListEmptyComponent={postError ? <Retry message="Could not load posts." onPress={retry} />
            : posts ? <Text style={styles.status}>No posts yet.</Text> : <ActivityIndicator style={styles.status} color={colors.accent} />}
          renderItem={({ item }) => (
            <PostCard post={item} onMedia={setMedia} activeMediaId={activeMediaId} onPlayMedia={setActiveMediaId}
              onReaction={(id, reaction) => {
                setPosts(previous => previous?.map(post => post.id === id ? { ...post, ...reaction } : post));
              }} />
          )}
        />
      )}
      {media ? <MediaViewer key={media.id} item={media} onClose={() => setMedia(undefined)} /> : null}
    </SafeAreaView>
  );
}

function Tracks({ username, header, topPadding, activeMediaId, onPlayMedia }: {
  username: string;
  header: ReactElement;
  topPadding: number;
  activeMediaId?: string;
  onPlayMedia: (id: string) => void;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const overlayHeight = useBottomOverlayHeight();
  const getPage = useCallback(async (page: number, signal: AbortSignal) => {
    const result = await getProfileTracks(username, page, signal);
    const items = result.tracks.flatMap(track => {
      const item = readMedia(track, String(track.id), 'track');
      return item ? [item] : [];
    });
    return { items, next: result.current_page < result.num_pages ? result.current_page + 1 : null };
  }, [username]);
  const { items, loading, failedPage, loadMore, retry } = usePagedList(getPage);

  return (
    <FlatList
      data={items}
      extraData={activeMediaId}
      contentContainerStyle={[styles.content, { paddingTop: topPadding, paddingBottom: overlayHeight + 14 }]}
      keyExtractor={item => item.id}
      ListHeaderComponent={header}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={!loading && failedPage === null ? <Text style={styles.status}>No tracks yet.</Text> : undefined}
      ListFooterComponent={loading ? <ActivityIndicator style={styles.status} color={colors.accent} />
        : failedPage !== null ? <Retry message="Could not load tracks." onPress={retry} /> : undefined}
      renderItem={({ item }) => <InlinePostMedia item={item} active={item.id === activeMediaId} onPlay={() => onPlayMedia(item.id)} />}
    />
  );
}

function Retry({ message, onPress }: { message: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.status}>
      <Text style={styles.error}>{message} Try again</Text>
    </Pressable>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  toolbar: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'transparent', gap: 8, paddingHorizontal: 8 },
  back: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  toolbarTitle: { flex: 1, color: colors.text, fontWeight: '700', fontSize: 17 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: 10, padding: 14 },
  profile: { backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cover: { height: 148, backgroundColor: colors.cover },
  info: { paddingHorizontal: 15, paddingBottom: 12, gap: 3 },
  identity: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 8 },
  avatar: { marginTop: -34, borderRadius: 44, padding: 4, backgroundColor: colors.surface },
  name: { color: colors.text, fontSize: 26, fontWeight: '700' },
  handle: { color: colors.secondary, fontSize: 15 },
  bio: { color: colors.body, fontSize: 15, lineHeight: 21, marginTop: 7 },
  message: { minHeight: 42, borderRadius: 21, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: colors.accentSoft },
  action: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  sections: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  section: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  active: { borderBottomColor: colors.accent },
  status: { padding: 18, color: colors.secondary, textAlign: 'center', alignItems: 'center' },
  error: { color: colors.error, fontSize: 14 },
}));
