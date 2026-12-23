import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAppTheme } from '../../AppTheme';
import { PageHeader } from '../../PageHeader';
import { useSession } from '../../Session';

const sections = [
  {
    href: '/settings/account',
    icon: 'person-circle-outline',
    label: 'Account',
    keywords: 'profile username avatar password security',
  },
  {
    href: '/settings/appearance',
    icon: 'color-palette-outline',
    label: 'Appearance',
    keywords: 'chat background wallpaper photo theme',
  },
  {
    href: '/settings/storage',
    icon: 'server-outline',
    label: 'Data and Storage',
    keywords: 'cache photos music videos clear',
  },
] as const;

export default function SettingsIndex() {
  const { colors } = useAppTheme();
  const { session } = useSession();
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const filtered = sections.filter((section) =>
    (section.label.toLowerCase() + ' ' + section.keywords).includes(term),
  );
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title="Settings" />
      <View style={[styles.search, { backgroundColor: colors.surfaceMuted }]}>
        <Ionicons name="search-outline" size={21} color={colors.secondary} />
        <TextInput
          accessibilityLabel="Search settings"
          placeholder="Search settings"
          placeholderTextColor={colors.secondary}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          style={{ color: colors.text, flex: 1, minHeight: 46 }}
        />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {filtered.map(({ href, icon, label }) => (
          <Pressable
            key={href}
            accessibilityRole="link"
            onPress={() => router.push(href)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceMuted }]}
          >
            <View style={[styles.icon, { backgroundColor: colors.surfaceMuted }]}>
              <Ionicons name={icon} color={colors.text} size={23} />
            </View>
            <Text style={{ flex: 1, color: colors.text, fontSize: 17, fontWeight: '600' }}>{label}</Text>
            {href === '/settings/account' && session?.account.username && (
              <Text style={{ color: colors.secondary, maxWidth: 105 }} numberOfLines={1}>
                @{session.account.username}
              </Text>
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
          </Pressable>
        ))}
        {!filtered.length && <Text style={{ color: colors.secondary, padding: 12 }}>No settings found.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 24,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  content: { paddingHorizontal: 14, paddingBottom: 10 },
  row: {
    minHeight: 64,
    paddingHorizontal: 6,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
