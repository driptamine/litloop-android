import { CreatePostButton } from '../../Navigation';
import { SearchButton } from '../../SearchButton';
import { AccountMenu } from '../../AccountMenu';
import { useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, FlatList, Image, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getFypMemes, getFypMovies, resolveMediaUrl, type FypMeme, type FypMovie, type MovieSource } from '../../api';
import { themedStyles, useAppTheme } from '../../AppTheme';

type Tile =
  | { key: string; kind: 'movie'; movie: FypMovie }
  | { key: string; kind: 'meme'; meme: FypMeme };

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
      .then(items => { if (!controller.signal.aborted) setMemes(items); })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setMemesLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getFypMovies(page, source.current, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        source.current = result.source;
        setMovies(previous => {
          const byId = new Map(previous.map(movie => [movie.id, movie]));
          for (const movie of result.items) byId.set(movie.id, movie);
          return Array.from(byId.values());
        });
        setHasNext(result.hasNext);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load movies.'); })
      .finally(() => {
        if (!controller.signal.aborted) {
          loadingPage.current = false;
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [page, attempt]);

  const groups = useMemo(() => {
    const memeTiles: Tile[] = memes.map((meme, index) => ({ key: `meme-${index}`, kind: 'meme', meme }));
    const tiles: Tile[] = [];
    movies.forEach((movie, index) => {
      tiles.push({ key: `movie-${movie.id}`, kind: 'movie', movie });
      const insert = index % 2 === 1 && memeTiles[Math.floor(index / 2)];
      if (insert) tiles.push(insert);
    });
    const remaining = !hasNext ? memeTiles.slice(Math.floor(movies.length / 2)) : [];
    tiles.push(...remaining);
    return Array.from({ length: Math.ceil(tiles.length / 5) }, (_, index) => tiles.slice(index * 5, index * 5 + 5));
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

  function loadNext() {
    if (!hasNext || loadingPage.current || error) return;
    loadingPage.current = true;
    setLoading(true);
    setPage(value => value + 1);
  }

  function retry() {
    loadingPage.current = true;
    setError('');
    setLoading(true);
    setAttempt(value => value + 1);
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <AccountMenu />
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: 19, fontWeight: '700' }}>FYP</Text>
        <SearchButton />
      </View>
      {openError ? <Text accessibilityRole="alert" style={styles.status}>{openError}</Text> : null}
      <FlatList
        data={groups}
        keyExtractor={group => group[0].key}
        contentContainerStyle={styles.grid}
        onEndReached={loadNext}
        onEndReachedThreshold={0.55}
        renderItem={({ item: group, index }) => (
          <View style={[styles.group, index % 2 === 1 && styles.reversed]}>
            <FeedTile tile={group[0]} size={size} tall onPress={openTile} />
            {[1, 3].map(start => (
              <View key={start} style={styles.column}>
                {group.slice(start, start + 2).map(tile => <FeedTile key={tile.key} tile={tile} size={size} onPress={openTile} />)}
              </View>
            ))}
          </View>
        )}
        ListEmptyComponent={!loading && !memesLoading && !error ? <Text style={styles.status}>No recommendations yet.</Text> : undefined}
        ListFooterComponent={loading || memesLoading ? (
          <ActivityIndicator accessibilityLabel="Loading recommendations" color={colors.accent} style={styles.loading} />
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
            <Text style={styles.status}>{error} <Text style={styles.retryLabel}>Try again</Text></Text>
          </Pressable>
        ) : undefined}
      />
      <CreatePostButton />
    </SafeAreaView>
  );
}

function FeedTile({ tile, size, tall, onPress }: { tile: Tile; size: number; tall?: boolean; onPress: (tile: Tile) => void }) {
  const styles = useStyles();
  const title = tile.kind === 'movie' ? tile.movie.title : tile.meme.title;
  const [failedUri, setFailedUri] = useState<string>();
  const uri = tile.kind === 'meme'
    ? resolveMediaUrl(tile.meme.url)
    : resolveMediaUrl(tall ? tile.movie.poster || tile.movie.movie_file : tile.movie.movie_file || tile.movie.poster);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={title}
      onPress={() => onPress(tile)}
      style={[styles.tile, { width: size, height: tall ? size * 2 + gap : size }]}
    >
      {uri && uri !== failedUri ? (
        <Image source={{ uri }} style={styles.image} onError={() => setFailedUri(uri)} />
      ) : <Text numberOfLines={3} style={styles.fallbackTitle}>{title}</Text>}
    </Pressable>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 6, marginBottom: 6 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  grid: { paddingHorizontal: inset, paddingBottom: 80, alignItems: 'center' },
  group: { flexDirection: 'row', gap, marginBottom: gap },
  reversed: { flexDirection: 'row-reverse' },
  column: { gap },
  tile: { borderRadius: 8, overflow: 'hidden', justifyContent: 'center', backgroundColor: colors.surfaceMuted },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  fallbackTitle: { color: colors.text, fontSize: 12, fontWeight: '600', padding: 8, textAlign: 'center' },
  loading: { margin: 18 },
  status: { color: colors.secondary, textAlign: 'center', padding: 14 },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryLabel: { color: colors.accent, fontWeight: '700' },
}));
