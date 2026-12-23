import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import { Alert, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useSession } from './Session';

type Marks = { saved: number[]; disliked: number[] };
const empty: Marks = { saved: [], disliked: [] };
const Context = createContext<(Marks & { toggle: (kind: keyof Marks, id: number) => void }) | null>(null);
export function useMarks() {
  return useContext(Context)!;
}

export function MarksProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const key = 'litsearch.marks.' + session?.account.id;
  const [marks, set] = useState<Marks>();
  useEffect(() => {
    if (!session) return;
    async function read() {
      const raw = Platform.OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
      set(raw ? JSON.parse(raw) : empty);
    }
    void read().catch(() => Alert.alert('Could not load bookmarks.'));
  }, [key, session]);
  function toggle(kind: keyof Marks, id: number) {
    if (!marks) return;
    const list = marks[kind];
    const next = {
      ...marks,
      [kind]: list.includes(id) ? list.filter((value) => value !== id) : [id, ...list],
    };
    set(next);
    try {
      if (Platform.OS === 'web') localStorage.setItem(key, JSON.stringify(next));
      else SecureStore.setItem(key, JSON.stringify(next));
    } catch {
      set(marks);
      Alert.alert('Could not save changes.');
    }
  }
  return <Context.Provider value={{ ...(marks ?? empty), toggle }}>{children}</Context.Provider>;
}
