import type { Message } from './types';
export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) {
    const previous = byId.get(message.id);
    const newer = previous?.edited_at && (!message.edited_at || Date.parse(previous.edited_at) > Date.parse(message.edited_at));
    byId.set(message.id, newer ? previous : { ...message, is_read: message.is_read || previous?.is_read });
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
export function removeMessage(messages: Message[], id: number): Message[] {
  return messages.filter(message => message.id !== id).map(message => message.reply_to_message?.id === id || message.reply_to === id
    ? { ...message, reply_to_message: { id, text: 'Deleted message' } } : message);
}
export function replaceMessage(messages: Message[], edited: Message): Message[] {
  return mergeMessages(messages, [edited]).map(message => message.reply_to_message?.id === edited.id || message.reply_to === edited.id
    ? { ...message, reply_to_message: { ...message.reply_to_message, id: edited.id, text: edited.text } } : message);
}
