import { useMovieBookmarks } from '../MovieBookmarks';
import { MovieCard } from '../MovieCard';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { HnBookmark } from '../HnDiscussion';
import { useHnBookmarks } from '../hnBookmarks';
import { getPost } from '../api';
import { useMarks } from '../Marks';
import { PageHeader } from '../PageHeader';
import { PostCard } from '../PostCard';
import type { Post } from '../types';
import { useAppTheme } from '../AppTheme';
import { MediaViewer } from '../MediaView';
import type { MediaItem } from '../media';

export default function Bookmarks() {
  const { saved } = useMarks();
  const hnSaved = useHnBookmarks();
  const { movies } = useMovieBookmarks();
  const { colors } = useAppTheme();
  const [media, open] = useState<MediaItem>();
  const [active, play] = useState<string>();
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Bookmarks" />
      <FlatList
        data={saved}
        keyExtractor={String}
        contentContainerStyle={{ gap: 10, padding: 12 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {!!movies.length && (
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Movies</Text>
                {movies.map((movie) => (
                  <MovieCard key={movie.id} movie={movie} />
                ))}
              </View>
            )}
            {hnSaved.length ? (
              <View style={{ gap: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Hacker News</Text>
                {hnSaved.map((item) => (
                  <View
                    key={item.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: colors.surface,
                      borderRadius: 14,
                      padding: 12,
                      gap: 8,
                    }}
                  >
                    <Pressable
                      accessibilityRole="link"
                      style={{ flex: 1 }}
                      onPress={() => router.push({ pathname: '/hn/[id]', params: { id: String(item.id) } })}
                    >
                      <Text style={{ color: colors.text }}>{item.title}</Text>
                    </Pressable>
                    <HnBookmark id={item.id} title={item.title} />
                  </View>
                ))}
              </View>
            ) : undefined}
          </View>
        }
        ListEmptyComponent={
          !hnSaved.length && !movies.length ? (
            <Text style={{ color: colors.secondary }}>No bookmarks yet.</Text>
          ) : undefined
        }
        renderItem={({ item }) => <SavedPost id={item} open={open} play={play} active={active} />}
      />
      {media && <MediaViewer item={media} onClose={() => open(undefined)} />}
    </View>
  );
}

function SavedPost({
  id,
  open,
  play,
  active,
}: {
  id: number;
  open: (item: MediaItem) => void;
  play: (id: string) => void;
  active?: string;
}) {
  const [post, set] = useState<Post | null>();
  const { colors } = useAppTheme();
  const { toggle } = useMarks();
  useEffect(() => {
    const controller = new AbortController();
    getPost(id, controller.signal)
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted) set(null);
      });
    return () => controller.abort();
  }, [id]);
  if (!post)
    return (
      <Text
        style={{ color: colors.secondary, padding: 12 }}
        onPress={() => post === null && toggle('saved', id)}
      >
        {post === null ? 'Post unavailable · Remove bookmark' : 'Loading…'}
      </Text>
    );
  return (
    <PostCard
      post={post}
      onMedia={open}
      onPlayMedia={play}
      activeMediaId={active}
      onReaction={(_, update) => set({ ...post, ...update })}
    />
  );
}
