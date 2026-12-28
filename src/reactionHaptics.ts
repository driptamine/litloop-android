import { selectionAsync } from 'expo-haptics';

export function reactionHaptics() {
  void selectionAsync().catch(() => {});
}
