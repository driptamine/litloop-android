import { useEffect, useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Button, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { listChats } from '../../../api';
import { useAppTheme } from '../../../AppTheme';
import { ChatWindow } from '../../../ChatWindow';
import { useSession } from '../../../Session';

export default function ConversationScreen() {
  const { colors } = useAppTheme();
  const { chatId } = useLocalSearchParams<{ chatId: string }>();
  const id = Number(chatId);
  const validId = Number.isSafeInteger(id) && id > 0;
  const { session, chats, setChats } = useSession();
  const chat = chats?.find(entry => entry.id === id);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!session || !validId || chat) return;

    const controller = new AbortController();
    listChats(controller.signal)
      .then(data => { if (!controller.signal.aborted) { setChats(data); if (!data.some(item => item.id === id)) setLoadFailed(true); } })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
    return () => controller.abort();
  }, [session, validId, chat, id, setChats]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/chat');
  }

  if (!session) return <Redirect href="/chat" />;
  if (chat) return <ChatWindow key={chat.id} chat={chat} account={session.account} onBack={close} />;

  const loading = !loadFailed && validId;
  return (
    <SafeAreaView edges={['left', 'right']} style={[styles.status, { backgroundColor: colors.surface }]}>
      <Text style={{ color: colors.text }}>{loading ? 'Loading chat…' : 'Could not open this chat.'}</Text>
      <Button color={colors.action} title="Back to chats" onPress={close} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  status: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16 },
});
