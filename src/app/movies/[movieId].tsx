import { useScreenTopInset } from '../../ScreenTopInset';
import { MovieBookmark } from '../../MovieBookmarks';
import { themedStyles, useAppTheme } from '../../AppTheme';
import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMovie, resolveMediaUrl, type FypMovie } from '../../api';
import { MovieExtras } from '../../MovieExtras';
import { MediaViewer } from '../../MediaView';
import { useBottomOverlayHeight } from '../../Navigation';

export default function MovieScreen() {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const overlayHeight = useBottomOverlayHeight();
  const [photo, setPhoto] = useState<string>();
  const { movieId } = useLocalSearchParams<{ movieId: string }>();
  const id = Number(movieId);
  const validId = Number.isSafeInteger(id) && id > 0;
  const [movie, setMovie] = useState<FypMovie>();
  const [failed, setFailed] = useState(false);
  const [failedPoster, setFailedPoster] = useState<string>();

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    getMovie(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setMovie(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, validId]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/fyp');
  }

  const poster = resolveMediaUrl(movie?.poster);

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={[styles.header, { paddingTop: topInset }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to For you"
          onPress={back}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </Pressable>
      </View>
      {movie ? (
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: topInset + 56, paddingBottom: overlayHeight + 16 }]}>
          {poster && poster !== failedPoster ? (
            <Image source={{ uri: poster }} style={styles.poster} onError={() => setFailedPoster(poster)} />
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text accessibilityRole="header" style={[styles.title, { flex: 1 }]}>
              {movie.title}
            </Text>
            <MovieBookmark movie={movie} />
          </View>
          {movie.description ? <Text style={styles.description}>{movie.description}</Text> : null}
          <MovieExtras key={id} id={id} title={movie.title} onImage={setPhoto} />
        </ScrollView>
      ) : (
        <Text style={styles.status}>
          {failed || !validId ? 'Could not open this movie.' : 'Loading movie…'}
        </Text>
      )}
      {photo && <MediaViewer item={{ id: photo, category: 'photo', title: movie?.title || 'Movie photo', sources: [photo] }} onClose={() => setPhoto(undefined)} />}
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, paddingHorizontal: 8, backgroundColor: 'transparent' },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    content: { padding: 16, gap: 16 },
    poster: {
      width: '100%',
      maxWidth: 340,
      aspectRatio: 2 / 3,
      borderRadius: 12,
      alignSelf: 'center',
      backgroundColor: colors.surfaceMuted,
    },
    title: { color: colors.text, fontSize: 26, fontWeight: '700' },
    description: { color: colors.body, fontSize: 16, lineHeight: 24 },
    status: { color: colors.secondary, textAlign: 'center', padding: 18 },
  }),
);
