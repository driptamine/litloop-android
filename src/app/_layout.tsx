import { SafeAreaView } from 'react-native-safe-area-context';
import { Navigation } from '../Navigation';
import { MusicProvider } from '../Music';
import { MarksProvider } from '../Marks';
import { useBackgroundDefaults, useCallPushRegistration } from '../calls/backgroundCalls';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { KeyboardAvoidingView, ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';
import { AppThemeProvider, useAppTheme } from '../AppTheme';
import { CallProvider } from '../calls/CallContext';
import { palettes, type ThemeMode } from '../palette';
import { SessionProvider, useSession } from '../Session';

function createNavigationTheme(mode: ThemeMode) {
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const colors = palettes[mode];

  return {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
      notification: colors.action,
    },
  };
}

const navigationThemes = { light: createNavigationTheme('light'), dark: createNavigationTheme('dark') };

function RootStack() {
  useBackgroundDefaults();
  const { session, restoration, retryRestore } = useSession();
  useCallPushRegistration(session?.account.id);
  const { mode, colors } = useAppTheme();

  return (
    <ThemeProvider value={navigationThemes[mode]}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <NavigationBar style={mode === 'dark' ? 'light' : 'dark'} />
      {restoration !== 'ready' ? (
        <View style={[styles.restoring, { backgroundColor: colors.background }]}>
          {restoration === 'loading' ? (
            <ActivityIndicator color={colors.accent} accessibilityLabel="Restoring session" />
          ) : (
            <>
              <Text accessibilityRole="alert" style={{ color: colors.text }}>
                Could not restore saved accounts.
              </Text>
              <Button title="Try again" color={colors.action} onPress={retryRestore} />
            </>
          )}
        </View>
      ) : (
        <CallProvider key={session?.account.id ?? 'guest'}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
              <MarksProvider>
                <MusicProvider>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: colors.background },
                    }}
                  >
                    <Stack.Screen name="index" />
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="movies/[movieId]" />
                    <Stack.Screen name="[username]" />
                    <Stack.Protected guard={session !== null}>
                      <Stack.Screen name="chat/[chatId]/index" />
                      <Stack.Screen name="chat/[chatId]/attachments" />
                      <Stack.Screen name="compose" />
                      <Stack.Screen name="settings/index" />
                      <Stack.Screen name="settings/account" />
                      <Stack.Screen name="settings/appearance" />
                      <Stack.Screen name="settings/storage" />
                    </Stack.Protected>
                    <Stack.Screen name="post/[id]" />
                    <Stack.Screen name="meme/[id]" />
                    <Stack.Screen name="hn/index" />
                    <Stack.Screen name="hn/[id]" />
                    <Stack.Screen name="comments/[id]" />
                    <Stack.Screen name="bookmarks" />
                  </Stack>
                </MusicProvider>
              </MarksProvider>
              <Navigation />
            </SafeAreaView>
          </KeyboardAvoidingView>
        </CallProvider>
      )}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <SessionProvider>
        <RootStack />
      </SessionProvider>
    </AppThemeProvider>
  );
}

const styles = StyleSheet.create({
  restoring: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 16 },
});
