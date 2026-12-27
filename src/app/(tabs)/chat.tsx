import { useScreenTopInset } from '../../ScreenTopInset';
import { FeedHeader, feedHeaderHeight } from '../../FeedHeader';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { listChats } from '../../api';
import { themedStyles } from '../../AppTheme';
import { ChatConversationList } from '../../ChatConversationList';
import { useSession } from '../../Session';
import { SignIn } from '../../SignIn';

export default function ChatsScreen() {
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const { session, chats, setChats } = useSession();
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!session) return;

      const controller = new AbortController();
      setError('');
      listChats(controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setChats(data);
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(String(e));
        });
      return () => controller.abort();
    }, [session, setChats]),
  );

  if (!session) return <SignIn />;

  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.screen, { paddingTop: feedHeaderHeight + topInset }]}>
      <FeedHeader title="Chats" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ChatConversationList key={session.account.id} chats={chats} chatLoadFailed={!!error} />
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      paddingHorizontal: 16,
      paddingTop: feedHeaderHeight,
      backgroundColor: colors.background,
    },
    error: { color: colors.error, marginBottom: 8 },
  }),
);
