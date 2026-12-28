import { useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { NativeModule, requireOptionalNativeModule } from 'expo';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { registerCallPushDevice } from '../api';

type CallAnswer = { accountId: string; callId: number };
export type NotificationIssue = 'permission' | 'blocked' | 'silent' | 'dnd';

declare class BackgroundCalls extends NativeModule<{ onAnswer: () => void }> {
  startActiveCall?(caller: string, video: boolean): Promise<void>;
  stopActiveCall?(): Promise<void>;
  getPushToken?(): Promise<string | null>;
  setActiveChat?(chatId: number | null): void;
  setPushReady?(accountId: string, ready: boolean): void;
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
    if (!service || requesting || Number(Platform.Version) < 33) return;
    requesting = true;
    async function start() {
      const key = 'notifications.requested.v2';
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

export function useCallPushRegistration(accountId?: number) {
  useEffect(() => {
    const service = backgroundCalls;
    if (accountId === undefined || !service?.getPushToken || !service.setPushReady) return;
    const controller = new AbortController();
    let working = false;
    async function register() {
      if (working || controller.signal.aborted) return;
      working = true;
      try {
        const token = await service?.getPushToken?.();
        if (controller.signal.aborted) return;
        const ready = token ? await registerCallPushDevice(token, controller.signal) : false;
        if (!controller.signal.aborted) service?.setPushReady?.(String(accountId), ready);
      } catch {
        // A network outage doesn't remove a previously registered push binding.
      } finally {
        working = false;
      }
    }
    void register();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void register();
    });
    const retry = setInterval(() => {
      if (AppState.currentState === 'active') void register();
    }, 60_000);
    return () => {
      controller.abort();
      clearInterval(retry);
      subscription.remove();
    };
  }, [accountId]);
}
