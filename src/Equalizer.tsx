import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

function Bar({ playing, index }: { playing: boolean; index: number }) {
  const [height] = useState(() => new Animated.Value(0.25 + index * 0.12));
  useEffect(() => {
    if (!playing) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(height, { toValue: 1 - index * 0.08, duration: 260 + index * 85, useNativeDriver: true, isInteraction: false }),
      Animated.timing(height, { toValue: 0.22 + index * 0.08, duration: 330 - index * 45, useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => { animation.stop(); };
  }, [height, index, playing]);
  return <Animated.View style={{ width: 3, height: 20, borderRadius: 2, backgroundColor: '#fff', transform: [{ scaleY: height }] }} />;
}

export function Equalizer({ playing }: { playing: boolean }) {
  return <View accessible accessibilityLabel={playing ? 'Playing' : 'Paused'} style={{ flexDirection: 'row', gap: 3, alignItems: 'center', height: 24 }}>
    {[0, 1, 2, 3].map(index => <Bar key={index} index={index} playing={playing} />)}
  </View>;
}
