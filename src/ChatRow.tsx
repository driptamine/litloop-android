import { themedStyles } from './AppTheme';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveMediaUrl } from './api';
import { ChatAvatar } from './ChatAvatar';
import type { Chat } from './types';

export function isSavedChat(chat: Chat): boolean {
  return chat.is_saved_messages ?? (chat.chat_type === 'direct' && /^saved-\d+$/.test(chat.name));
}

export function getChatTitle(chat: Chat): string {
  if (isSavedChat(chat)) return 'Saved Messages';
  if (chat.chat_type === 'groupchat') return chat.name?.trim() || 'Group';
  if (chat.chat_type === 'direct') {
    return chat.other_participant?.username?.trim() || chat.username?.trim() || 'Direct message';
  }
  return chat.name?.trim() || 'Chat';
}

export function getChatAvatarUrl(chat: Chat): string | undefined {
  return resolveMediaUrl(chat.image_url) ?? (chat.chat_type === 'direct'
    ? resolveMediaUrl(chat.other_participant?.avatar) ?? resolveMediaUrl(chat.avatar)
    : undefined);
}

type Props = {
  chat: Chat;
  onPress: () => void;
  checked?: boolean;
  disabled?: boolean;
};

export function ChatRow({ chat, onPress, checked, disabled }: Props) {
  const styles = useStyles();
  const saved = isSavedChat(chat);
  const group = chat.chat_type === 'groupchat';
  const title = getChatTitle(chat);
  const message = chat.last_message;
  let preview = message?.text?.trim().replace(/\s+/g, ' ');
  if (!preview && message?.voice_message) preview = 'Voice message';
  if (!preview && message?.attachments?.length) preview = 'Attachment';
  const previewText = preview || 'No messages yet';
  const unread = chat.unread_count ?? 0;

  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityLabel={`${title}, ${previewText}${unread > 0 ? `, ${unread} unread` : ''}`}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, saved && styles.savedRow, pressed && (saved ? styles.savedPressed : styles.pressed)]}
    >
      <ChatAvatar label={title} uri={getChatAvatarUrl(chat)} kind={saved ? 'saved' : group ? 'group' : 'person'} />
      <View style={styles.details}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, saved && styles.savedTitle]} numberOfLines={1}>{title}</Text>
          {group && <Text style={styles.groupBadge}>Group</Text>}
        </View>
        <Text style={[styles.preview, saved && styles.savedPreview]} numberOfLines={1}>{previewText}</Text>
      </View>
      {checked !== undefined ? (
        <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} style={styles.choice} />
      ) : unread > 0 && (
        <View style={[styles.unread, saved && styles.savedUnread]}>
          <Text style={styles.unreadLabel}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  row: {
    minHeight: 72,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  savedRow: { backgroundColor: '#121214', marginBottom: 8 },
  savedTitle: { color: '#f3f4f6' },
  savedPreview: { color: '#adb4bf' },
  savedUnread: { backgroundColor: '#303038' },
  savedPressed: { backgroundColor: '#202026' },
  pressed: { backgroundColor: colors.surfacePressed },
  details: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  groupBadge: { color: colors.positive, backgroundColor: colors.positiveSoft, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, fontSize: 11, fontWeight: '600' },
  preview: { color: colors.secondary, fontSize: 14 },
  choice: { color: colors.accent },
  unread: { minWidth: 24, minHeight: 24, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.action },
  unreadLabel: { color: colors.onAction, fontWeight: '700', fontSize: 12 },
}));
