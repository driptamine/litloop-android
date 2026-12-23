import { CreatePostButton } from '../../Navigation';
import { SearchButton } from '../../SearchButton';
import { AccountMenu } from '../../AccountMenu';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getFypMemes,
  getFypMovies,
  resolveMediaUrl,
  type FypMeme,
  type FypMovie,
  type MovieSource,
} from '../../api';
import { themedStyles, useAppTheme } from '../../AppTheme';

type Tile = { key: string; kind: 'movie'; movie: FypMovie } | { key: string; kind: 'meme'; meme: FypMeme };

const gap = 6;
const inset = 14;

export default function FypScreen() {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const [movies, setMovies] = useState<FypMovie[]>([]);
  const [memes, setMemes] = useState<FypMeme[]>([]);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [memesLoading, setMemesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshedAt = useRef(0);
  const [hasNext, setHasNext] = useState(false);
  const [error, setError] = useState('');
  const [openError, setOpenError] = useState('');
  const loadingPage = useRef(true);
  const source = useRef<MovieSource>('popular');
  const { width } = useWindowDimensions();
  const size = Math.max(1, Math.floor((Math.min(width, 640) - inset * 2 - gap * 2) / 3));

  useEffect(() => {
    const controller = new AbortController();
    getFypMemes(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setMemes(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setMemesLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getFypMovies(page, source.current, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        source.current = result.source;
        setMovies((previous) => {
          const byId = new Map((page === 1 ? [] : previous).map((movie) => [movie.id, movie]));
          for (const movie of result.items) byId.set(movie.id, movie);
          return Array.from(byId.values());
        });
        setHasNext(result.hasNext);
        if (page === 1) refreshedAt.current = Date.now();
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load movies.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          loadingPage.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [page, attempt]);

  const groups = useMemo(() => {
    const movieTiles: Tile[] = movies.map((movie) => ({ key: `movie-${movie.id}`, kind: 'movie', movie }));
    const memeTiles: Tile[] = memes.map((meme, index) => ({ key: `meme-${index}`, kind: 'meme', meme }));
    const groups: Tile[][] = [];
    let movieIndex = 0;
    let memeIndex = 0;
    while (movieIndex < movieTiles.length) {
      // Each row starts with a tall movie poster. The row direction alternates.
      const group = [movieTiles[movieIndex++]];
      for (let square = 0; square < 4; square++) {
        const memeSlot = square === (groups.length % 2 === 0 ? 2 : 0);
        if (memeSlot && memeIndex < memeTiles.length) group.push(memeTiles[memeIndex++]);
        else if (movieIndex < movieTiles.length) group.push(movieTiles[movieIndex++]);
      }
      groups.push(group);
    }
    if (!hasNext) {
      while (memeIndex < memeTiles.length) {
        groups.push(memeTiles.slice(memeIndex, memeIndex + 5));
        memeIndex += 5;
      }
    }
    return groups;
  }, [movies, memes, hasNext]);

  function openTile(tile: Tile) {
    if (tile.kind === 'movie') {
      router.push({ pathname: '/movies/[movieId]', params: { movieId: String(tile.movie.id) } });
      return;
    }
    const url = resolveMediaUrl(tile.meme.postLink) ?? resolveMediaUrl(tile.meme.url);
    if (!url) return;
    setOpenError('');
    Linking.openURL(url).catch(() => setOpenError('Could not open the post.'));
  }

  const refresh = useCallback(() => {
    if (loadingPage.current) return;
    loadingPage.current = true;
    source.current = 'popular';
    setError('');
    setRefreshing(true);
    setLoading(true);
    setPage(1);
    setAttempt((value) => value + 1);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (refreshedAt.current && Date.now() - refreshedAt.current > 60_000) refresh();
    }, [refresh]),
  );

  function loadNext() {
    if (!hasNext || loadingPage.current || error) return;
    loadingPage.current = true;
    setLoading(true);
    setPage((value) => value + 1);
  }

  function retry() {
    loadingPage.current = true;
    setError('');
    setLoading(true);
    setAttempt((value) => value + 1);
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <AccountMenu />
        <Text
          accessibilityRole="header"
          style={{ flex: 1, color: colors.text, fontSize: 19, fontWeight: '700' }}
        >
          FYP
        </Text>
        <SearchButton />
      </View>
      {openError ? (
        <Text accessibilityRole="alert" style={styles.status}>
          {openError}
        </Text>
      ) : null}
      <FlatList
        data={groups}
        refreshing={refreshing}
        onRefresh={refresh}
        keyExtractor={(group) => group[0].key}
        contentContainerStyle={styles.grid}
        onEndReached={loadNext}
        onEndReachedThreshold={0.55}
        renderItem={({ item: group, index }) => (
          <View style={[styles.group, index % 2 === 1 && styles.reversed]}>
            <FeedTile tile={group[0]} size={size} tall onPress={openTile} />
            {[1, 3].map((start) => (
              <View key={start} style={styles.column}>
                {group.slice(start, start + 2).map((tile) => (
                  <FeedTile key={tile.key} tile={tile} size={size} onPress={openTile} />
                ))}
              </View>
            ))}
          </View>
        )}
        ListEmptyComponent={
          !loading && !memesLoading && !error ? (
            <Text style={styles.status}>No recommendations yet.</Text>
          ) : undefined
        }
        ListFooterComponent={
          (loading && !refreshing) || memesLoading ? (
            <ActivityIndicator
              accessibilityLabel="Loading recommendations"
              color={colors.accent}
              style={styles.loading}
            />
          ) : error ? (
            <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
              <Text style={styles.status}>
                {error} <Text style={styles.retryLabel}>Try again</Text>
              </Text>
            </Pressable>
          ) : undefined
        }
      />
      <CreatePostButton />
    </SafeAreaView>
  );
}

function FeedTile({
  tile,
  size,
  tall,
  onPress,
}: {
  tile: Tile;
  size: number;
  tall?: boolean;
  onPress: (tile: Tile) => void;
}) {
  const styles = useStyles();
  const title = tile.kind === 'movie' ? tile.movie.title : tile.meme.title;
  const [failedUri, setFailedUri] = useState<string>();
  const uri =
    tile.kind === 'meme'
      ? resolveMediaUrl(tile.meme.url)
      : resolveMediaUrl(
          tall ? tile.movie.poster || tile.movie.movie_file : tile.movie.movie_file || tile.movie.poster,
        );

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={title}
      onPress={() => onPress(tile)}
      style={[styles.tile, { width: size, height: tall ? size * 2 + gap : size }]}
    >
      {uri && uri !== failedUri ? (
        <Image source={{ uri }} style={styles.image} onError={() => setFailedUri(uri)} />
      ) : (
        <Text numberOfLines={3} style={styles.fallbackTitle}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: 16,
      marginTop: 6,
      marginBottom: 6,
    },
    title: { color: colors.text, fontSize: 24, fontWeight: '700' },
    grid: { paddingHorizontal: inset, paddingBottom: 80, alignItems: 'center' },
    group: { flexDirection: 'row', gap, marginBottom: gap },
    reversed: { flexDirection: 'row-reverse' },
    column: { gap },
    tile: {
      borderRadius: 8,
      overflow: 'hidden',
      justifyContent: 'center',
      backgroundColor: colors.surfaceMuted,
    },
    image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
    fallbackTitle: { color: colors.text, fontSize: 12, fontWeight: '600', padding: 8, textAlign: 'center' },
    loading: { margin: 18 },
    status: { color: colors.secondary, textAlign: 'center', padding: 14 },
    retry: { minHeight: 44, justifyContent: 'center' },
    retryLabel: { color: colors.accent, fontWeight: '700' },
  }),
);
