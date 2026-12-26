import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { searchMovies } from '../../api';
import { useAppTheme } from '../../AppTheme';
import { MovieCard } from '../../MovieCard';
import { PageHeader } from '../../PageHeader';
import { usePagedList } from '../../usePagedList';

export default function MoviesScreen() {
  const { colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Movies" />
      <TextInput
        accessibilityLabel="Search movies"
        placeholder="Search movies"
        placeholderTextColor={colors.secondary}
        value={search}
        onChangeText={setSearch}
        onSubmitEditing={() => setQuery(search.trim())}
        returnKeyType="search"
        style={{
          margin: 12,
          paddingHorizontal: 16,
          height: 46,
          borderRadius: 23,
          backgroundColor: colors.surfaceMuted,
          color: colors.text,
        }}
      />
      <Movies key={query} query={query} />
    </View>
  );
}
function Movies({ query }: { query: string }) {
  const { colors } = useAppTheme();
  const page = useCallback((page: number, signal: AbortSignal) => searchMovies(query, page, signal), [query]);
  const { items, loading, refreshing, refresh, failedPage, loadMore, retry } = usePagedList(page);
  return (
    <FlatList
      data={items}
      keyExtractor={(movie) => String(movie.id)}
      refreshing={refreshing}
      onRefresh={refresh}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: 12, gap: 10 }}
      renderItem={({ item }) => <MovieCard movie={item} />}
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <Text style={{ color: colors.secondary }}>No movies found.</Text>
        ) : undefined
      }
      ListFooterComponent={
        loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : failedPage !== null ? (
          <Pressable onPress={retry} style={{ padding: 16 }}>
            <Text style={{ color: colors.accent }}>Could not load movies. Retry</Text>
          </Pressable>
        ) : undefined
      }
    />
  );
}
