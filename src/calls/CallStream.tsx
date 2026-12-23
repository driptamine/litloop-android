import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '../AppTheme';

export type CallStreamProps = { stream: MediaStream; local?: boolean; audioOnly?: boolean; style?: StyleProp<ViewStyle> };

export function CallStream({ stream, local, audioOnly, style }: CallStreamProps) {
  const element = useRef<HTMLMediaElement>(null);
  const [blocked, setBlocked] = useState(false);
  const { colors } = useAppTheme();

  useEffect(() => {
    const current = element.current;
    if (!current) return;
    let active = true;
    current.srcObject = stream;
    current.play().catch(() => { if (active) setBlocked(true); });
    return () => {
      active = false;
      current.pause();
      current.srcObject = null;
    };
  }, [stream]);

  return (
    <View style={style}>
      {audioOnly ? (
        <audio autoPlay ref={node => { element.current = node; }} />
      ) : (
        <video autoPlay muted={local} playsInline ref={node => { element.current = node; }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', transform: local ? 'scaleX(-1)' : undefined }} />
      )}
      {blocked && !local ? (
        <Pressable accessibilityRole="button" style={styles.play} onPress={() => {
          element.current?.play().then(() => setBlocked(false)).catch(() => {});
        }}>
          <Text style={{ color: colors.accent }}>Enable call audio</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  play: { alignSelf: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 },
});
