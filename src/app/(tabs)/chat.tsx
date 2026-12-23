import { SearchButton } from '../../SearchButton';
import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountMenu } from '../../AccountMenu';
import { listChats } from '../../api';
import { themedStyles } from '../../AppTheme';
import { ChatRow, isSavedChat } from '../../ChatRow';
import { useSession } from '../../Session';
import { SignIn } from '../../SignIn';
import type { Chat } from '../../types';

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

  const savedChat = chats?.find(isSavedChat);
  const conversations = chats?.filter((chat) => chat.id !== savedChat?.id);

  function openChat(chat: Chat) {
    router.push({ pathname: '/chat/[chatId]', params: { chatId: String(chat.id) } });
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <View style={styles.header}>
        <AccountMenu />
        <Text style={[styles.title, { flex: 1 }]} accessibilityRole="header">
          Chats
        </Text>
        <SearchButton />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={conversations}
        keyExtractor={(chat) => String(chat.id)}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          savedChat ? <ChatRow chat={savedChat} onPress={() => openChat(savedChat)} /> : undefined
        }
        ListEmptyComponent={
          error ? undefined : (
            <Text style={styles.empty}>
              {chats === undefined ? 'Loading chats…' : 'No conversations yet.'}
            </Text>
          )
        }
        renderItem={({ item }) => <ChatRow chat={item} onPress={() => openChat(item)} />}
      />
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
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    title: { color: colors.text, fontSize: 24, fontWeight: '700' },
    content: { paddingBottom: 10 },
    empty: { padding: 10, color: colors.secondary },
    error: { color: colors.error, marginBottom: 8 },
  }),
);
