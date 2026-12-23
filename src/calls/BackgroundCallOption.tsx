import { useEffect, useState } from 'react';
import {
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { themedStyles, useAppTheme } from '../AppTheme';
import { backgroundCalls, type NotificationIssue } from './backgroundCalls';

const notificationMessages: Record<NotificationIssue, string> = {
  permission: 'Allow notifications for LitLoop in Android settings.',
  blocked: 'The Incoming calls notification category is turned off.',
  silent: 'Set Incoming calls to Alert and allow pop-ups in Android settings.',
  dnd: 'Do Not Disturb is enabled. Allow LitLoop in its exceptions to hear incoming calls.',
};

export function BackgroundCallOption({ disabled }: { disabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useAppTheme();
  const [enabled, setEnabled] = useState(() => backgroundCalls?.isEnabled() ?? false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fullScreenAllowed, setFullScreenAllowed] = useState(
    () => backgroundCalls?.fullScreenAllowed?.() ?? true,
  );
  const [issue, setIssue] = useState(() =>
    backgroundCalls?.isEnabled() ? (backgroundCalls.notificationIssue?.() ?? null) : null,
  );

  useEffect(() => {
    if (!backgroundCalls) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const optedIn = backgroundCalls?.isEnabled() ?? false;
      setEnabled(optedIn);
      setFullScreenAllowed(backgroundCalls?.fullScreenAllowed?.() ?? true);
      setIssue((previous) => (previous || optedIn ? (backgroundCalls?.notificationIssue?.() ?? null) : null));
    });
    return () => subscription.remove();
  }, []);

  if (!backgroundCalls) return null;

  async function toggle(next: boolean) {
    setPending(true);
    setError('');
    try {
      if (next && Number(Platform.Version) >= 33) {
        const permission = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
          setIssue('permission');
          return;
        }
      }
      const running = backgroundCalls?.setEnabled(next) ?? false;
      setEnabled(running);
      const notificationIssue = next ? (backgroundCalls?.notificationIssue?.() ?? null) : null;
      setIssue(notificationIssue);
      if (next && !running && !notificationIssue) setError('Could not enable background calls. Try again.');
    } catch {
      setError('Could not change background calls. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <View style={styles.labels}>
          <Text style={styles.title}>Background calls</Text>
          <Text style={styles.detail}>Show incoming call notifications while using other apps.</Text>
        </View>
        <Switch
          accessibilityLabel="Background calls"
          disabled={disabled || pending}
          value={enabled && issue !== 'permission'}
          trackColor={{ true: colors.action }}
          onValueChange={(next) => void toggle(next)}
        />
      </View>
      {enabled &&
        issue !== 'permission' &&
        Number(Platform.Version) >= 26 &&
        backgroundCalls.openListenerSettings && (
          <Pressable
            accessibilityRole="button"
            style={styles.settings}
            onPress={() => backgroundCalls?.openListenerSettings?.()}
          >
            <Text style={styles.settingsLabel}>Hide the background service notification</Text>
            <Text style={styles.detail}>
              In Android settings, turn off the Background calls category and keep Incoming calls enabled.
            </Text>
          </Pressable>
        )}
      {enabled && !fullScreenAllowed ? (
        <Pressable
          accessibilityRole="button"
          style={styles.settings}
          onPress={() => backgroundCalls?.openFullScreenSettings?.()}
        >
          <Text style={styles.settingsLabel}>Allow incoming call screen</Text>
        </Pressable>
      ) : null}
      {issue ? (
        <>
          <Text accessibilityRole="alert" style={styles.error}>
            {notificationMessages[issue]}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.settings}
            onPress={() => {
              try {
                backgroundCalls?.openNotificationSettings?.();
              } catch {
                setError('Open the notification settings for LitLoop from Android settings.');
              }
            }}
          >
            <Text style={styles.settingsLabel}>Open notification settings</Text>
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
    container: { paddingHorizontal: 8, paddingVertical: 4 },
    row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
    labels: { flex: 1, gap: 2 },
    title: { color: colors.text, fontWeight: '600' },
    detail: { color: colors.secondary, fontSize: 12 },
    error: { color: colors.error, marginTop: 4 },
    settings: { minHeight: 44, justifyContent: 'center' },
    settingsLabel: { color: colors.accent, fontWeight: '600' },
  }),
);
