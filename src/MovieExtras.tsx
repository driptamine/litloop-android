import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, Text, View } from 'react-native';
import { getMovieDetails, type MovieDetails } from './api';
import { useAppTheme } from './AppTheme';

export function MovieExtras({ id, title, onImage }: { id: number; title: string; onImage: (uri: string) => void }) {
  const { colors } = useAppTheme();
  const [details, setDetails] = useState<MovieDetails>();
  const [photoCount, setPhotoCount] = useState(12);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [linkError, setLinkError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getMovieDetails(id, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetails(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [id, attempt]);
  function open(url: string) {
    setLinkError(false);
    void Linking.openURL(url).catch(() => setLinkError(true));
  }
  if (failed) return <Pressable accessibilityRole="button" onPress={() => { setFailed(false); setAttempt(value => value + 1); }} style={{ paddingVertical: 16 }}>
    <Text style={{ color: colors.accent }}>Could not load photos, trailers and rating. Retry</Text>
  </Pressable>;
  if (!details) return <ActivityIndicator accessibilityLabel="Loading movie extras" color={colors.accent} />;
  const trailers = [...details.trailers].sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official)));
  return <View style={{ gap: 16 }}>
    <Pressable accessibilityRole="link" accessibilityLabel={`IMDb rating ${details.imdb_rating ?? 'unavailable'}`} disabled={!details.imdb_id} onPress={() => open(`https://www.imdb.com/title/${details.imdb_id}/`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start' }}>
      <Text style={{ backgroundColor: '#f5c518', color: '#111', borderRadius: 4, paddingVertical: 4, paddingHorizontal: 7, fontWeight: '900' }}>IMDb</Text>
      <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>{typeof details.imdb_rating === 'number' ? `${details.imdb_rating.toFixed(1)} / 10` : 'No rating yet'}</Text>
    </Pressable>
    <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>Photos</Text>
    {details.images.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
      {details.images.slice(0, photoCount).map(uri => <Pressable key={uri} accessibilityRole="button" accessibilityLabel={`Open photo from ${title}`} onPress={() => onImage(uri)} style={{ width: '48.5%', aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surfaceMuted }}>
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} />
      </Pressable>)}
    </View> : <Text style={{ color: colors.secondary }}>No photos available.</Text>}
    {photoCount < details.images.length && <Pressable accessibilityRole="button" onPress={() => setPhotoCount(count => count + 12)} style={{ paddingVertical: 10 }}><Text style={{ color: colors.accent }}>More photos</Text></Pressable>}
    <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>Trailers</Text>
    {trailers.length ? trailers.map(trailer => <Pressable key={trailer.url} accessibilityRole="link" accessibilityLabel={`Watch ${trailer.title}`} onPress={() => open(trailer.url)} style={{ gap: 8 }}>
      <View style={{ aspectRatio: 16 / 9, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceMuted }}>
        <Image source={{ uri: trailer.thumbnail }} style={{ position: 'absolute', inset: 0, opacity: 0.7 }} />
        <Ionicons name="play-circle" color="#fff" size={60} />
      </View>
      <Text style={{ color: colors.text }}>{trailer.title}</Text>
    </Pressable>) : <Text style={{ color: colors.secondary }}>No trailers available.</Text>}
    {linkError && <Text accessibilityRole="alert" style={{ color: colors.error }}>Could not open this link. Try again.</Text>}
  </View>;
}
