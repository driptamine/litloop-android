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

type SearchHit = {
  objectID: string;
  title: string | null;
  url: string | null;
  author: string;
  points: number | null;
  num_comments: number | null;
  created_at_i: number;
};

export async function searchHnStories(query: string, feed: HnFeed, page: number, signal: AbortSignal) {
  const tags = feed === 'ask' ? 'story,ask_hn' : feed === 'show' ? 'story,show_hn' : 'story';
  const params = new URLSearchParams({ query, tags, page: String(page - 1), hitsPerPage: '18' });
  const endpoint = feed === 'new' ? 'search_by_date' : 'search';
  const response = await fetch(`https://hn.algolia.com/api/v1/${endpoint}?${params}`, { signal });
  if (!response.ok) throw new Error('Hacker News search could not respond.');
  const data: { hits: SearchHit[]; nbPages: number } = await response.json();
  const items: HnItem[] = data.hits
    .filter((hit) => Number.isSafeInteger(Number(hit.objectID)) && Number(hit.objectID) > 0 && !!hit.title)
    .map((hit) => ({
      id: Number(hit.objectID),
      type: 'story',
      title: hit.title ?? undefined,
      url: hit.url ?? undefined,
      by: hit.author,
      score: hit.points ?? 0,
      descendants: hit.num_comments ?? 0,
      time: hit.created_at_i,
    }));
  return { items, next: page < data.nbPages ? page + 1 : null };
}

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
