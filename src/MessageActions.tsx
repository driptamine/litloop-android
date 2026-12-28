import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from './AppTheme';
import type { Message } from './types';

export type MessageAction = 'reply' | 'copy' | 'edit' | 'me' | 'both';
export function MessageActions({ message, mine, busy, onAction, onClose }: {
  message: Message; mine: boolean; busy: boolean;
  onAction: (action: MessageAction) => void; onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [deleting, setDeleting] = useState(false);
  function item(label: string, icon: React.ComponentProps<typeof Ionicons>['name'], action: () => void, destructive = false, disabled = false) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy || disabled} onPress={action}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, opacity: disabled ? 0.4 : 1, backgroundColor: pressed ? colors.surfacePressed : 'transparent' })}>
      <Ionicons name={icon} size={23} color={destructive ? colors.error : colors.text} />
      <Text style={{ color: destructive ? colors.error : colors.text, fontSize: 16 }}>{label}</Text>
    </Pressable>;
  }
  return <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close message menu" disabled={busy} onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: '#00000088' }} />
      <View accessibilityViewIsModal style={{ margin: 12, marginBottom: insets.bottom + 12, paddingVertical: 8, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.surface }}>
        <Text numberOfLines={2} style={{ color: colors.secondary, paddingHorizontal: 18, paddingVertical: 12 }}>{message.text || 'Attachment'}</Text>
        {busy ? <ActivityIndicator color={colors.accent} style={{ padding: 18 }} /> : deleting ? <>
          {item('Delete for me', 'trash-outline', () => onAction('me'), true)}
          {item('Delete for both', 'trash', () => onAction('both'), true)}
          {item('Back', 'arrow-back', () => setDeleting(false))}
        </> : <>
          {item('Reply', 'arrow-undo-outline', () => onAction('reply'))}
          {item('Copy text', 'copy-outline', () => onAction('copy'), false, !message.text)}
          {mine && item('Edit', 'create-outline', () => onAction('edit'))}
          {mine && item('Delete', 'trash-outline', () => setDeleting(true), true)}
        </>}
        {item('Cancel', 'close', onClose)}
      </View>
    </View>
  </Modal>;
}
