import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { chatCacheSize, clearChatCache } from '../../chatMediaCache';
import { PageHeader } from '../../PageHeader';

export default function Storage() {
  const { colors } = useAppTheme();
  const [size, setSize] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useFocusEffect(
    useCallback(() => {
      try {
        setSize(chatCacheSize());
      } catch {
        setNotice('Could not read cache size.');
      }
    }, []),
  );
  async function clear() {
    setBusy(true);
    try {
      await clearChatCache();
      setSize(chatCacheSize());
      setNotice('Chat cache cleared.');
    } catch {
      setNotice('Could not clear the chat cache.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Data and Storage" />
      <View style={{ padding: 16, gap: 14 }}>
        <View style={[styles.card, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '700' }}>Chat media cache</Text>
          <Text style={{ color: colors.secondary }}>
            {(size / (1024 * 1024)).toFixed(1)} MB on this device
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[styles.button, { backgroundColor: colors.surfaceMuted }]}
          onPress={() =>
            Alert.alert(
              'Clear chat media cache?',
              'Photos, music and videos will download again when you open them.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Clear cache', style: 'destructive', onPress: () => void clear() },
              ],
            )
          }
        >
          <Text style={{ color: colors.error, fontWeight: '700' }}>{busy ? 'Clearing…' : 'Clear cache'}</Text>
        </Pressable>
        {!!notice && (
          <Text accessibilityLiveRegion="polite" style={{ color: colors.secondary }}>
            {notice}
          </Text>
        )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 14, gap: 6 },
  button: { minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
