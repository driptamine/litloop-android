import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { getLikedTracks, toggleLibraryTrack } from './api';
import { useAppTheme } from './AppTheme';
import { readMedia, type MediaItem } from './media';
import { useSession } from './Session';

type Library = {
  tracks: MediaItem[];
  ready: boolean;
  failed: boolean;
  pending: number[];
  retry: () => void;
  save: (item: MediaItem, wanted: boolean) => Promise<void>;
};
const Context = createContext<Library | null>(null);
export const useTrackLibrary = () => useContext(Context)!;

export function TrackLibraryProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  return (
    <LibrarySession key={session?.account.id ?? 'guest'} signedIn={!!session}>
      {children}
    </LibrarySession>
  );
}

function LibrarySession({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const [tracks, setTracks] = useState<MediaItem[]>([]);
  const [ready, setReady] = useState(!signedIn);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<number[]>([]);
  const inFlight = useRef(new Set<number>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    getLikedTracks(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const items = result.tracks.flatMap((raw) => {
          const entry = raw as { pk?: number; id?: number | string };
          const id = Number(entry?.pk ?? entry?.id);
          const item = readMedia(raw, String(id), 'track');
          return Number.isSafeInteger(id) && id > 0 && item ? [item] : [];
        });
        setTracks(items);
        setReady(true);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [signedIn, attempt]);

  async function save(item: MediaItem, wanted: boolean) {
    const id = item.trackId;
    if (!signedIn || !ready || !id || inFlight.current.has(id)) return;
    if (tracks.some((track) => track.trackId === id) === wanted) return;
    inFlight.current.add(id);
    setPending([...inFlight.current]);
    try {
      const result = await toggleLibraryTrack(id);
      if (!alive.current) return;
      setTracks((current) =>
        result.liked
          ? [{ ...item, id: String(id) }, ...current.filter((track) => track.trackId !== id)]
          : current.filter((track) => track.trackId !== id),
      );
    } finally {
      inFlight.current.delete(id);
      if (alive.current) setPending([...inFlight.current]);
    }
  }
  return (
    <Context.Provider
      value={{ tracks, ready, failed, pending, save, retry: () => setAttempt((value) => value + 1) }}
    >
      {children}
    </Context.Provider>
  );
}

export function TrackLibraryButton({
  item,
  heart = false,
  onSignIn,
}: {
  item: MediaItem;
  heart?: boolean;
  onSignIn?: () => void;
}) {
  const library = useTrackLibrary();
  const { session } = useSession();
  const { colors } = useAppTheme();
  const [failed, setFailed] = useState(false);
  if (!item.trackId || item.voice) return null;
  const saved = library.tracks.some((track) => track.trackId === item.trackId);
  const pending = library.pending.includes(item.trackId);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          saved ? (heart ? 'Remove from My Music' : 'Added to My Music') : 'Add to My Music'
        }
        accessibilityState={{ selected: saved, busy: pending }}
        disabled={!!session && (pending || (!library.ready && !library.failed))}
        onPress={(event) => {
          event.stopPropagation();
          if (!session) {
            onSignIn?.();
            router.navigate('/profile');
            return;
          }
          if (library.failed && !library.ready) {
            library.retry();
            return;
          }
          setFailed(false);
          void library.save(item, heart ? !saved : true).catch(() => setFailed(true));
        }}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        {pending ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <Ionicons
            name={heart ? (saved ? 'heart' : 'heart-outline') : saved ? 'checkmark' : 'add'}
            size={heart ? 25 : 24}
            color={saved ? colors.accent : colors.text}
          />
        )}
      </Pressable>
      {failed && (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 10 }}>
          Retry
        </Text>
      )}
    </View>
  );
}
