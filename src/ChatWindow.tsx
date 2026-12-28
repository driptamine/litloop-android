import { UploadProgressView } from './UploadProgress';
import { Attachments, PendingFiles } from './Attachments';
import Ionicons from '@expo/vector-icons/Ionicons';
import { themedStyles, useAppTheme } from './AppTheme';
import { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { MessageActions, type MessageAction } from './MessageActions';
import { mergeMessages, removeMessage, replaceMessage } from './chatMessages';
import { emitChatEvent, onChatEvent, getActiveChat, setActiveChat } from './chatEvents';
import { useSession } from './Session';
import { backgroundCalls } from './calls/backgroundCalls';
import { useFocusEffect } from 'expo-router';
import {
  ActivityIndicator,
  AppState,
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

import { getChatHistory, getMessages, resolveMediaUrl, sendMessage, editChatMessage, deleteChatMessage, markChatRead, type Upload, type UploadProgress } from './api';
import { ChatHeader } from './ChatHeader';
import { ChatMediaPreview, ChatMediaViewer } from './ChatMedia';
import { ChatWallpaper, readWallpaper } from './ChatWallpaper';
import { messageMedia, type ChatAttachment } from './media';
import { ChatMiniPlayer } from './Music';
import type { Chat, ChatUser, Message } from './types';

const messageTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });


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
  const { colors } = useAppTheme();
  const { setChats } = useSession();
  const styles = useStyles();

  const [messages, setMessages] = useState<Message[]>();
  const [files, setFiles] = useState<Upload[]>([]);
  const [picker, show] = useState(false);
  const [draft, setDraft] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [sendError, setSendError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState(false);
  const [transfer, setTransfer] = useState<UploadProgress>();

  const [menu, setMenu] = useState<Message>();
  const [replyTo, setReplyTo] = useState<Message>();
  const [editing, setEditing] = useState<Message>();
  const [editText, setEditText] = useState('');
  const [acting, setActing] = useState(false);
  const pendingAction = useRef(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const deleted = useRef(new Set<number>());
  const syncLive = useRef(new Set<number>());
  const [selectedMedia, setSelectedMedia] = useState<ChatAttachment>();
  const pendingSend = useRef(false);
  const list = useRef<FlatList<Message>>(null);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    let retryRead: ReturnType<typeof setTimeout> | undefined;
    let marking = false;
    let readAgain = false;
    async function markRead() {
      if (controller.signal.aborted || getActiveChat() !== chat.id || AppState.currentState !== 'active') return;
      clearTimeout(retryRead);
      if (marking) { readAgain = true; return; }
      marking = true;
      try { await markChatRead(chat.id, controller.signal); }
      catch { if (!controller.signal.aborted) retryRead = setTimeout(() => void markRead(), 3000); }
      finally { marking = false; if (readAgain) { readAgain = false; void markRead(); } }
    }
    function foreground(state: string) {
      if (state !== 'active') {
        setActiveChat(undefined);
        backgroundCalls?.setActiveChat?.(null);
        return;
      }
      setActiveChat(chat.id);
      backgroundCalls?.setActiveChat?.(chat.id);
      setChats(current => current?.map(item => item.id === chat.id ? { ...item, unread_count: 0 } : item));
      emitChatEvent({ type: 'chat_opened', chat_id: chat.id });
      void markRead();
    }
    foreground(AppState.currentState || 'active');
    const appState = AppState.addEventListener('change', foreground);
    const unsubscribe = onChatEvent(event => {
      if (Number(event.chat_id ?? event.message?.chat_id) !== chat.id) return;
      if ((event.type === 'new_message' || event.type === 'chat_updated') && event.message) {
        const message = event.message;
        syncLive.current.add(message.id);
        if (!deleted.current.has(message.id)) setMessages(current => mergeMessages(current ?? [], [message]));
        if (message.user_id !== account?.id) void markRead();
      } else if (event.type === 'message_edited' && event.message) {
        const message = event.message;
        if (!deleted.current.has(message.id)) setMessages(current => replaceMessage(current ?? [], message));
      } else if (event.type === 'message_deleted' && event.message_id) {
        deleted.current.add(event.message_id);
        setMessages(current => removeMessage(current ?? [], event.message_id!));
        setReplyTo(current => current?.id === event.message_id ? undefined : current);
        setEditing(current => current?.id === event.message_id ? undefined : current);
        setMenu(current => current?.id === event.message_id ? undefined : current);
      } else if (event.type === 'messages_read' && event.read_by !== account?.id) {
        const ids = new Set(event.message_ids);
        setMessages(current => current?.map(message => ids.has(message.id) ? { ...message, is_read: true } : message));
      }
    });
    return () => { controller.abort(); clearTimeout(retryRead); appState.remove(); unsubscribe(); setActiveChat(undefined); backgroundCalls?.setActiveChat?.(null); };
  }, [chat.id, account?.id, setChats]));

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    syncLive.current = new Set();
    async function load() {
      let fetched: Message[] = [];
      try {
        for await (const page of getChatHistory(chat.id, controller.signal)) {
          if (controller.signal.aborted) return;
          fetched = mergeMessages(fetched, page.filter(message => !deleted.current.has(message.id)));
          setMessages(current => mergeMessages(current ?? [], fetched));
        }
        if (!controller.signal.aborted) {
          setHistoryError('');
          const ids = new Set(fetched.map(message => message.id));
          setMessages(current => mergeMessages((current ?? []).filter(message => ids.has(message.id) || syncLive.current.has(message.id)), fetched).filter(message => !deleted.current.has(message.id)));
        }
      } catch (error) { if (!controller.signal.aborted) setHistoryError(String(error)); }
    }
    void load();
    return () => controller.abort();
  // Retry must restart this request while the conversation stays focused.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.id, attempt]));

  const history = useMemo(() => messages?.slice().reverse(), [messages]);
  const canSend = !sending && !acting && (editing ? editText !== editing.text && (!!editText.trim() || !!editing.attachments?.length || !!editing.voice_message) : files.length > 0 || draft.trim().length > 0);

  async function submit() {
    if (!canSend || pendingSend.current) return;
    pendingSend.current = true;
    setSending(true);
    setSendError('');

    try {
      if (editing) {
        const updated = await editChatMessage(chat.id, editing.id, editText);
        setMessages(current => replaceMessage(current ?? [], updated));
        emitChatEvent({ type: 'message_edited', chat_id: chat.id, message: updated });
        setEditing(undefined);
        setEditText('');
        Keyboard.dismiss();
        return;
      }
      const sent = await sendMessage(chat.id, draft, files, setTransfer, replyTo?.id);
      syncLive.current.add(sent.id);
      emitChatEvent({ type: 'chat_updated', chat_id: chat.id, message: sent });
      setReplyTo(undefined);
      Keyboard.dismiss();
      show(false);
      setFiles([]);
      setMessages((current) => mergeMessages(current ?? [], [sent]));
      setDraft('');
      list.current?.scrollToOffset({ offset: 0, animated: true });
      getMessages(chat.id, undefined, messages?.at(-1)?.id)
        .then((recent) => setMessages((current) => mergeMessages(current ?? [], recent.filter(message => !deleted.current.has(message.id)))))
        .catch(() => {});
    } catch (e) {
      setSendError(String(e));
    } finally {
      setTransfer(undefined);
      pendingSend.current = false;
      setSending(false);
    }
  }

  async function messageAction(action: MessageAction) {
    const target = menu;
    if (!target || pendingAction.current || sending) return;
    if (action === 'reply') {
      setEditing(undefined); setReplyTo(target); setMenu(undefined);
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    if (action === 'edit') {
      if (target.user_id !== account?.id) return;
      setReplyTo(undefined); setEditing(target); setEditText(target.text); setMenu(undefined);
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    pendingAction.current = true; setActing(true);
    try {
      if (action === 'copy') await Clipboard.setStringAsync(target.text);
      else {
        if (target.user_id !== account?.id) return;
        await deleteChatMessage(chat.id, target.id, action);
        deleted.current.add(target.id);
        setMessages(current => removeMessage(current ?? [], target.id));
        emitChatEvent({ type: 'message_deleted', chat_id: chat.id, message_id: target.id });
        setReplyTo(current => current?.id === target.id ? undefined : current);
        setEditing(current => current?.id === target.id ? undefined : current);
      }
      setMenu(undefined);
    } catch {
      Alert.alert('Could not complete this action', 'Try again.');
    } finally { pendingAction.current = false; setActing(false); }
  }

  const composer = (
    <View style={styles.footer}>
      {sending && transfer && <UploadProgressView progress={transfer} />}
      {sendError ? <Text style={styles.error}>Could not {editing ? 'save' : 'send'} message. {sendError}</Text> : null}
      {(replyTo || editing) && <View style={styles.replyComposer}>
        <Ionicons name={editing ? 'create-outline' : 'arrow-undo-outline'} size={22} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>{editing ? 'Edit message' : `Reply to ${replyTo?.username || 'message'}`}</Text>
          <Text numberOfLines={1} style={{ color: colors.secondary }}>{(editing || replyTo)?.text || 'Attachment'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={editing ? 'Cancel editing' : 'Cancel reply'} disabled={sending} onPress={() => { setEditing(undefined); setReplyTo(undefined); }} style={{ padding: 10 }}><Ionicons name="close" size={22} color={colors.secondary} /></Pressable>
      </View>}
      {!editing && <PendingFiles files={files} setFiles={setFiles} disabled={sending} />}
      <View style={styles.composer}>
        {!picker && !editing && (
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
          ref={input}
          accessibilityLabel={editing ? 'Edit message text' : 'Message'}
          editable={!sending}
          multiline
          onChangeText={editing ? setEditText : setDraft}
          placeholder="Write a message…"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={editing ? editText : draft}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={editing ? 'Save message' : 'Send message'}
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
            <Ionicons name={editing ? 'checkmark' : 'send'} size={21} color={colors.onAction} />
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <ChatWallpaper choice={wallpaper} background={colors.background} />
      <ChatHeader chat={chat} onBack={onBack} />
      <ChatMiniPlayer />
      <View style={styles.history}>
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
            <MessageBubble chatId={chat.id} message={item} account={account} onOpenMedia={setSelectedMedia} onMenu={() => { if (!sending && !acting) { Keyboard.dismiss(); setMenu(item); } }} />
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
      {menu && <MessageActions key={menu.id} message={menu} mine={menu.user_id === account?.id} busy={acting} onAction={action => void messageAction(action)} onClose={() => { if (!pendingAction.current) setMenu(undefined); }} />}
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
  onMenu,
}: {
  chatId: number;
  message: Message;
  account?: ChatUser;
  onOpenMedia: (item: ChatAttachment) => void;
  onMenu: () => void;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const mine = account?.id != null && message.user_id === account.id;
  const timestamp = Date.parse(message.created_at);
  const media = messageMedia(message);

  return (
    <View style={[styles.messageRow, mine && styles.myRow]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Message: ${message.text || 'Attachment'}`} accessibilityHint="Open message actions" onPress={onMenu} onLongPress={onMenu} style={[styles.bubble, mine && styles.myBubble]}>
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
          <Text style={[styles.messageText, mine && styles.myText]}>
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
          {message.edited_at && <Text style={[styles.time, mine && styles.myTime]}>edited</Text>}
          {Number.isFinite(timestamp) && (
            <Text style={[styles.time, mine && styles.myTime]}>{messageTime.format(timestamp)}</Text>
          )}
          {mine && (
            <Text style={styles.myTime} accessibilityLabel={message.is_read ? 'Read' : 'Sent'}>
              {message.is_read ? '✓✓' : '✓'}
            </Text>
          )}
        </View>
      </Pressable>
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    history: { flex: 1, backgroundColor: 'transparent' },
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
      marginVertical: 4,
    },
    myRow: { flexDirection: 'row-reverse' },
    bubble: {
      maxWidth: '78%',
      minWidth: 76,
      paddingVertical: 8,
      paddingHorizontal: 13,
      borderRadius: 18,
      backgroundColor: colors.surfaceMuted,
      gap: 3,
    },
    myBubble: { backgroundColor: colors.action },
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
    messageMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      alignSelf: 'stretch',
      gap: 5,
      marginTop: 2,
    },
    time: {
      color: colors.secondary,
      fontSize: 11,
      lineHeight: 14,
      textAlign: 'right',
      includeFontPadding: false,
    },
    myTime: {
      color: colors.actionDetail,
      fontSize: 11,
      lineHeight: 14,
      textAlign: 'right',
      includeFontPadding: false,
    },
    footer: {
      backgroundColor: colors.surface,
      paddingTop: 8,
      paddingHorizontal: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    replyComposer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8 },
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
