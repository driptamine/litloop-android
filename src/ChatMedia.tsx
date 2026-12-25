import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { cachedUri, chatCacheTarget, warmChatCache, withChatCache } from './chatMediaCache';
import { refreshChatMedia, type ChatAttachment } from './media';
import { MediaPreview, MediaViewer } from './MediaView';
import { TrackRow } from './Music';
import { useSession } from './Session';

export function ChatMediaPreview({
  chatId,
  item,
  onOpen,
  style,
}: {
  chatId: number;
  item: ChatAttachment;
  onOpen: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { session } = useSession();
  const accountId = session?.account.id;
  const target = chatCacheTarget(accountId, chatId, item);
  const targetUrl = target?.url;
  const path = target?.file.uri;
  const [ready, setReady] = useState<string>();

  useEffect(() => {
    if (item.category !== 'photo' || !targetUrl || !path) return;
    let active = true;
    // Each visible photo warms its cache once per signed source.
    void warmChatCache({ url: targetUrl, file: new File(path) }).then((uri) => {
      if (active) setReady(uri);
    });
    return () => {
      active = false;
    };
  }, [item.category, targetUrl, path]);

  if (item.category === 'track' && !item.voice) {
    return (
      <TrackRow
        item={item}
        prepare={() => {
          void warmChatCache(target);
          return {
            ...withChatCache(item, target),
            reload: (signal: AbortSignal) => refreshChatMedia(chatId, item, signal),
          };
        }}
      />
    );
  }
  const shown = ready === path && cachedUri(target) ? withChatCache(item, target) : item;
  return <MediaPreview item={shown} onOpen={onOpen} style={style} />;
}

export function ChatMediaViewer({
  chatId,
  item,
  onClose,
}: {
  chatId: number;
  item: ChatAttachment;
  onClose: () => void;
}) {
  const { session } = useSession();
  const accountId = session?.account.id;
  const [media] = useState(() => {
    const target = chatCacheTarget(accountId, chatId, item);
    return withChatCache(item, target);
  });
  useEffect(() => {
    void warmChatCache(chatCacheTarget(accountId, chatId, media));
  }, [accountId, chatId, media]);
  return (
    <MediaViewer
      item={media}
      onClose={onClose}
      reload={async (original, signal) => {
        const fresh = await refreshChatMedia(chatId, original, signal);
        if (!fresh || signal.aborted) return;
        const target = chatCacheTarget(accountId, chatId, fresh);
        void warmChatCache(target);
        return withChatCache(fresh, target);
      }}
    />
  );
}
