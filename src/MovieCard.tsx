import { router } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { resolveMediaUrl, type FypMovie } from './api';
import { useAppTheme } from './AppTheme';
import { MovieBookmark } from './MovieBookmarks';

export function MovieCard({ movie }: { movie: FypMovie }) {
  const { colors } = useAppTheme();
  const poster = resolveMediaUrl(movie.poster);
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        padding: 12,
        borderRadius: 14,
        backgroundColor: colors.surface,
      }}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={movie.title}
        onPress={() => router.push({ pathname: '/movies/[movieId]', params: { movieId: String(movie.id) } })}
        style={{ flex: 1, flexDirection: 'row', gap: 12 }}
      >
        {poster && <Image source={{ uri: poster }} style={{ width: 64, height: 96, borderRadius: 8 }} />}
        <View style={{ flex: 1, justifyContent: 'center', gap: 8 }}>
          <Text numberOfLines={3} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
            {movie.title}
          </Text>
          {!!movie.description && (
            <Text numberOfLines={2} style={{ color: colors.secondary }}>
              {movie.description}
            </Text>
          )}
        </View>
      </Pressable>
      <MovieBookmark movie={movie} />
    </View>
  );
}
