import { SearchButton } from '../../SearchButton';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountMenu } from '../../AccountMenu';
import { listChats } from '../../api';
import { themedStyles } from '../../AppTheme';
import { ChatConversationList } from '../../ChatConversationList';
import { ChatMiniPlayer } from '../../Music';
import { useSession } from '../../Session';
import { SignIn } from '../../SignIn';

export default function ChatsScreen() {
  const styles = useStyles();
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
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <AccountMenu />
        <Text style={[styles.title, { flex: 1 }]} accessibilityRole="header">
          Chats
        </Text>
        <SearchButton />
      </View>
      <ChatMiniPlayer />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ChatConversationList key={session.account.id} chats={chats} chatLoadFailed={!!error} />
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, paddingHorizontal: 16, backgroundColor: colors.surface },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
      marginBottom: 6,
    },
    title: { color: colors.text, fontSize: 24, fontWeight: '700' },
    error: { color: colors.error, marginBottom: 8 },
  }),
);
