export const hnFeeds = {
  top: 'Top',
  new: 'New',
  best: 'Best',
  ask: 'Ask HN',
  show: 'Show HN',
} as const;

export type HnFeed = keyof typeof hnFeeds;
export type HnItem = {
  id: number;
  type: 'story' | 'comment' | 'job' | 'poll' | 'pollopt';
  title?: string;
  text?: string;
  by?: string;
  url?: string;
  time?: number;
  score?: number;
  descendants?: number;
  kids?: number[];
  parent?: number;
  dead?: boolean;
  deleted?: boolean;
};

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('https://hacker-news.firebaseio.com/v0' + path, { signal });
  if (!response.ok) throw new Error('Hacker News could not respond.');
  return response.json();
}

export const getHnStories = (feed: HnFeed, signal: AbortSignal) =>
  get<number[]>(`/${feed}stories.json`, signal);

export const getHnItem = (id: number, signal: AbortSignal) => get<HnItem | null>(`/item/${id}.json`, signal);

export function hnText(html: string, trim = true) {
  const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  const decoded = html
    .replace(/<\/?(?:p|br)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (raw, entity: string) => {
      if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? raw;
      const hex = entity[1]?.toLowerCase() === 'x';
      const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : raw;
    });
  return trim ? decoded.trim() : decoded;
}

export function hnSource(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url;
  } catch {
    /* Missing or malformed article URL. */
  }
}
