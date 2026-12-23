import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { ChatAttachment } from './media';

const totalLimit = 384 * 1024 * 1024;
const fileLimit = 128 * 1024 * 1024;
const jobs = new Map<string, { controller: AbortController; result: Promise<string | undefined> }>();
let clearing = false;
const root = () => new Directory(Paths.cache, 'litloop-chat-media');

export type ChatCacheTarget = { url: string; file: File };

export function chatCacheTarget(
  accountId: number | undefined,
  chatId: number,
  item: ChatAttachment,
): ChatCacheTarget | undefined {
  if (Platform.OS === 'web' || !accountId || item.voice || !/^[0-9-]+$/.test(item.id)) return;
  for (const url of item.sources) {
    try {
      const source = new URL(url);
      if (source.protocol !== 'https:' && source.protocol !== 'http:') continue;
      const ext = /\.([a-z0-9]{1,6})$/i.exec(source.pathname)?.[1].toLowerCase();
      if (ext === 'm3u8' || ext === 'mpd') continue;
      if (item.category === 'video' && !['mp4', 'mov', 'm4v', 'webm', 'mkv'].includes(ext ?? '')) continue;
      const fallback = { photo: 'jpg', track: 'mp3', video: 'mp4' }[item.category];
      return {
        url,
        file: new File(root(), `${accountId}-${chatId}-${item.id}-${item.category}.${ext ?? fallback}`),
      };
    } catch {
      /* Try the next source. */
    }
  }
}

export function cachedUri(target?: ChatCacheTarget) {
  try {
    return target?.file.exists && target.file.size > 0 ? target.file.uri : undefined;
  } catch {
    return undefined;
  }
}

export function withChatCache<T extends ChatAttachment>(item: T, target?: ChatCacheTarget): T {
  const cached = cachedUri(target);
  return cached ? { ...item, sources: [cached, ...item.sources] } : item;
}

function cachedFiles() {
  const directory = root();
  return directory.exists ? directory.list().filter((entry): entry is File => entry instanceof File) : [];
}

export function chatCacheSize() {
  return Platform.OS === 'web' ? 0 : cachedFiles().reduce((size, file) => size + file.size, 0);
}

function trimCache(protectedUri: string) {
  const all = cachedFiles();
  let size = all.reduce((sum, file) => sum + file.size, 0);
  const evictable = all
    .filter((file) => file.uri !== protectedUri && !file.name.endsWith('.part'))
    .sort((a, b) => (a.modificationTime ?? 0) - (b.modificationTime ?? 0));
  for (const file of evictable) {
    if (size <= totalLimit) break;
    const bytes = file.size;
    file.delete();
    size -= bytes;
  }
}

export async function warmChatCache(target?: ChatCacheTarget): Promise<string | undefined> {
  if (!target || clearing) return;
  const existing = cachedUri(target);
  if (existing) return existing;
  const active = jobs.get(target.file.uri);
  if (active) return active.result;
  if (jobs.size >= 3) return;

  const controller = new AbortController();
  const result = Promise.resolve().then(async () => {
    const part = new File(root(), target.file.name + '.part');
    try {
      root().create({ idempotent: true, intermediates: true });
      await File.downloadFileAsync(target.url, part, {
        idempotent: true,
        signal: controller.signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          if (Math.max(bytesWritten, totalBytes) > fileLimit) controller.abort();
        },
      });
      if (controller.signal.aborted || part.size === 0 || part.size > fileLimit) return;
      part.move(target.file);
      trimCache(target.file.uri);
      return target.file.uri;
    } catch {
      /* The viewer keeps its original remote source. */
    } finally {
      const partial = new File(root(), target.file.name + '.part');
      try {
        if (partial.exists) partial.delete();
      } catch {
        /* Best effort. */
      }
      jobs.delete(target.file.uri);
    }
  });
  jobs.set(target.file.uri, { controller, result });
  return result;
}

export async function clearChatCache() {
  if (clearing || Platform.OS === 'web') return;
  clearing = true;
  try {
    const active = [...jobs.values()];
    active.forEach(({ controller }) => controller.abort());
    await Promise.allSettled(active.map(({ result }) => result));
    const directory = root();
    if (directory.exists) directory.delete();
  } finally {
    clearing = false;
  }
}
