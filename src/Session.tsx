import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { HttpError, refreshAccount, revokeAccountAccess, setApiSession, type AccountSession, type ApiSession } from './api';
import { backgroundCalls } from './calls/backgroundCalls';
import { loadAccounts, saveAccounts, type SavedAccounts } from './sessionStorage';
import type { Chat, ChatUser } from './types';

type SessionState = {
  session: { account: ChatUser } | null;
  accounts: ChatUser[];
  chats: Chat[] | undefined;
  setChats: Dispatch<SetStateAction<Chat[] | undefined>>;
  restoration: 'loading' | 'failed' | 'ready';
  retryRestore: () => void;
  updateAccount: (account: ChatUser) => Promise<void>;
  signIn: (session: AccountSession) => Promise<void>;
  switchAccount: (id: number) => Promise<void>;
  signOut: (id: number) => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);
const emptyAccounts: SavedAccounts = { activeId: null, accounts: [] };

function createAccountStore(onChange: (accounts: SavedAccounts, switched: boolean) => void) {
  let saved = emptyAccounts;
  let apiSession: ApiSession | null = null;
  let writes = Promise.resolve();

  function apply(next: SavedAccounts) {
    const switched = next.activeId !== saved.activeId;
    saved = next;
    const selected = next.accounts.find(item => item.account.id === next.activeId);
    if (switched) {
      apiSession = selected ? bindSession(selected) : null;
      setApiSession(apiSession);
    } else if (apiSession && selected) {
      apiSession.accessToken = selected.accessToken;
    }
    try {
      backgroundCalls?.configure(
        selected ? String(selected.account.id) : null, selected?.accessToken ?? null, selected?.refreshToken ?? null,
      );
    } catch {
      // The in-app call connection and the account still work if the service is unavailable.
    }
    onChange(next, switched);
  }

  function commit(update: (current: SavedAccounts) => SavedAccounts) {
    const write = writes.then(async () => {
      const next = update(saved);
      if (next === saved) return;
      await saveAccounts(next);
      apply(next);
    });
    // A failed disk write must not prevent a later retry.
    writes = write.catch(() => {});
    return write;
  }

  function bindSession(selected: AccountSession): ApiSession {
    let pending: Promise<string | null> | undefined;
    const binding: ApiSession = {
      accessToken: selected.accessToken,
      refresh(rejectedToken) {
        if (binding !== apiSession) return Promise.resolve(null);
        if (binding.accessToken !== rejectedToken) return Promise.resolve(binding.accessToken);
        if (pending) return pending;
        const entry = saved.accounts.find(item => item.account.id === selected.account.id);
        if (!entry) return Promise.resolve(null);
        pending = renew(entry).finally(() => { pending = undefined; });
        return pending;
      },
    };

    async function renew(entry: AccountSession) {
      let replacement: AccountSession | undefined;
      try {
        if (entry.refreshToken) replacement = await refreshAccount(entry.refreshToken, entry.account);
      } catch (error) {
        if (!(error instanceof HttpError) || ![401, 403].includes(error.status)) throw error;
      }

      await commit(current => {
        if (binding !== apiSession || !current.accounts.includes(entry)) return current;
        if (replacement) {
          const updated = { ...entry, accessToken: replacement.accessToken, refreshToken: replacement.refreshToken ?? entry.refreshToken };
          return { ...current, accounts: current.accounts.map(item => item === entry ? updated : item) };
        }
        return { activeId: null, accounts: current.accounts.filter(item => item !== entry) };
      });
      return binding === apiSession ? binding.accessToken : null;
    }

    return binding;
  }

  return {
    restore: apply,
    updateAccount: (account: ChatUser) => commit(current => ({
      ...current,
      accounts: current.accounts.map(entry => entry.account.id === account.id ?
        { ...entry, account: { ...entry.account, ...account } } : entry),
    })),
    signIn: (entry: AccountSession) => commit(current => ({
      activeId: entry.account.id,
      accounts: [entry, ...current.accounts.filter(item => item.account.id !== entry.account.id)],
    })),
    switchAccount: (id: number) => commit(current => {
      if (id === current.activeId) return current;
      if (!current.accounts.some(item => item.account.id === id)) throw new Error('This account is no longer saved.');
      return { ...current, activeId: id };
    }),
    async signOut(id: number) {
      let accessToken: string | undefined;
      await commit(current => {
        const account = current.accounts.find(item => item.account.id === id);
        if (!account) return current;
        accessToken = account.accessToken;
        return {
          activeId: current.activeId === id ? null : current.activeId,
          accounts: current.accounts.filter(item => item !== account),
        };
      });
      // Local logout also works when the server is unavailable.
      if (accessToken) void revokeAccountAccess(accessToken).catch(() => {});
    },
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState(emptyAccounts);
  const [chats, setChats] = useState<Chat[]>();
  const [restoration, setRestoration] = useState<SessionState['restoration']>('loading');
  const [attempt, setAttempt] = useState(0);
  const [store] = useState(() => createAccountStore((next, switched) => {
    if (switched) setChats(undefined);
    setSaved(next);
  }));

  useEffect(() => {
    let canceled = false;
    loadAccounts().then(data => {
      if (canceled) return;
      store.restore(data);
      setRestoration('ready');
    }).catch(() => {
      if (!canceled) setRestoration('failed');
    });
    return () => { canceled = true; };
  }, [attempt, store]);

  const activeAccount = saved.accounts.find(item => item.account.id === saved.activeId)?.account;
  const session = useMemo(() => activeAccount ? { account: activeAccount } : null, [activeAccount]);
  const accounts = useMemo(() => saved.accounts.map(item => item.account), [saved.accounts]);

  return (
    <SessionContext.Provider value={{
      session, accounts, chats, setChats, restoration,
      retryRestore: () => { setRestoration('loading'); setAttempt(value => value + 1); },
      updateAccount: store.updateAccount, signIn: store.signIn, switchAccount: store.switchAccount, signOut: store.signOut,
    }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is missing.');
  return value;
}
