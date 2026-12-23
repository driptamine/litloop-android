import Ionicons from '@expo/vector-icons/Ionicons';

export function PlayGlyph({ playing, size, color }: { playing: boolean; size: number; color: string }) {
  return (
    <Ionicons
      name={playing ? 'pause' : 'play'}
      size={size}
      color={color}
      style={playing ? undefined : { transform: [{ translateX: size * 0.07 }] }}
    />
  );
}
