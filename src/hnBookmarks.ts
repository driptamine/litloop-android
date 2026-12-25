import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

type Bookmark = { id: number; title: string };
const key = 'litloop-hacker-news-bookmarks';
const file = () => new File(Paths.document, key + '.json');
const listeners = new Set<() => void>();
function read(): Bookmark[] {
  try {
    const source =
      Platform.OS === 'web' ? localStorage.getItem(key) : file().exists ? file().textSync() : null;
    const raw: unknown = source ? JSON.parse(source) : [];
    return Array.isArray(raw)
      ? raw.filter((item) => item && Number.isSafeInteger(item.id) && typeof item.title === 'string')
      : [];
  } catch {
    return [];
  }
}
let bookmarks: Bookmark[] = [];
let hydrated = false;
function hydrate() {
  if (hydrated) return;
  hydrated = true;
  bookmarks = read();
  listeners.forEach((listener) => listener());
}
const subscribe = (change: () => void) => {
  listeners.add(change);
  return () => {
    listeners.delete(change);
  };
};
const snapshot = () => bookmarks;
export function useHnBookmarks() {
  useEffect(hydrate, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function toggleHnBookmark(id: number, title: string) {
  hydrate();
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid Hacker News item');
  const next = bookmarks.some((item) => item.id === id)
    ? bookmarks.filter((item) => item.id !== id)
    : [{ id, title }, ...bookmarks];
  if (Platform.OS === 'web') localStorage.setItem(key, JSON.stringify(next));
  else {
    const target = file();
    if (!target.exists) target.create();
    target.writeSync(JSON.stringify(next));
  }
  bookmarks = next;
  listeners.forEach((listener) => listener());
}
