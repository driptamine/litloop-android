import Ionicons from '@expo/vector-icons/Ionicons';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { newerApk, type ApkRelease } from './apkRelease';

const DISMISSED = 'apk-update.dismissed.v1';
export function UpdatePrompt() {
  const { colors } = useAppTheme();
  const [release, setRelease] = useState<ApkRelease>();
  const [error, setError] = useState(false);
  const dismissed = useRef(0);
  useEffect(() => {
    const installed = Number(Application.nativeBuildVersion);
    if (Platform.OS !== 'android' || !Number.isSafeInteger(installed) || installed < 1 || __DEV__) return;
    const lifetime = new AbortController();
    let checking = false;
    let lastCheck = 0;
    async function check() {
      if (checking || lifetime.signal.aborted || Date.now() - lastCheck < 15 * 60_000) return;
      checking = true;
      lastCheck = Date.now();
      const request = new AbortController();
      const stop = () => request.abort();
      lifetime.signal.addEventListener('abort', stop);
      const timeout = setTimeout(stop, 10_000);
      try {
        const saved = Number(await SecureStore.getItemAsync(DISMISSED));
        if (Number.isSafeInteger(saved)) dismissed.current = Math.max(dismissed.current, saved);
        const response = await fetch(`https://litloop.org/download/latest.json?check=${Date.now()}`, { signal: request.signal, cache: 'no-store' });
        if (!response.ok) return;
        const candidate = newerApk(await response.json(), installed, dismissed.current);
        if (candidate && !lifetime.signal.aborted) setRelease(candidate);
      } catch { /* An offline check never interrupts the app. */ }
      finally { clearTimeout(timeout); lifetime.signal.removeEventListener('abort', stop); checking = false; }
    }
    void check();
    const foreground = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') void check(); }, 15 * 60_000);
    return () => { lifetime.abort(); foreground.remove(); clearInterval(timer); };
  }, []);
  function close() {
    if (release) {
      dismissed.current = release.build;
      void SecureStore.setItemAsync(DISMISSED, String(release.build)).catch(() => {});
    }
    setRelease(undefined);
    setError(false);
  }
  if (!release) return null;
  return <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={close}>
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#00000088' }}>
      <View accessibilityViewIsModal style={{ borderRadius: 24, backgroundColor: colors.surface, padding: 24, gap: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close update popup" onPress={close} style={{ position: 'absolute', top: 8, right: 8, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>
          <Ionicons name="close" size={24} color={colors.secondary} />
        </Pressable>
        <Ionicons name="download-outline" size={32} color={colors.accent} />
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 22, paddingRight: 28 }}>Update available</Text>
        <Text style={{ color: colors.secondary, fontSize: 16 }}>A new version of LitLoop is available.</Text>
        {error && <Text accessibilityRole="alert" style={{ color: colors.error }}>Could not open the download. Try again.</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel="Update" onPress={() => { void Linking.openURL(release.url).then(close).catch(() => setError(true)); }} style={{ minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.action }}>
          <Text style={{ color: colors.onAction, fontWeight: '700', fontSize: 16 }}>Update</Text>
        </Pressable>
      </View>
    </View>
  </Modal>;
}
