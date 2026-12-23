import { lazy, Suspense } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

const RTCVideo = lazy(() => import('react-native-webrtc').then(module => ({ default: module.RTCView })));

export function CallStream({ stream, local, audioOnly, style }: {
  stream: MediaStream; local?: boolean; audioOnly?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const nativeStream = stream as MediaStream & { toURL?: () => string };
  if (audioOnly || !nativeStream.toURL) return null;

  return (
    <Suspense fallback={null}>
      <RTCVideo streamURL={nativeStream.toURL()} style={style} mirror={local} objectFit="cover" zOrder={local ? 1 : 0} />
    </Suspense>
  );
}
