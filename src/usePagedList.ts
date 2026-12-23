import { useCallback, useEffect, useRef, useState } from 'react';

type Page<T> = { items: T[]; next: number | null };

export function usePagedList<T extends { id: number | string }>(getPage: (page: number, signal: AbortSignal) => Promise<Page<T>>) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const active = useRef<AbortController | null>(null);

  const load = useCallback((page: number) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;

    getPage(page, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setItems(previous => {
          if (page === 1) return result.items;
          const byId = new Map(previous.map(item => [item.id, item]));
          for (const item of result.items) byId.set(item.id, item);
          return [...byId.values()];
        });
        setNext(result.next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedPage(page);
      })
      .finally(() => {
        if (active.current === controller) {
          active.current = null;
          setLoading(false);
          setRefreshing(false);
        }
      });
  }, [getPage]);

  useEffect(() => {
    void load(1);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  function start(page: number, refresh = false) {
    if (active.current) return;
    setLoading(true);
    setRefreshing(refresh);
    setFailedPage(null);
    void load(page);
  }

  return {
    items, setItems, loading, refreshing, failedPage, hasMore: next !== null,
    refresh: () => start(1, true),
    retry: () => { if (failedPage !== null) start(failedPage); },
    loadMore: () => { if (next !== null && failedPage === null) start(next); },
  };
}
