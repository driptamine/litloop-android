import type { Chat, Message } from './types';

export type ChatEvent = {
  type: string;
  chat_id?: number;
  message_id?: number;
  message?: Message;
  read_by?: number;
  message_ids?: number[];
};
const subscribers = new Set<(event: ChatEvent) => void>();
let activeChat: number | undefined;
export function getActiveChat() { return activeChat; }
export function setActiveChat(id?: number) { activeChat = id; }
export function onChatEvent(listener: (event: ChatEvent) => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}
export function emitChatEvent(value: unknown) {
  if (!value || typeof value !== 'object' || !('type' in value) || typeof value.type !== 'string') return;
  for (const listener of subscribers) listener(value as ChatEvent);
}
export function updateChatRows(chats: Chat[], event: ChatEvent, user: number, opened?: number): Chat[] {
  const id = Number(event.chat_id ?? event.message?.chat_id);
  return chats.map(chat => {
    if (chat.id !== id) return chat;
    if (event.type === 'unread_update' || event.type === 'chat_opened') return { ...chat, unread_count: 0 };
    const message = event.message;
    if (!message) return chat;
    const newest = !chat.last_message?.id || message.id >= chat.last_message.id;
    const duplicate = chat.last_message?.id !== undefined && message.id <= chat.last_message.id;
    const incoming = event.type === 'new_message' && message.user_id !== user;
    return { ...chat,
      ...(newest ? { last_message: message } : {}),
      unread_count: opened === id ? 0 : (chat.unread_count ?? 0) + (incoming && !duplicate ? 1 : 0),
    };
  });
}
