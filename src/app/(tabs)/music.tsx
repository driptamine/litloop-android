import { SearchButton } from '../../SearchButton';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';
import { AccountMenu } from '../../AccountMenu';
import { getTracks } from '../../api';
import { useAppTheme } from '../../AppTheme';
import { readMedia } from '../../media';
import { TrackRow } from '../../Music';
import { usePagedList } from '../../usePagedList';
import { useBottomOverlayHeight } from '../../Navigation';

export default function MusicScreen() {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <View style={{ flex: 1, paddingHorizontal: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 5 }}>
        <AccountMenu />
        <Text
          accessibilityRole="header"
          style={{ flex: 1, fontWeight: '700', fontSize: 24, color: colors.text }}
        >
          Music
        </Text>
        <SearchButton />
      </View>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Search tracks"
        returnKeyType="search"
        placeholderTextColor={colors.secondary}
        onSubmitEditing={() => setQuery(text.trim())}
        style={{
          backgroundColor: colors.surfaceMuted,
          color: colors.text,
          paddingHorizontal: 16,
          height: 46,
          borderRadius: 23,
        }}
      />
      <Catalog key={query} query={query} />
    </View>
  );
}

function Catalog({ query }: { query: string }) {
  const { colors } = useAppTheme();
  const overlayHeight = useBottomOverlayHeight();
  const getPage = useCallback(
    async (page: number, signal: AbortSignal) => {
      const result = await getTracks(query, page, signal);
      const items = result.tracks.flatMap((track) => {
        const item = readMedia(track, String(track.id || track.pk), 'track');
        return item ? [item] : [];
      });
      return { items, next: result.next };
    },
    [query],
  );
  const { items, loading, failedPage, loadMore, retry, refresh, refreshing } = usePagedList(getPage);
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      keyboardShouldPersistTaps="handled"
      refreshing={refreshing}
      onRefresh={refresh}
      contentContainerStyle={{ gap: 5, paddingBottom: overlayHeight + 12 }}
      renderItem={({ item }) => <TrackRow item={item} coverButton queue={items} />}
      ListEmptyComponent={
        !loading && failedPage === null ? (
          <Text style={{ color: colors.secondary }}>No tracks found.</Text>
        ) : undefined
      }
      ListFooterComponent={
        loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : failedPage !== null ? (
          <Text style={{ color: colors.accent, padding: 16 }} onPress={retry}>
            Could not load tracks. Tap to retry.
          </Text>
        ) : undefined
      }
    />
  );
}
