import { TrackRow } from './Music';
import { themedStyles, useAppTheme } from './AppTheme';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveMediaUrl } from './api';
import { ChatAvatar } from './ChatAvatar';
import { InlinePostMedia } from './InlinePostMedia';
import { MediaPreview } from './MediaView';
import { readMedia, type MediaItem } from './media';
import { PostActions, type PostReaction } from './PostActions';
import type { Post } from './types';

const postDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function PostCard({
  post,
  onMedia,
  onReaction,
  onPlayMedia,
  activeMediaId,
  detail = false,
}: {
  post: Post;
  onMedia: (item: MediaItem) => void;
  onReaction: (id: number, reaction: PostReaction) => void;
  onPlayMedia?: (id: string) => void;
  activeMediaId?: string;
  detail?: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const author = post.author;
  const timestamp = Date.parse(post.created_at);
  const media = (['photo', 'video', 'track'] as const).flatMap((category) => {
    const entries = category === 'photo' ? post.photos : category === 'video' ? post.videos : post.tracks;
    return (entries ?? []).flatMap((entry, index) => {
      const item = readMedia(entry, `${post.id}-${category}-${index}`, category);
      return item ? [item] : [];
    });
  });

  const tracks = media.filter((item) => item.category === 'track');
  const openPost = () => router.push({ pathname: '/post/[id]', params: { id: String(post.id) } });
  return (
    <Pressable accessible={false} onPress={detail ? undefined : openPost} style={styles.card}>
      <View style={styles.header}>
        {author?.username ? (
          <Link href={{ pathname: '/[username]', params: { username: author.username } }} asChild>
            <Pressable accessibilityRole="link" style={styles.author}>
              <ChatAvatar label={author.username} uri={resolveMediaUrl(author.avatar)} round size={42} />
              <Text style={styles.username} numberOfLines={1}>
                {author.username}
              </Text>
            </Pressable>
          </Link>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={styles.username}>
              {post.reddit?.subreddit
                ? `r/${post.reddit.subreddit}`
                : post.reddit
                  ? 'Reddit'
                  : 'Unknown author'}
            </Text>
            {post.reddit?.author ? (
              <Text numberOfLines={1} style={styles.meta}>
                u/{post.reddit.author}
              </Text>
            ) : null}
          </View>
        )}
        {Number.isFinite(timestamp) ? <Text style={styles.meta}>{postDate.format(timestamp)}</Text> : null}
        {!detail && (
          <Pressable accessibilityRole="link" accessibilityLabel="Open post" onPress={openPost} hitSlop={8}>
            <Ionicons name="chevron-forward" size={20} color={colors.secondary} />
          </Pressable>
        )}
      </View>
      {post.title?.trim() ? <Text style={styles.title}>{post.title}</Text> : null}
      {post.description?.trim() ? (
        <Text selectable={detail} style={styles.body}>
          {post.description}
        </Text>
      ) : null}
      {media
        .filter((item) => item.category !== 'track')
        .map((item) =>
          item.category !== 'photo' && onPlayMedia ? (
            <InlinePostMedia
              key={item.id}
              item={item}
              active={item.id === activeMediaId}
              onPlay={() => onPlayMedia(item.id)}
              renderDetails={(close) => (
                <VideoPostDetails post={post} onReaction={onReaction} close={close} />
              )}
            />
          ) : (
            <MediaPreview
              key={item.id}
              item={item}
              onOpen={() => onMedia(item)}
              contain={detail && !!post.reddit}
            />
          ),
        )}
      {tracks.length > 0 && (
        <View style={{ borderRadius: 12, backgroundColor: colors.surfaceMuted, paddingVertical: 3 }}>
          {tracks.map((item) => (
            <TrackRow key={item.id} item={item} queue={tracks} saveControl />
          ))}
        </View>
      )}
      <PostActions post={post} onReaction={onReaction} />
    </Pressable>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 14,
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
    author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    username: { color: colors.text, flexShrink: 1, fontSize: 16, fontWeight: '700' },
    meta: { color: colors.secondary, fontSize: 13 },
    title: { color: colors.text, fontSize: 18, fontWeight: '700' },
    body: { color: colors.body, fontSize: 15, lineHeight: 22 },
  }),
);

function VideoPostDetails({
  post,
  onReaction,
  close,
}: {
  post: Post;
  onReaction: (id: number, reaction: PostReaction) => void;
  close: () => void;
}) {
  const author = post.author;
  const name = author?.full_name || author?.username || 'Unknown author';
  return (
    <View style={videoDetailsStyles.details}>
      <Pressable
        accessibilityRole="link"
        disabled={!author?.username}
        onPress={() => {
          if (!author?.username) return;
          close();
          router.push({ pathname: '/[username]', params: { username: author.username } });
        }}
        style={videoDetailsStyles.author}
      >
        <ChatAvatar label={name} uri={resolveMediaUrl(author?.avatar)} size={38} round />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={videoDetailsStyles.name}>
            {name}
          </Text>
          {author?.username && (
            <Text numberOfLines={1} style={videoDetailsStyles.handle}>
              @{author.username}
            </Text>
          )}
        </View>
      </Pressable>
      {post.title?.trim() && <Text style={videoDetailsStyles.name}>{post.title}</Text>}
      {post.description?.trim() && <Text style={videoDetailsStyles.description}>{post.description}</Text>}
      <PostActions post={post} onReaction={onReaction} overlay onNavigate={close} />
    </View>
  );
}

const videoDetailsStyles = StyleSheet.create({
  details: { gap: 5, paddingHorizontal: 8 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { color: '#fff', fontSize: 15, fontWeight: '700' },
  handle: { color: '#dfdfdf', fontSize: 12 },
  description: { color: '#fff', fontSize: 14, lineHeight: 19 },
});
