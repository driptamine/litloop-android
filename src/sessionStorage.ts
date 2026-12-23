import { Platform } from 'react-native';
import type { AccountSession } from './api';

export type SavedAccounts = {
  activeId: number | null;
  accounts: AccountSession[];
};

const storageKey = 'litsearch.accounts.v1';

export async function loadAccounts(): Promise<SavedAccounts> {
  if (Platform.OS === 'web') return { activeId: null, accounts: [] };

  const { getItemAsync } = await import('expo-secure-store');
  const value = await getItemAsync(storageKey);
  if (!value) return { activeId: null, accounts: [] };

  const stored = JSON.parse(value) as SavedAccounts;
  const accounts = stored.accounts.filter(item => Number.isSafeInteger(item?.account?.id) &&
    item.account.id > 0 && typeof item.accessToken === 'string' && item.accessToken.length > 0);
  const activeId = accounts.some(item => item.account.id === stored.activeId) ? stored.activeId : null;
  return { activeId, accounts };
}

export async function saveAccounts(accounts: SavedAccounts) {
  if (Platform.OS === 'web') return;

  const { setItemAsync } = await import('expo-secure-store');
  await setItemAsync(storageKey, JSON.stringify(accounts));
}
