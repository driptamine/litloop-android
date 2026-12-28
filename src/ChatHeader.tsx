import { useScreenTopInset } from './ScreenTopInset';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { themedStyles, useAppTheme } from './AppTheme';
import { useCalls } from './calls/CallContext';
import type { CallKind } from './calls/types';
import { ChatAvatar } from './ChatAvatar';
import { getChatAvatarUrl, getChatTitle, isSavedChat } from './ChatRow';
import type { Chat } from './types';

const lastSeenTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ChatHeader({ chat, onBack }: { chat: Chat; onBack: () => void }) {
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const { colors } = useAppTheme();
  const { busy: callBusy, startCall } = useCalls();
  const title = getChatTitle(chat);
  const avatar = getChatAvatarUrl(chat);
  const saved = isSavedChat(chat);
  const group = chat.chat_type === 'groupchat';
  const lastSeen = Date.parse(chat.other_participant?.last_seen_at ?? '');
  const username = chat.other_participant?.username || chat.username;
  let subtitle = '';
  if (group) subtitle = chat.participant_count ? `${chat.participant_count} members` : 'Group';
  else if (!saved && Number.isFinite(lastSeen)) subtitle = `Last seen ${lastSeenTime.format(lastSeen)}`;
  else if (!saved && username) subtitle = `@${username}`;

  function openAttachments() {
    Keyboard.dismiss();
    router.push({ pathname: '/chat/[chatId]/attachments', params: { chatId: String(chat.id) } });
  }

  function call(kind: CallKind) {
    Keyboard.dismiss();
    startCall({ chatId: chat.id, kind, name: title, avatar });
  }

  return (
    <View style={[styles.header, { paddingTop: topInset + 6 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to chats"
        onPress={onBack}
        style={styles.backButton}
      >
        <View style={styles.backArrow} />
      </Pressable>
      <View style={styles.identityButton}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            username && !saved && !group ? `Profile of ${username}` : `${title}, attachments`
          }
          onPress={() => {
            if (username && !saved && !group) {
              Keyboard.dismiss();
              router.push({ pathname: '/[username]', params: { username } });
            } else openAttachments();
          }}
          style={styles.chatInfo}
        >
          <ChatAvatar
            label={title}
            uri={avatar}
            kind={saved ? 'saved' : group ? 'group' : 'person'}
            size={44}
            round={!saved}
          />
          <View style={styles.headerDetails}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, attachments`}
          onPress={openAttachments}
          style={styles.attachmentsButton}
        >
          <View style={styles.attachmentsArrow} />
        </Pressable>
      </View>
      {chat.chat_type === 'direct' && !saved ? (
        <View style={styles.callButtons}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Voice call"
            disabled={callBusy}
            onPress={() => call('voice')}
            style={styles.callButton}
          >
            <Ionicons name="call-outline" size={22} color={callBusy ? colors.disabled : colors.accent} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Video call"
            disabled={callBusy}
            onPress={() => call('video')}
            style={styles.callButton}
          >
            <Ionicons name="videocam-outline" size={24} color={callBusy ? colors.disabled : colors.accent} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    header: {
      backgroundColor: 'transparent',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 57,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    backButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    identityButton: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 28,
      backgroundColor: colors.surfaceMuted,
      padding: 4,
      minHeight: 52,
    },
    backArrow: {
      width: 11,
      height: 11,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: colors.accent,
      transform: [{ rotate: '45deg' }],
    },
    chatInfo: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8 },
    callButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 24,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    callButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    attachmentsButton: { width: 28, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    attachmentsArrow: {
      width: 9,
      height: 9,
      borderRightWidth: 2,
      borderTopWidth: 2,
      borderColor: colors.muted,
      transform: [{ rotate: '45deg' }],
    },
    headerDetails: { flex: 1, minWidth: 0, gap: 2 },
    title: { color: colors.text, fontSize: 17, fontWeight: '700' },
    subtitle: { color: colors.secondary, fontSize: 13 },
  }),
);
