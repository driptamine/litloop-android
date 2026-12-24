import { Attachments, PendingFiles } from './Attachments';
import type { Upload } from './api';
import Ionicons from '@expo/vector-icons/Ionicons';
import { themedStyles, useAppTheme } from './AppTheme';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, router, useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { getChatHistory, getMessages, resolveMediaUrl, sendMessage } from './api';
import { useCalls } from './calls/CallContext';
import type { CallKind } from './calls/types';
import { ChatAvatar } from './ChatAvatar';
import { getChatAvatarUrl, getChatTitle, isSavedChat } from './ChatRow';
import { ChatMediaPreview, ChatMediaViewer } from './ChatMedia';
import { ChatWallpaper, readWallpaper } from './ChatWallpaper';
import { messageMedia, type ChatAttachment } from './media';
import { ChatMiniPlayer } from './Music';
import type { Chat, ChatUser, Message } from './types';

const messageTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const lastSeenTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return Array.from(byId.values()).sort((left, right) => left.id - right.id);
}

type Props = {
  chat: Chat;
  account?: ChatUser;
  onBack: () => void;
};

export function ChatWindow({ chat, account, onBack }: Props) {
  const [wallpaper, setWallpaper] = useState(readWallpaper);
  useFocusEffect(
    useCallback(() => {
      setWallpaper(readWallpaper());
    }, []),
  );
  const { busy: callBusy, startCall } = useCalls();
  const { colors } = useAppTheme();
  const styles = useStyles();

  const [messages, setMessages] = useState<Message[]>();
  const [files, setFiles] = useState<Upload[]>([]);
  const [picker, show] = useState(false);
  const [draft, setDraft] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [sendError, setSendError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);

  const [selectedMedia, setSelectedMedia] = useState<ChatAttachment>();
  const pendingSend = useRef(false);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        for await (const page of getChatHistory(chat.id, controller.signal)) {
          if (!controller.signal.aborted) setMessages((current) => mergeMessages(current ?? [], page));
        }
      } catch (error) {
        if (!controller.signal.aborted) setHistoryError(String(error));
      }
    }
    void load();
    return () => controller.abort();
  }, [chat.id, attempt]);

  const history = useMemo(() => messages?.slice().reverse(), [messages]);
  const canSend = (files.length > 0 || draft.trim().length > 0) && !sending;

  async function submit() {
    if (!canSend || pendingSend.current) return;
    pendingSend.current = true;
    setSending(true);
    setSendError('');

    try {
      const sent = await sendMessage(chat.id, draft, files);
      Keyboard.dismiss();
      show(false);
      setFiles([]);
      setMessages((current) => mergeMessages(current ?? [], [sent]));
      setDraft('');
      list.current?.scrollToOffset({ offset: 0, animated: true });
      getMessages(chat.id, undefined, messages?.at(-1)?.id)
        .then((recent) => setMessages((current) => mergeMessages(current ?? [], recent)))
        .catch(() => {});
    } catch (e) {
      setSendError(String(e));
    } finally {
      pendingSend.current = false;
      setSending(false);
    }
  }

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

  const composer = (
    <View style={styles.footer}>
      {sendError ? <Text style={styles.error}>Could not send message. {sendError}</Text> : null}
      <PendingFiles files={files} setFiles={setFiles} disabled={sending} />
      <View style={styles.composer}>
        {!picker && (
          <Pressable
            disabled={sending}
            accessibilityLabel="Attach files"
            onPress={() => {
              Keyboard.dismiss();
              show(true);
            }}
            style={{ paddingVertical: 9, paddingHorizontal: 4 }}
          >
            <Ionicons name="attach" size={26} color={colors.accent} />
          </Pressable>
        )}
        <TextInput
          accessibilityLabel="Message"
          editable={!sending}
          multiline
          onChangeText={setDraft}
          placeholder="Write a message…"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={draft}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          disabled={!canSend}
          onPress={submit}
          style={({ pressed }) => [
            styles.sendButton,
            !canSend && styles.sendDisabled,
            pressed && styles.sendPressed,
          ]}
        >
          {sending ? (
            <ActivityIndicator color={colors.onAction} />
          ) : (
            <Ionicons name="send" size={21} color={colors.onAction} />
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to chats"
          onPress={onBack}
          style={styles.backButton}
        >
          <View style={styles.backArrow} />
        </Pressable>
        {username && !saved && !group ? (
          <Link href={{ pathname: '/[username]', params: { username } }} asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={`Profile of ${username}`}>
              <ChatAvatar label={title} uri={avatar} size={44} round />
            </Pressable>
          </Link>
        ) : (
          <ChatAvatar
            label={title}
            uri={avatar}
            kind={saved ? 'saved' : group ? 'group' : 'person'}
            size={44}
            round={!saved}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, attachments`}
          onPress={openAttachments}
          style={styles.chatInfo}
        >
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
          <View style={styles.attachmentsArrow} />
        </Pressable>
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
              <Ionicons
                name="videocam-outline"
                size={24}
                color={callBusy ? colors.disabled : colors.accent}
              />
            </Pressable>
          </View>
        ) : null}
      </View>
      <ChatMiniPlayer />
      <View style={styles.history}>
        <ChatWallpaper choice={wallpaper} background={colors.background} />
        <FlatList
          ref={list}
          data={history}
          inverted
          style={{ flex: 1 }}
          contentContainerStyle={[styles.historyItems, !history?.length && styles.emptyHistory]}
          keyExtractor={(message) => String(message.id)}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            historyError ? (
              <View style={styles.status}>
                <Text style={styles.error}>Could not load messages. {historyError}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setHistoryError('');
                    setAttempt((count) => count + 1);
                  }}
                >
                  <Text style={styles.retry}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.statusText}>
                {messages === undefined ? 'Loading messages…' : 'No messages yet.'}
              </Text>
            )
          }
          renderItem={({ item }) => (
            <MessageBubble chatId={chat.id} message={item} account={account} onOpenMedia={setSelectedMedia} />
          )}
          ListFooterComponent={
            history?.length && historyError ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setHistoryError('');
                  setAttempt((count) => count + 1);
                }}
              >
                <Text style={styles.retry}>Could not load all messages. Try again</Text>
              </Pressable>
            ) : undefined
          }
        />
      </View>
      {picker ? (
        <Attachments files={files} setFiles={setFiles} sending={sending} close={() => show(false)}>
          {composer}
        </Attachments>
      ) : (
        composer
      )}
      {selectedMedia ? (
        <ChatMediaViewer
          chatId={chat.id}
          key={selectedMedia.id}
          item={selectedMedia}
          onClose={() => setSelectedMedia(undefined)}
        />
      ) : null}
    </View>
  );
}

function MessageBubble({
  chatId,
  message,
  account,
  onOpenMedia,
}: {
  chatId: number;
  message: Message;
  account?: ChatUser;
  onOpenMedia: (item: ChatAttachment) => void;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const mine = account?.id != null && message.user_id === account.id;
  const sender = message.username || (mine ? account.username : 'User') || 'You';
  const avatar = resolveMediaUrl(message.avatar) ?? (mine ? resolveMediaUrl(account.avatar) : undefined);
  const timestamp = Date.parse(message.created_at);
  const media = messageMedia(message);

  return (
    <View style={[styles.messageRow, mine && styles.myRow]}>
      <ChatAvatar label={sender} uri={avatar} size={28} round />
      <View style={[styles.bubble, mine && styles.myBubble]}>
        {!mine && <Text style={styles.sender}>{sender}</Text>}
        {message.reply_to_message && (
          <View style={[styles.quote, mine && styles.myQuote]}>
            {message.reply_to_message.username ? (
              <Text style={[styles.quoteName, mine && styles.myText]} numberOfLines={1}>
                {message.reply_to_message.username}
              </Text>
            ) : null}
            <Text style={[styles.quoteText, mine && styles.myText]} numberOfLines={2}>
              {message.reply_to_message.text || 'Attachment'}
            </Text>
          </View>
        )}
        {message.text ? (
          <Text style={[styles.messageText, mine && styles.myText]} selectable>
            {message.text}
          </Text>
        ) : null}
        {Array.isArray(message.attachments) &&
          message.attachments.map((file, index) => {
            if (!file || typeof file !== 'object' || !('type' in file) || !('url' in file)) return null;
            const url =
              file.type === 'file' && typeof file.url === 'string' ? resolveMediaUrl(file.url) : undefined;
            return url ? (
              <Text
                key={index}
                style={[
                  styles.messageText,
                  mine && styles.myText,
                  { textDecorationLine: 'underline', paddingVertical: 8 },
                ]}
                onPress={() => Linking.openURL(url).catch(() => Alert.alert('Cannot open this document.'))}
              >
                {String(('name' in file && file.name) || 'Document')}
              </Text>
            ) : null;
          })}
        {media.length > 0 ? (
          <View style={[styles.messageMedia, { width: Math.min(width * 0.6, 320) }]}>
            {media.map((item) => (
              <ChatMediaPreview chatId={chatId} key={item.id} item={item} onOpen={() => onOpenMedia(item)} />
            ))}
          </View>
        ) : null}
        <View style={styles.messageMeta}>
          {Number.isFinite(timestamp) && (
            <Text style={[styles.time, mine && styles.myTime]}>{messageTime.format(timestamp)}</Text>
          )}
          {mine && (
            <Text style={styles.myTime} accessibilityLabel={message.is_read ? 'Read' : 'Sent'}>
              {message.is_read ? '✓✓' : '✓'}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 57,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    backArrow: {
      width: 11,
      height: 11,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: colors.accent,
      transform: [{ rotate: '45deg' }],
    },
    chatInfo: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8 },
    callButtons: { flexDirection: 'row', alignItems: 'center' },
    callButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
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
    history: { flex: 1, backgroundColor: colors.background },
    historyItems: { paddingHorizontal: 16, paddingVertical: 14 },
    emptyHistory: { flexGrow: 1, justifyContent: 'center' },
    status: { gap: 8, alignItems: 'center' },
    statusText: { color: colors.secondary, textAlign: 'center' },
    retry: { padding: 10, color: colors.accent, fontWeight: '600' },
    error: { color: colors.error, fontSize: 13, paddingBottom: 4 },
    messageRow: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
      marginVertical: 4,
    },
    myRow: { flexDirection: 'row-reverse' },
    bubble: {
      maxWidth: '78%',
      paddingVertical: 8,
      paddingHorizontal: 13,
      borderRadius: 18,
      backgroundColor: colors.surfaceMuted,
      gap: 3,
    },
    myBubble: { backgroundColor: colors.action },
    sender: { color: colors.positive, fontSize: 12, fontWeight: '600' },
    messageText: { color: colors.text, fontSize: 15, lineHeight: 21 },
    myText: { color: colors.onAction },
    messageMedia: { gap: 5, paddingVertical: 3 },
    quote: {
      borderLeftWidth: 3,
      borderLeftColor: colors.positive,
      backgroundColor: colors.surfacePressed,
      borderRadius: 6,
      paddingVertical: 4,
      paddingHorizontal: 8,
    },
    myQuote: { borderLeftColor: colors.actionDetail, backgroundColor: colors.actionPressed },
    quoteName: { color: colors.positive, fontSize: 12, fontWeight: '600' },
    quoteText: { color: colors.body, fontSize: 12 },
    messageMeta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 5 },
    time: { color: colors.secondary, fontSize: 11 },
    myTime: { color: colors.actionDetail, fontSize: 11 },
    footer: {
      paddingTop: 8,
      paddingHorizontal: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
    input: {
      flex: 1,
      minHeight: 44,
      maxHeight: 112,
      borderRadius: 22,
      paddingHorizontal: 15,
      paddingVertical: 11,
      backgroundColor: colors.surfaceMuted,
      color: colors.text,
      fontSize: 15,
    },
    sendButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendDisabled: { backgroundColor: colors.disabled },
    sendPressed: { opacity: 0.8 },
  }),
);
