import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomOverlayHeight, Navigation } from '../Navigation';
import { BottomMiniPlayer, MusicProvider } from '../Music';
import { ScreenTopInset } from '../ScreenTopInset';
import { MarksProvider } from '../Marks';
import { MovieBookmarksProvider } from '../MovieBookmarks';
import { TrackLibraryProvider } from '../TrackLibrary';
import { useBackgroundDefaults, useCallPushRegistration } from '../calls/backgroundCalls';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  ActivityIndicator,
  Button,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppThemeProvider, useAppTheme } from '../AppTheme';
import { CallProvider } from '../calls/CallContext';
import { palettes, type ThemeMode } from '../palette';
import { SessionProvider, useSession } from '../Session';
import { useChatSync } from '../useChatSync';
import { UpdatePrompt } from '../UpdatePrompt';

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
  useChatSync();
  const { session, restoration, retryRestore } = useSession();
  useCallPushRegistration(session?.account.id);
  const { mode, colors } = useAppTheme();
  const path = usePathname();
  const { top, bottom } = useSafeAreaInsets();
  const [dockHeight, setDockHeight] = useState(0);
  const overlay = Platform.OS === 'android';
  const scrollsBehindDock = ['/feed', '/fyp', '/chat', '/music', '/profile', '/my-music', '/movies'].includes(path) || path.startsWith('/movies/') || path.startsWith('/search/');

  return (
    <ThemeProvider value={navigationThemes[mode]}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <NavigationBar style={mode === 'dark' ? 'light' : 'dark'} />
      <UpdatePrompt />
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
            <SafeAreaView
              edges={overlay ? [] : ['top', 'bottom']}
              style={{ flex: 1, backgroundColor: overlay ? 'transparent' : colors.background }}
            >
              <MarksProvider>
                <MovieBookmarksProvider>
                  <TrackLibraryProvider>
                    <MusicProvider>
                      <BottomOverlayHeight.Provider
                        value={overlay && scrollsBehindDock ? Math.max(bottom, dockHeight) : 0}
                      >
                        <ScreenTopInset.Provider value={overlay ? top : 0}>
                          <Stack
                            screenOptions={{
                              headerShown: false,
                              ...(overlay
                                ? {
                                    statusBarColor: 'transparent',
                                    statusBarTranslucent: true,
                                    navigationBarColor: 'transparent',
                                    navigationBarTranslucent: true,
                                  }
                                : {}),
                              contentStyle: {
                                backgroundColor: colors.background,
                                paddingBottom:
                                  overlay && !scrollsBehindDock ? Math.max(bottom, dockHeight) : 0,
                              },
                            }}
                          >
                            <Stack.Screen name="index" />
                            <Stack.Screen name="(tabs)" />
                            <Stack.Screen name="movies/index" />
                            <Stack.Screen name="search/movies" />
                            <Stack.Screen name="search/chats" />
                            <Stack.Screen name="movies/[movieId]" />
                            <Stack.Screen name="[username]" />
                            <Stack.Protected guard={session !== null}>
                              <Stack.Screen name="chat/[chatId]/index" />
                              <Stack.Screen name="chat/[chatId]/attachments" />
                              <Stack.Screen name="compose" />
                              <Stack.Screen name="my-music" />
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
                        </ScreenTopInset.Provider>
                      </BottomOverlayHeight.Provider>
                      <View
                        pointerEvents="box-none"
                        style={overlay ? [styles.dock, { paddingBottom: bottom }] : undefined}
                        onLayout={
                          overlay ? (event) => setDockHeight(event.nativeEvent.layout.height) : undefined
                        }
                      >
                        <BottomMiniPlayer />
                        <Navigation />
                      </View>
                    </MusicProvider>
                  </TrackLibraryProvider>
                </MovieBookmarksProvider>
              </MarksProvider>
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
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1 },
});
