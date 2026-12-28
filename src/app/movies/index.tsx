import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { useMovieBookmarks } from '../../MovieBookmarks';
import { MovieCard } from '../../MovieCard';
import { PageHeader } from '../../PageHeader';
import { useSession } from '../../Session';
import { useBottomOverlayHeight } from '../../Navigation';

export default function MoviesScreen() {
  const { colors } = useAppTheme();
  const overlayHeight = useBottomOverlayHeight();
  const { session } = useSession();
  const { movies } = useMovieBookmarks();
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase();
  const items = movies.filter((movie) => movie.title.toLocaleLowerCase().includes(query));
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Movies" />
      <TextInput
        accessibilityLabel="Search saved movies"
        placeholder="Search saved movies"
        placeholderTextColor={colors.secondary}
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
        style={{ margin: 12, paddingHorizontal: 16, height: 46, borderRadius: 23,
          backgroundColor: colors.surfaceMuted, color: colors.text }}
      />
      {!session ? (
        <Pressable onPress={() => router.navigate('/profile')} style={{ padding: 16 }}>
          <Text style={{ color: colors.accent }}>Sign in to view saved movies.</Text>
        </Pressable>
      ) : (
        <FlatList data={items} keyExtractor={(movie) => String(movie.id)}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: overlayHeight + 12 }}
          renderItem={({ item }) => <MovieCard movie={item} />}
          ListEmptyComponent={<Text style={{ color: colors.secondary }}>
            {query ? 'No matching saved movies.' : 'No saved movies yet. Open a movie in FYP and tap Bookmark.'}
          </Text>}
        />
      )}
    </View>
  );
}
