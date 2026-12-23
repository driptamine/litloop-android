import { useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { NativeModule, requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

type CallAnswer = { accountId: string; callId: number };
export type NotificationIssue = 'permission' | 'blocked' | 'silent' | 'dnd';

declare class BackgroundCalls extends NativeModule<{ onAnswer: () => void }> {
  startActiveCall?(caller: string, video: boolean): Promise<void>;
  stopActiveCall?(): Promise<void>;
  configure(accountId: string | null, accessToken: string | null, refreshToken: string | null): void;
  isEnabled(): boolean;
  notificationIssue?(): NotificationIssue | null;
  openListenerSettings?(): void;
  openNotificationSettings?(): void;
  fullScreenAllowed?(): boolean;
  openFullScreenSettings?(): void;
  setEnabled(enabled: boolean): boolean;
  dismiss(callId: number): void;
  takeAnswer(): CallAnswer | null;
}

export const backgroundCalls =
  Platform.OS === 'android' ? requireOptionalNativeModule<BackgroundCalls>('LitsearchBackgroundCalls') : null;

let requesting = false;
export function useBackgroundDefaults() {
  useEffect(() => {
    const service = backgroundCalls;
    if (!service || requesting || !service.isEnabled() || Number(Platform.Version) < 33) return;
    requesting = true;
    async function start() {
      const key = 'calls.requested.v1';
      if (await SecureStore.getItemAsync(key)) return;
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      const granted =
        (await PermissionsAndroid.check(permission)) ||
        (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
      await SecureStore.setItemAsync(key, '1');
      if (granted && service?.isEnabled()) service.setEnabled(true);
    }
    void start().catch(() => {
      requesting = false;
    });
  }, []);
}
