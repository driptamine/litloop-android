import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

type CallAudio = {
  start(): boolean;
  setSpeaker(enabled: boolean): boolean;
  stop(): void;
};

export const callAudio = Platform.OS === 'android'
  ? requireOptionalNativeModule<CallAudio>('LitsearchCallAudio')
  : null;
