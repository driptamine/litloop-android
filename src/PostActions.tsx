import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { togglePostDislike, togglePostLike } from './api';
import { useAppTheme } from './AppTheme';
import { useMarks } from './Marks';
import { useSession } from './Session';
import type { Post } from './types';

export type PostReaction = Pick<Post, 'is_liked' | 'likes_count' | 'is_disliked' | 'dislikes_count'>;

export function PostActions({
  post,
  onReaction,
  overlay = false,
  onNavigate,
}: {
  post: Post;
  onReaction: (id: number, reaction: PostReaction) => void;
  overlay?: boolean;
  onNavigate?: () => void;
}) {
  const { colors } = useAppTheme();
  const { session } = useSession();
  const marks = useMarks();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, fail] = useState(false);
  const isServerDislike = post.is_disliked !== undefined;
  const disliked = post.is_disliked ?? marks.disliked.includes(post.id);
  const saved = marks.saved.includes(post.id);
  const secondary = overlay ? '#fff' : colors.secondary;
  const selectedColor = overlay ? '#e9bcff' : colors.reaction;
  const views = post.impressions_count ?? post.views_count ?? 0;
  const dislikeCount = (post.dislikes_count ?? 0) + (!isServerDislike && disliked ? 1 : 0);

  function signIn() {
    onNavigate?.();
    router.navigate('/profile');
  }

  async function react(dislike: boolean) {
    if (!session) return signIn();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    fail(false);
    try {
      if (dislike && !isServerDislike) {
        if (post.is_liked && !disliked) {
          const result = await togglePostLike(post.id);
          onReaction(post.id, { is_liked: result.liked, likes_count: result.likes_count });
        }
        marks.toggle('disliked', post.id);
        return;
      }
      const result = await (dislike ? togglePostDislike(post.id) : togglePostLike(post.id));
      if (result.liked && !isServerDislike && disliked) marks.toggle('disliked', post.id);
      onReaction(post.id, {
        is_liked: result.liked,
        likes_count: result.likes_count,
        is_disliked: result.disliked ?? post.is_disliked,
        dislikes_count: result.dislikes_count ?? post.dislikes_count,
      });
    } catch {
      fail(true);
    } finally {
      setPending(false);
      busy.current = false;
    }
  }

  return (
    <>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Like, ${post.likes_count}`}
          accessibilityState={{ selected: post.is_liked }}
          disabled={pending}
          onPress={() => void react(false)}
          style={styles.button}
        >
          <Ionicons
            name={post.is_liked ? 'heart' : 'heart-outline'}
            size={20}
            color={post.is_liked ? selectedColor : secondary}
          />
          <Text style={[styles.count, { color: secondary }]}>{post.likes_count}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dislike, ${dislikeCount}`}
          accessibilityState={{ selected: disliked }}
          disabled={pending}
          onPress={() => void react(true)}
          style={styles.button}
        >
          <MaterialCommunityIcons
            name={disliked ? 'heart-broken' : 'heart-broken-outline'}
            size={21}
            color={disliked ? selectedColor : secondary}
          />
          <Text style={[styles.count, { color: secondary }]}>{dislikeCount}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Comments"
          style={styles.button}
          onPress={() => {
            onNavigate?.();
            router.push({ pathname: '/comments/[id]', params: { id: String(post.id) } });
          }}
        >
          <Ionicons name="chatbubble-outline" size={19} color={secondary} />
        </Pressable>
        <View style={styles.right}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bookmark"
            accessibilityState={{ selected: saved }}
            style={styles.button}
            onPress={() => (session ? marks.toggle('saved', post.id) : signIn())}
          >
            <Ionicons
              name={saved ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={saved ? (overlay ? '#e9bcff' : colors.accent) : secondary}
            />
          </Pressable>
          <View accessibilityLabel={`${views} views`} style={styles.views}>
            <Ionicons name="eye-outline" size={19} color={secondary} />
            <Text style={[styles.count, { color: secondary }]}>{views}</Text>
          </View>
        </View>
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: overlay ? '#ffc4cd' : colors.error }}>
          Could not update reaction.
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  button: {
    minHeight: 44,
    minWidth: 43,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  right: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center' },
  views: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  count: { fontSize: 12, fontVariant: ['tabular-nums'] },
});
