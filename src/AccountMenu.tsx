import Ionicons from '@expo/vector-icons/Ionicons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemeToggle } from './ThemeToggle';
import { useSession } from './Session';
import { themedStyles, useAppTheme } from './AppTheme';

export function AccountMenu() {
  const { session } = useSession();
  const account = session?.account;

  const { colors } = useAppTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Menu"
        onPress={() => setOpen(true)}
        style={styles.trigger}
      >
        <Ionicons name="menu" size={27} color={colors.text} />
      </Pressable>
      {open ? (
        <Modal animationType="fade" transparent onRequestClose={close}>
          <SafeAreaView style={styles.backdrop} accessibilityViewIsModal>
            <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={close} />
            <View style={styles.card}>
              <View style={styles.header}>
                <Text accessibilityRole="header" style={styles.title}>
                  Menu
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close accounts"
                  style={styles.trigger}
                  onPress={close}
                >
                  <Ionicons name="close" size={24} color={colors.text} />
                </Pressable>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
                {account ? (
                  <Link href="/profile" asChild onPress={close}>
                    <Pressable accessibilityRole="link" style={styles.profile}>
                      <Ionicons name="person-outline" size={20} color={colors.accent} />
                      <Text style={styles.link}>My profile</Text>
                    </Pressable>
                  </Link>
                ) : null}
                {account && (
                  <>
                    <Link href="/bookmarks" asChild onPress={close}>
                      <Pressable style={styles.profile}>
                        <Ionicons name="bookmark-outline" size={20} color={colors.accent} />
                        <Text style={styles.link}>Bookmarks</Text>
                      </Pressable>
                    </Link>
                    <Link href="/settings" asChild onPress={close}>
                      <Pressable style={styles.profile}>
                        <Ionicons name="settings-outline" size={20} color={colors.accent} />
                        <Text style={styles.link}>Settings</Text>
                      </Pressable>
                    </Link>
                  </>
                )}
                {!account && (
                  <Link href="/profile" style={styles.link} onPress={close}>
                    Sign in
                  </Link>
                )}
              </ScrollView>
              <View style={{ padding: 14, alignItems: 'flex-start' }}>
                <ThemeToggle />
              </View>
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    trigger: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    backdrop: { flex: 1, backgroundColor: '#0008' },
    card: {
      width: '84%',
      maxWidth: 390,
      flex: 1,
      borderTopRightRadius: 18,
      borderBottomRightRadius: 18,
      backgroundColor: colors.surface,
    },
    header: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 16,
      paddingRight: 8,
    },
    title: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.text },
    content: { padding: 16, paddingTop: 0, gap: 8 },
    profile: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
    link: { color: colors.accent, fontWeight: '600' },
  }),
);
