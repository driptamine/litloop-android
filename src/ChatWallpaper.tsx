import { Directory, File, Paths } from 'expo-file-system';
import { Image, Platform, StyleSheet, View } from 'react-native';

export const wallpapers = [
  { id: 'default', label: 'Default', base: '', mark: '' },
  { id: 'dusk', label: 'Dusk', base: '#2a2340', mark: '#4e3a65' },
  { id: 'ocean', label: 'Ocean', base: '#12313b', mark: '#1e5060' },
  { id: 'sand', label: 'Sand', base: '#ddc8a7', mark: '#c6a57d' },
] as const;

export type Wallpaper = (typeof wallpapers)[number]['id'] | `custom-${number}.jpg`;
const stock = (value: string) => wallpapers.find((item) => item.id === value);
function storage() {
  return new Directory(Paths.document, 'chat-wallpapers');
}

export function readWallpaper(): Wallpaper {
  try {
    if (Platform.OS === 'web') return stock(localStorage.getItem('litloop-wallpaper') ?? '')?.id ?? 'default';
    const setting = new File(storage(), 'selected.txt');
    const value = setting.exists ? setting.textSync().trim() : '';
    if (/^custom-\d+\.jpg$/.test(value) && new File(storage(), value).exists) return value as Wallpaper;
    return stock(value)?.id ?? 'default';
  } catch {
    return 'default';
  }
}

export function saveWallpaper(choice: Wallpaper, source?: string) {
  if (Platform.OS === 'web') {
    localStorage.setItem('litloop-wallpaper', choice);
    return;
  }
  const dir = storage();
  dir.create({ intermediates: true, idempotent: true });
  if (source) new File(source).copy(new File(dir, choice));
  const setting = new File(dir, 'selected.txt');
  if (!setting.exists) setting.create();
  setting.writeSync(choice);
  for (const file of dir.list()) {
    if (file instanceof File && /^custom-\d+\.jpg$/.test(file.name) && file.name !== choice) file.delete();
  }
}

export function ChatWallpaper({ choice, background }: { choice: Wallpaper; background: string }) {
  const preset = stock(choice);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: preset?.base || background, overflow: 'hidden' }]}
    >
      {preset && preset.id !== 'default' && (
        <>
          <View style={[styles.orb, { backgroundColor: preset.mark, top: '-18%', right: '-20%' }]} />
          <View style={[styles.orb, { backgroundColor: preset.mark, bottom: '-16%', left: '-24%' }]} />
        </>
      )}
      {!preset && Platform.OS !== 'web' && (
        <Image
          source={{ uri: new File(storage(), choice).uri }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  orb: { position: 'absolute', width: '82%', aspectRatio: 1, borderRadius: 400, opacity: 0.65 },
});
