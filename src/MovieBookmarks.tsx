import Ionicons from '@expo/vector-icons/Ionicons';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import type { FypMovie } from './api';
import { useAppTheme } from './AppTheme';
import { useSession } from './Session';

const Context = createContext<{ movies: FypMovie[]; toggle: (movie: FypMovie) => void } | null>(null);
export const useMovieBookmarks = () => useContext(Context)!;

function load(key: string): FypMovie[] {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') raw = localStorage.getItem(key);
    else {
      const file = new File(Paths.document, key + '.json');
      raw = file.exists ? file.textSync() : null;
    }
    const items: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(items)
      ? items.filter(
          (item) => Number.isSafeInteger(item?.id) && item.id > 0 && typeof item.title === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

export function MovieBookmarksProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const key = 'litloop-movie-bookmarks-' + (session?.account.id ?? 'guest');
  return (
    <SavedMovies key={key} storageKey={key}>
      {children}
    </SavedMovies>
  );
}
function SavedMovies({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [movies, setMovies] = useState(() => load(storageKey));
  function toggle(movie: FypMovie) {
    const next = movies.some((item) => item.id === movie.id)
      ? movies.filter((item) => item.id !== movie.id)
      : [
          { id: movie.id, title: movie.title, poster: movie.poster, description: movie.description },
          ...movies,
        ];
    if (Platform.OS === 'web') localStorage.setItem(storageKey, JSON.stringify(next));
    else {
      const file = new File(Paths.document, storageKey + '.json');
      if (!file.exists) file.create();
      file.writeSync(JSON.stringify(next));
    }
    setMovies(next);
  }
  return <Context.Provider value={{ movies, toggle }}>{children}</Context.Provider>;
}

export function MovieBookmark({ movie, overlay = false }: { movie: FypMovie; overlay?: boolean }) {
  const { movies, toggle } = useMovieBookmarks();
  const { session } = useSession();
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(false);
  const saved = movies.some((item) => item.id === movie.id);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? `Remove ${movie.title} bookmark` : `Bookmark ${movie.title}`}
        accessibilityState={{ selected: saved }}
        onPress={(event) => {
          event.stopPropagation();
          if (!session) {
            router.navigate('/profile');
            return;
          }
          try {
            toggle(movie);
            setFailed(false);
          } catch {
            setFailed(true);
          }
        }}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons
          name={saved ? 'bookmark' : 'bookmark-outline'}
          color={saved ? colors.accent : overlay ? '#fff' : colors.text}
          size={23}
        />
      </Pressable>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 10 }}>
          Could not save.
        </Text>
      )}
    </View>
  );
}
