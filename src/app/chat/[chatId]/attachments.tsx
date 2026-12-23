import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ChatAttachments } from '../../../ChatAttachments';

export default function AttachmentsScreen() {
  const { chatId } = useLocalSearchParams<{ chatId: string }>();
  const id = Number(chatId);
  if (!Number.isSafeInteger(id) || id <= 0) return <Redirect href="/chat" />;

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/chat/[chatId]', params: { chatId } });
  }

  return <ChatAttachments key={chatId} chatId={id} onBack={close} />;
}
