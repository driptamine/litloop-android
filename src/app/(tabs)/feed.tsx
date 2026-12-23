import { CreatePostButton } from '../../Navigation';
import { SearchButton } from '../../SearchButton';
import { AccountMenu } from '../../AccountMenu';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getFeedPage } from '../../api';
import { themedStyles, useAppTheme } from '../../AppTheme';
import type { MediaItem } from '../../media';
import { MediaViewer } from '../../MediaView';
import { PostCard } from '../../PostCard';
import { useSession } from '../../Session';
import { usePagedList } from '../../usePagedList';

export default function FeedScreen() {
  const { session } = useSession();
  const { published } = useLocalSearchParams();
  return <Feed key={String(session?.account.id) + '-' + published} />;
}

function Feed() {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const getPage = useCallback(async (page: number, signal: AbortSignal) => {
    const result = await getFeedPage(page, signal);
    return { items: result.posts, next: result.next_page };
  }, []);
  const { items, setItems, loading, refreshing, failedPage, loadMore, retry, refresh } =
    usePagedList(getPage);
  const [media, setMedia] = useState<MediaItem>();
  const [activeMediaId, setActiveMediaId] = useState<string>();

  useFocusEffect(useCallback(() => () => setActiveMediaId(undefined), []));

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <AccountMenu />
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: 19, fontWeight: '700' }}>Feed</Text>
        <SearchButton />
      </View>
      <FlatList
        data={items}
        extraData={activeMediaId}
        keyExtractor={(post) => String(post.id)}
        refreshing={refreshing}
        onRefresh={refresh}
        contentContainerStyle={styles.content}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          !loading && failedPage === null ? <Text style={styles.status}>No posts yet.</Text> : undefined
        }
        ListFooterComponent={
          loading && !refreshing ? (
            <ActivityIndicator style={styles.status} color={colors.accent} />
          ) : failedPage !== null ? (
            <Pressable accessibilityRole="button" onPress={retry} style={styles.status}>
              <Text style={styles.statusText}>Could not load posts. Try again</Text>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item }) => (
          <PostCard
            post={item}
            onMedia={setMedia}
            activeMediaId={activeMediaId}
            onPlayMedia={setActiveMediaId}
            onReaction={(id, reaction) => {
              setItems((posts) => posts.map((post) => (post.id === id ? { ...post, ...reaction } : post)));
            }}
          />
        )}
      />
      {media ? <MediaViewer key={media.id} item={media} onClose={() => setMedia(undefined)} /> : null}
      <CreatePostButton />
    </SafeAreaView>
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
    content: {
      paddingHorizontal: 14,
      paddingBottom: 80,
      gap: 10,
      width: '100%',
      maxWidth: 620,
      alignSelf: 'center',
    },
    status: { color: colors.secondary, textAlign: 'center', padding: 16 },
    statusText: { color: colors.accent, fontWeight: '600', textAlign: 'center' },
  }),
);
