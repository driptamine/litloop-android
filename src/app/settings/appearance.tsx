import Ionicons from '@expo/vector-icons/Ionicons';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { ChatWallpaper, readWallpaper, saveWallpaper, wallpapers, type Wallpaper } from '../../ChatWallpaper';
import { PageHeader } from '../../PageHeader';

export default function Appearance() {
  const { colors } = useAppTheme();
  const [choice, setChoice] = useState(readWallpaper);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  function apply(value: Wallpaper, uri?: string) {
    try {
      saveWallpaper(value, uri);
      setChoice(value);
      setError('');
    } catch {
      setError('Could not save the chat background.');
    }
  }
  async function choose() {
    setPending(true);
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled) apply(`custom-${Date.now()}.jpg`, result.assets[0].uri);
    } catch {
      setError('Could not open your photos.');
    } finally {
      setPending(false);
    }
  }
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Appearance" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={{ color: colors.text, fontSize: 19, fontWeight: '700' }}>Chat background</Text>
        <View style={styles.preview}>
          <ChatWallpaper choice={choice} background={colors.background} />
        </View>
        <View style={styles.grid}>
          {wallpapers.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: option.id === choice }}
              disabled={pending}
              onPress={() => apply(option.id)}
              style={{ width: '48%', gap: 6 }}
            >
              <View
                style={[
                  styles.preview,
                  { height: 76, borderWidth: option.id === choice ? 2 : 0, borderColor: colors.accent },
                ]}
              >
                <ChatWallpaper choice={option.id} background={colors.background} />
              </View>
              <Text style={{ color: colors.text }}>{option.label}</Text>
            </Pressable>
          ))}
        </View>
        {Platform.OS !== 'web' && (
          <Pressable
            accessibilityRole="button"
            disabled={pending}
            onPress={() => void choose()}
            style={[styles.photo, { backgroundColor: colors.surfaceMuted }]}
          >
            <Ionicons name="image-outline" size={21} color={colors.accent} />
            <Text style={{ color: colors.text, fontWeight: '700' }}>Choose from photos</Text>
          </Pressable>
        )}
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: colors.error }}>
            {error}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({
  preview: { height: 132, overflow: 'hidden', borderRadius: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  photo: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 14, borderRadius: 14 },
});
