import { File, Paths } from 'expo-file-system';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { palettes, type Palette, type ThemeMode } from './palette';

const preferenceKey = 'litsearch-theme';

function readMode(): ThemeMode {
  try {
    if (Platform.OS === 'web') {
      return localStorage.getItem(preferenceKey) === 'light' ? 'light' : 'dark';
    }
    const file = new File(Paths.document, `${preferenceKey}.txt`);
    return file.exists && file.textSync() === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function saveMode(mode: ThemeMode) {
  try {
    if (Platform.OS === 'web') {
      localStorage.setItem(preferenceKey, mode);
      return;
    }
    const file = new File(Paths.document, `${preferenceKey}.txt`);
    if (!file.exists) file.create();
    file.writeSync(mode);
  } catch {
    // The selected theme still applies if local storage is unavailable.
  }
}

const ThemeContext = createContext<{ mode: ThemeMode; colors: Palette; toggleTheme: () => void } | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState(readMode);
  useEffect(() => saveMode(mode), [mode]);

  function toggleTheme() {
    setMode(current => current === 'dark' ? 'light' : 'dark');
  }

  return <ThemeContext.Provider value={{ mode, colors: palettes[mode], toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('AppThemeProvider is missing.');
  return theme;
}

export function themedStyles<Styles>(create: (colors: Palette) => Styles) {
  const styles = { light: create(palettes.light), dark: create(palettes.dark) };
  return function useThemedStyles() {
    return styles[useAppTheme().mode];
  };
}
