import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { getPost, HttpError } from '../../api';
import { useAppTheme } from '../../AppTheme';
import { CommentThread } from '../../CommentThread';
import type { MediaItem } from '../../media';
import { MediaViewer } from '../../MediaView';
import { PageHeader } from '../../PageHeader';
import { PostCard } from '../../PostCard';
import type { Post } from '../../types';

export default function PostScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  return <Detail key={id} id={id} />;
}

function Detail({ id }: { id: number }) {
  const { colors } = useAppTheme();
  const valid = Number.isSafeInteger(id) && id > 0;
  const [post, setPost] = useState<Post>();
  const [failure, setFailure] = useState<'missing' | 'retry'>();
  const [attempt, retry] = useState(0);
  const [media, setMedia] = useState<MediaItem>();
  const [activeMediaId, setActiveMediaId] = useState<string>();

  useFocusEffect(useCallback(() => () => setActiveMediaId(undefined), []));
  useEffect(() => {
    if (!valid) return;
    const request = new AbortController();
    getPost(id, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setPost(result);
      })
      .catch((error) => {
        if (!request.signal.aborted)
          setFailure(error instanceof HttpError && error.status === 404 ? 'missing' : 'retry');
      });
    return () => request.abort();
  }, [id, valid, attempt]);

  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Post" />
      {post ? (
        <CommentThread
          id={id}
          post={
            <PostCard
              detail
              post={post}
              onMedia={setMedia}
              activeMediaId={activeMediaId}
              onPlayMedia={setActiveMediaId}
              onReaction={(_, reaction) => setPost((current) => current && { ...current, ...reaction })}
            />
          }
        />
      ) : !valid || failure === 'missing' ? (
        <Text style={{ margin: 16, color: colors.secondary }}>Post not found.</Text>
      ) : failure === 'retry' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setFailure(undefined);
            retry((value) => value + 1);
          }}
        >
          <Text style={{ margin: 16, color: colors.accent }}>Could not load post. Tap to retry.</Text>
        </Pressable>
      ) : (
        <ActivityIndicator accessibilityLabel="Loading post" color={colors.accent} style={{ margin: 20 }} />
      )}
      {media && <MediaViewer item={media} onClose={() => setMedia(undefined)} />}
    </View>
  );
}
