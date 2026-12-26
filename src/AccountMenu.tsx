import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveMediaUrl } from './api';
import { themedStyles, useAppTheme } from './AppTheme';
import { ChatAvatar } from './ChatAvatar';
import { useSession } from './Session';
import { ThemeToggle } from './ThemeToggle';

export function AccountMenu() {
  const { session } = useSession();
  const account = session?.account;
  const { colors } = useAppTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const username = account?.username;
  const name = account?.full_name || username || 'LitLoop';

  const destinations = [
    {
      href: '/profile',
      label: account ? 'Profile' : 'Sign in',
      icon: account ? 'person-outline' : 'log-in-outline',
    },
    { href: '/hn', label: 'Hacker News', icon: 'newspaper-outline' },
    { href: '/movies', label: 'Movies', icon: 'film-outline' },
    ...(account ? [{ href: '/my-music', label: 'My Music', icon: 'musical-notes-outline' } as const] : []),
    ...(account ? [{ href: '/bookmarks', label: 'Bookmarks', icon: 'bookmark-outline' } as const] : []),
  ] as const;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Menu"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <Ionicons name="menu" size={27} color={colors.text} />
      </Pressable>
      {open && (
        <Modal
          animationType="fade"
          transparent
          onRequestClose={close}
          statusBarTranslucent
          navigationBarTranslucent
        >
          <View style={styles.backdrop} accessibilityViewIsModal>
            <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={close} />
            <SafeAreaView edges={['top', 'bottom', 'left']} style={styles.drawer}>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
                <View style={styles.top}>
                  <Link href="/profile" asChild onPress={close}>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={account ? 'My profile' : 'Sign in'}
                    >
                      <ChatAvatar label={name} uri={resolveMediaUrl(account?.avatar)} size={52} round />
                    </Pressable>
                  </Link>
                  <View style={styles.identity}>
                    <Text numberOfLines={1} style={styles.name}>
                      {name}
                    </Text>
                    {username && (
                      <Text numberOfLines={1} style={styles.handle}>
                        @{username}
                      </Text>
                    )}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close menu"
                    onPress={close}
                    style={styles.close}
                  >
                    <Ionicons name="close" size={21} color={colors.text} />
                  </Pressable>
                </View>
                <View style={styles.links}>
                  {destinations.map(({ href, label, icon }) => (
                    <Pressable
                      key={href}
                      accessibilityRole="link"
                      onPress={() => {
                        close();
                        router.push(href);
                      }}
                      style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                    >
                      <View style={styles.row}>
                        <Ionicons name={icon} size={23} color={colors.text} />
                        <Text style={styles.label}>{label}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
                {account && (
                  <View style={styles.settings}>
                    <Pressable
                      accessibilityRole="link"
                      onPress={() => {
                        close();
                        router.push('/settings');
                      }}
                      style={({ pressed }) => [styles.rowButton, pressed && styles.pressed]}
                    >
                      <View style={styles.row}>
                        <Ionicons name="settings-outline" size={22} color={colors.secondary} />
                        <Text style={styles.settingLabel}>Settings</Text>
                      </View>
                    </Pressable>
                  </View>
                )}
              </ScrollView>
              <View style={styles.footer}>
                <ThemeToggle />
              </View>
            </SafeAreaView>
          </View>
        </Modal>
      )}
    </>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    trigger: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface + 'b8',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    backdrop: { flex: 1, backgroundColor: '#0008' },
    drawer: {
      flex: 1,
      width: '84%',
      maxWidth: 380,
      backgroundColor: colors.background,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    content: { padding: 22, paddingBottom: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
    identity: { flex: 1, minWidth: 0 },
    close: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 22,
      backgroundColor: colors.surfaceMuted,
    },
    name: { fontSize: 20, fontWeight: '800', color: colors.text },
    handle: { fontSize: 14, color: colors.secondary, marginTop: 4 },
    links: { marginTop: 22, gap: 2 },
    rowButton: { borderRadius: 12 },
    row: {
      minHeight: 53,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
      paddingHorizontal: 4,
      borderRadius: 12,
    },
    pressed: { backgroundColor: colors.surfaceMuted },
    label: { fontSize: 18, fontWeight: '700', color: colors.text },
    settings: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      marginTop: 16,
      paddingTop: 8,
    },
    settingLabel: { fontSize: 16, color: colors.text },
    footer: { paddingHorizontal: 22, paddingVertical: 14, alignItems: 'flex-start' },
  }),
);
