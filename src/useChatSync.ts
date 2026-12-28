import { useEffect } from 'react';
import { AppState } from 'react-native';
import { listChats } from './api';
import { getActiveChat, onChatEvent, updateChatRows } from './chatEvents';
import { useSession } from './Session';

export function useChatSync() {
  const { session, setChats } = useSession();
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      if (timer || controller.signal.aborted) return;
      timer = setTimeout(() => {
        timer = undefined;
        void listChats(controller.signal).then(chats => {
          if (!controller.signal.aborted) setChats(chats.map(chat => chat.id === getActiveChat() ? { ...chat, unread_count: 0 } : chat));
        }).catch(() => {});
      }, 150);
    }
    const stop = onChatEvent(event => {
      const id = Number(event.chat_id ?? event.message?.chat_id);
      if (!Number.isSafeInteger(id) || id <= 0) return;
      setChats(chats => {
        return chats ? updateChatRows(chats, event, session.account.id, getActiveChat()) : chats;
      });
      if (['new_message', 'chat_updated', 'message_deleted', 'message_edited'].includes(event.type)) refresh();
    });
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    refresh();
    return () => { controller.abort(); clearTimeout(timer); foreground.remove(); stop(); };
  }, [session, setChats]);
}
