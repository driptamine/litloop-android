import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveMediaUrl } from './api';
import { themedStyles, useAppTheme } from './AppTheme';
import { ChatAvatar } from './ChatAvatar';
import { BackgroundCallOption } from './calls/BackgroundCallOption';
import { chooseGoogleAccount } from './googleSignIn';
import { useSession } from './Session';

export function AccountOptions({ onDone }: { onDone?: () => void }) {
  const { accounts, session, signIn, switchAccount, signOut } = useSession();
  const { colors } = useAppTheme();
  const styles = useStyles();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [googleRetry, setGoogleRetry] = useState(false);

  async function select(action: () => Promise<boolean>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (await action()) onDone?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not switch accounts. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function enterGoogle(mode?: 'google-dialog') {
    void select(async () => {
      try {
        const account = await chooseGoogleAccount(mode);
        if (!account) {
          setGoogleRetry(true);
          return false;
        }
        await signIn(account);
        setGoogleRetry(false);
        return true;
      } catch (error) {
        setGoogleRetry(true);
        throw error;
      }
    });
  }

  return (
    <View style={styles.options}>
      {accounts.map((account) => {
        const name = account.username || `Account ${account.id}`;
        const selected = session?.account.id === account.id;
        return (
          <Pressable
            key={account.id}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: busy }}
            disabled={busy}
            onPress={() =>
              void select(async () => {
                await switchAccount(account.id);
                return true;
              })
            }
            style={[styles.account, selected && styles.selected]}
          >
            <ChatAvatar label={name} uri={resolveMediaUrl(account.avatar)} size={40} round />
            <Text numberOfLines={1} style={styles.name}>
              {name}
            </Text>
            {selected ? <Ionicons name="checkmark-circle" color={colors.accent} size={22} /> : null}
          </Pressable>
        );
      })}
      {Platform.OS === 'android' ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            style={[styles.google, busy && styles.busy]}
            onPress={() => enterGoogle()}
          >
            <Text style={styles.googleText}>
              {busy ? 'Please wait…' : accounts.length > 0 ? 'Add Google account' : 'Sign in with Google'}
            </Text>
          </Pressable>
          {googleRetry && !busy && (
            <Pressable
              accessibilityRole="button"
              onPress={() => enterGoogle('google-dialog')}
              style={styles.googleAlternative}
            >
              <Text style={{ color: colors.accent, fontWeight: '700' }}>Try another Google dialog</Text>
            </Pressable>
          )}
        </>
      ) : (
        <Text style={styles.description}>Google sign-in is available on Android.</Text>
      )}
      {session ? (
        <>
          <BackgroundCallOption disabled={busy} />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            style={[styles.logout, busy && styles.busy]}
            onPress={() =>
              void select(async () => {
                await signOut(session.account.id);
                return true;
              })
            }
          >
            <Ionicons name="log-out-outline" size={20} color={colors.error} />
            <Text style={styles.logoutText}>Log out</Text>
          </Pressable>
        </>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    options: { gap: 8 },
    account: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      padding: 8,
      borderRadius: 12,
    },
    selected: { backgroundColor: colors.accentSoft },
    name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
    google: { padding: 12, backgroundColor: colors.action, borderRadius: 8, alignItems: 'center' },
    googleAlternative: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    googleText: { color: colors.onAction, fontWeight: '600' },
    busy: { opacity: 0.65 },
    description: { color: colors.secondary },
    logout: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8 },
    logoutText: { color: colors.error, fontWeight: '600' },
    error: { color: colors.error },
  }),
);
