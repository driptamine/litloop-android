import { TrackRow } from './Music';
import { useMarks } from './Marks';
import { themedStyles, useAppTheme } from './AppTheme';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveMediaUrl, togglePostLike } from './api';
import { ChatAvatar } from './ChatAvatar';
import { InlinePostMedia } from './InlinePostMedia';
import { MediaPreview } from './MediaView';
import { readMedia, type MediaItem } from './media';
import { useSession } from './Session';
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
  onReaction: (id: number, reaction: Pick<Post, 'is_liked' | 'likes_count'>) => void;
  onPlayMedia?: (id: string) => void;
  activeMediaId?: string;
  detail?: boolean;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const { session } = useSession();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [likeError, setLikeError] = useState(false);
  const marks = useMarks();
  const disliked = marks.disliked.includes(post.id);
  const saved = marks.saved.includes(post.id);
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
  async function like(dislike = false) {
    if (!session) {
      router.navigate('/profile');
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setLikeError(false);
    const previous = { is_liked: post.is_liked, likes_count: post.likes_count };
    onReaction(post.id, {
      is_liked: !post.is_liked,
      likes_count: Math.max(0, post.likes_count + (post.is_liked ? -1 : 1)),
    });
    try {
      const result = await togglePostLike(post.id);
      if ((result.liked && disliked) || (dislike && !result.liked && !disliked))
        marks.toggle('disliked', post.id);
      onReaction(post.id, { is_liked: result.liked, likes_count: result.likes_count });
    } catch {
      onReaction(post.id, previous);
      setLikeError(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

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
          <Text style={styles.username}>Unknown author</Text>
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
            />
          ) : (
            <MediaPreview key={item.id} item={item} onOpen={() => onMedia(item)} />
          ),
        )}
      {tracks.length > 0 && (
        <View style={{ borderRadius: 12, backgroundColor: colors.surfaceMuted, paddingVertical: 3 }}>
          {tracks.map((item) => (
            <TrackRow key={item.id} item={item} />
          ))}
        </View>
      )}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.is_liked ? 'Remove like' : 'Like post'}
          accessibilityState={{ selected: post.is_liked, disabled: pending }}
          disabled={pending}
          style={styles.like}
          onPress={() => void like()}
        >
          <Ionicons
            size={21}
            name={post.is_liked ? 'heart' : 'heart-outline'}
            color={post.is_liked ? colors.reaction : colors.secondary}
          />
          <Text style={styles.meta}>{post.likes_count}</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Dislike post"
          accessibilityState={{ selected: disliked }}
          disabled={pending}
          style={styles.like}
          onPress={() => {
            if (!session) return router.navigate('/profile');
            if (post.is_liked && !disliked) return void like(true);
            marks.toggle('disliked', post.id);
          }}
        >
          <Ionicons
            name={disliked ? 'thumbs-down' : 'thumbs-down-outline'}
            size={20}
            color={disliked ? colors.reaction : colors.secondary}
          />
        </Pressable>
        <Pressable
          accessibilityLabel="Comments"
          style={styles.like}
          onPress={() => router.push({ pathname: '/comments/[id]', params: { id: String(post.id) } })}
        >
          <Ionicons name="chatbubble-outline" size={20} color={colors.secondary} />
        </Pressable>
        <Pressable
          accessibilityLabel="Bookmark"
          accessibilityState={{ selected: saved }}
          style={styles.like}
          onPress={() => (session ? marks.toggle('saved', post.id) : router.navigate('/profile'))}
        >
          <Ionicons
            name={saved ? 'bookmark' : 'bookmark-outline'}
            size={20}
            color={saved ? colors.accent : colors.secondary}
          />
        </Pressable>
        {post.impressions_count !== undefined ? (
          <View accessibilityLabel={`${post.impressions_count} views`} style={styles.views}>
            <Ionicons size={18} name="eye-outline" color={colors.secondary} />
            <Text style={styles.meta}>{post.impressions_count}</Text>
          </View>
        ) : null}
      </View>
      {likeError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          Could not update like. Try again.
        </Text>
      ) : null}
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
    actions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
    like: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, minWidth: 44 },
    views: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    error: { color: colors.error, fontSize: 13 },
  }),
);
