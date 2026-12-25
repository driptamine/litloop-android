import { getTrack } from './api';
import { readMedia, type MediaItem } from './media';

export function musicSourceExpired(source: string, now = Date.now()) {
  try {
    const url = new URL(source);
    const expiry = Number(url.searchParams.get('expires') ?? url.searchParams.get('Expires'));
    if (expiry > 0) return now + 60_000 >= expiry * 1000;
    const signed = url.searchParams.get('X-Amz-Date') ?? url.searchParams.get('X-Goog-Date');
    const lifetime = Number(url.searchParams.get('X-Amz-Expires') ?? url.searchParams.get('X-Goog-Expires'));
    const date = signed?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (date && lifetime > 0) {
      const start = Date.UTC(+date[1], +date[2] - 1, +date[3], +date[4], +date[5], +date[6]);
      return now + 60_000 >= start + lifetime * 1000;
    }
  } catch {
    return false;
  }
  return false;
}

export async function refreshMusicSource(
  item: MediaItem,
  signal: AbortSignal,
  force = false,
): Promise<MediaItem> {
  if (/^(file|content):/i.test(item.sources[0] ?? '')) return item;
  if (!force && !item.sources.some((source) => musicSourceExpired(source))) return item;
  if (item.trackId) {
    const updated = readMedia(await getTrack(item.trackId, signal), item.id, 'track');
    if (!updated?.sources.length) throw new Error('This track is unavailable.');
    return { ...item, ...updated };
  }
  if (item.reload) {
    const updated = await item.reload(signal);
    if (!updated?.sources.length) throw new Error('This track is unavailable.');
    return { ...item, ...updated };
  }
  return item;
}
