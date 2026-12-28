import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { listChatFolders, saveChatFolders } from './api';
import { themedStyles } from './AppTheme';
import { ChatRow, isSavedChat } from './ChatRow';
import type { Chat, ChatFolder } from './types';
import { useBottomOverlayHeight } from './Navigation';

const emojiChoices = ['❤️', '🔥', '⭐', '📌', '💼', '📚', '🎮', '🎵', '🎬', '👥', '🎨', '💬'];
const defaultFolders = emojiChoices.slice(0, 8).map((emoji) => ({ emoji, chat_ids: [] }));

export function ChatConversationList({
  chats,
  chatLoadFailed,
  topPadding = 0,
}: {
  chats: Chat[] | undefined;
  chatLoadFailed: boolean;
  topPadding?: number;
}) {
  const styles = useStyles();
  const overlayHeight = useBottomOverlayHeight();
  const [folders, setFolders] = useState<ChatFolder[]>();
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<ChatFolder>();
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const pendingSave = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    listChatFolders(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setFolders(items.length ? items : defaultFolders);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const tabs = folders ?? defaultFolders;
  const activeFolder = selected === null ? undefined : tabs[selected];
  const savedChat = chats?.find(isSavedChat);
  const visible = chats?.filter(
    (chat) =>
      chat.id !== savedChat?.id && (draft || !activeFolder || activeFolder.chat_ids.includes(chat.id)),
  );

  function openChat(chat: Chat) {
    router.push({ pathname: '/chat/[chatId]', params: { chatId: String(chat.id) } });
  }

  function edit(index: number) {
    if (!folders || pendingSave.current) return;
    setSelected(index);
    setDraft(folders[index]);
    setSaveError(false);
  }

  async function save() {
    if (!folders || !draft || selected === null || pendingSave.current) return;
    pendingSave.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      setFolders(
        await saveChatFolders(folders.map((folder, index) => (index === selected ? draft : folder))),
      );
      setDraft(undefined);
    } catch {
      setSaveError(true);
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  }

  const header = (
    <>
      <View style={styles.toolbar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: selected === null }}
            disabled={!!draft || saving}
            onPress={() => setSelected(null)}
            style={[styles.tab, selected === null && styles.selected]}
          >
            <Text style={styles.label}>All</Text>
          </Pressable>
          {tabs.map((folder, index) => (
            <Pressable
              key={index}
              accessibilityRole="tab"
              accessibilityLabel={`Chat folder ${folder.emoji}`}
              accessibilityHint="Hold to edit this folder"
              accessibilityState={{ selected: selected === index }}
              disabled={!!draft || saving}
              onPress={() => setSelected(index)}
              onLongPress={() => edit(index)}
              style={[styles.tab, selected === index && styles.selected]}
            >
              <Text style={styles.emoji}>{draft && selected === index ? draft.emoji : folder.emoji}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {activeFolder && folders && !draft && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit chat folder"
            onPress={() => selected !== null && edit(selected)}
            style={styles.tab}
          >
            <Ionicons name="pencil-outline" style={styles.action} size={19} />
          </Pressable>
        )}
      </View>
      {loadError && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setLoadError(false);
            setAttempt((value) => value + 1);
          }}
          style={styles.retry}
        >
          <Text style={styles.action}>Could not load chat folders. Tap to retry.</Text>
        </Pressable>
      )}
      {draft && (
        <View style={styles.editor}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {emojiChoices.map((emoji) => (
              <Pressable
                key={emoji}
                accessibilityRole="button"
                accessibilityLabel={`Use ${emoji} for this folder`}
                accessibilityState={{ selected: emoji === draft.emoji }}
                disabled={saving}
                onPress={() => setDraft({ ...draft, emoji })}
                style={[styles.tab, emoji === draft.emoji && styles.selected]}
              >
                <Text style={styles.emoji}>{emoji}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={styles.hint}>Tap conversations to add or remove them.</Text>
          {saveError && <Text style={styles.hint}>Could not save this folder. Try again.</Text>}
          <View style={styles.editorActions}>
            <Pressable disabled={saving} accessibilityRole="button" onPress={() => setDraft(undefined)}>
              <Text style={styles.action}>Cancel</Text>
            </Pressable>
            <Pressable disabled={saving} accessibilityRole="button" onPress={() => void save()}>
              <Text style={styles.action}>{saving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </>
  );

  return (
    <View style={{ flex: 1, paddingTop: topPadding }}>
      {header}
      <FlatList
        style={{ flex: 1 }}
        data={visible}
        keyExtractor={(chat) => String(chat.id)}
        contentContainerStyle={[styles.content, { paddingBottom: 10 + overlayHeight }]}
        ListHeaderComponent={savedChat && !activeFolder ? <ChatRow chat={savedChat} onPress={() => openChat(savedChat)} /> : undefined}
        ListEmptyComponent={
          chatLoadFailed ? undefined : (
            <Text style={styles.empty}>
              {chats === undefined
                ? 'Loading chats…'
                : activeFolder && !draft
                  ? 'No chats in this folder.'
                  : 'No conversations yet.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <ChatRow
            chat={item}
            checked={draft?.chat_ids.includes(item.id)}
            disabled={saving}
            onPress={() => {
              if (!draft) {
                openChat(item);
                return;
              }
              setDraft((current) => {
                if (!current) return current;
                const ids = current.chat_ids;
                return {
                  ...current,
                  chat_ids: ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id],
                };
              });
            }}
          />
        )}
      />
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    toolbar: { flexDirection: 'row', alignItems: 'center', marginBottom: 5, padding: 3, borderRadius: 18, backgroundColor: '#88888835', overflow: 'hidden' },
    tabs: { alignItems: 'center', gap: 5 },
    tab: {
      minWidth: 44,
      height: 40,
      paddingHorizontal: 6,
      borderRadius: 12,
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderColor: 'transparent',
      justifyContent: 'center',
      alignItems: 'center',
    },
    selected: { backgroundColor: '#88888877', borderColor: '#aaaaaa88' },
    label: { color: colors.text, fontSize: 13, fontWeight: '700' },
    emoji: { fontSize: 17 },
    action: { color: colors.accent, fontWeight: '700' },
    editor: { paddingVertical: 6, gap: 8 },
    hint: { color: colors.secondary, fontSize: 13, marginHorizontal: 8 },
    editorActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 20,
      padding: 8,
    },
    retry: { padding: 8 },
    content: { paddingBottom: 10 },
    empty: { padding: 10, color: colors.secondary },
  }),
);
