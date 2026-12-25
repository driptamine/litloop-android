import { getMessagePage, resolveMediaUrl } from './api';
import type { Message } from './types';

export type MediaCategory = 'photo' | 'video' | 'track';

export type MediaItem = {
  id: string;
  trackId?: number;
  category: MediaCategory;
  title: string;
  detail?: string;
  poster?: string;
  artistImage?: string;
  duration?: number;
  voice?: boolean;
  sources: string[];
  reload?: (signal: AbortSignal) => Promise<MediaItem | undefined>;
};

export type ChatAttachment = MediaItem & { messageId: number };

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() || undefined : undefined;
}

function artistName(value: unknown) {
  if (value && typeof value === 'object' && 'name' in value) return text(value.name);
  return text(value);
}

export function readMedia(value: unknown, id: string, category?: MediaCategory): MediaItem | undefined {
  if (!value || typeof value !== 'object') return;
  const entry = value as Record<string, unknown>;
  const kind = category ?? (entry.type === 'voice' ? 'track' : entry.type);
  if (kind !== 'photo' && kind !== 'video' && kind !== 'track') return;

  const storage = [entry.r2_url, entry.gcs_url, entry.s3_url];
  // Chat history's URL is freshly signed. Library responses prefer their R2 URL.
  const primary = category ? [...storage, entry.url] : [entry.url, ...storage];
  const media =
    kind === 'photo' ? [entry.image, entry.file] : [entry.file, entry.video_file, entry.preview_url];
  const filePath = text(entry.file_path);
  const sources = [
    ...new Set(
      [...primary, ...media, filePath && /^(?:https?:\/\/|\/)/i.test(filePath) ? filePath : undefined]
        .map((source) => resolveMediaUrl(text(source)))
        .filter((uri): uri is string => !!uri),
    ),
  ];
  const artists = Array.isArray(entry.artists)
    ? entry.artists.map(artistName).filter(Boolean).join(', ')
    : '';
  const artistImage = Array.isArray(entry.artists) ? text(entry.artists[0]?.images?.[0]?.url) : undefined;
  const fallback =
    entry.type === 'voice' ? 'Voice message' : { photo: 'Photo', track: 'Track', video: 'Video' }[kind];

  return {
    id,
    trackId:
      category === 'track' &&
      Number.isSafeInteger(Number(entry.pk ?? entry.id)) &&
      Number(entry.pk ?? entry.id) > 0
        ? Number(entry.pk ?? entry.id)
        : undefined,
    category: kind,
    artistImage: resolveMediaUrl(artistImage),
    voice: entry.type === 'voice',
    sources,
    title: text(entry.name) ?? text(entry.title) ?? text(entry.filename) ?? fallback,
    detail: artistName(entry.artist) ?? (artists || undefined),
    duration: Number(entry.duration ?? entry.duration_ms) / (entry.duration ? 1 : 1000),
    poster:
      kind === 'track'
        ? resolveMediaUrl(text(entry.cover_image) ?? text(entry.cover) ?? text(entry.thumbnail))
        : kind === 'video'
          ? resolveMediaUrl(text(entry.thumbnail) ?? text(entry.thumbNail))
          : undefined,
  };
}

export function messageMedia(message: Message): ChatAttachment[] {
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  const items = attachments.flatMap((value, index) => {
    const item = readMedia(value, `${message.id}-${index}`);
    return item ? [{ ...item, messageId: message.id }] : [];
  });

  if (message.voice_message) {
    const voice = readMedia({ ...message.voice_message, type: 'voice' }, `${message.id}-voice`);
    if (voice) items.push({ ...voice, messageId: message.id });
  }
  return items;
}

export async function refreshChatMedia(chatId: number, item: ChatAttachment, signal: AbortSignal) {
  const page = await getMessagePage(chatId, signal, item.messageId - 1, { cache: 'no-store' });
  const message = page.messages.find((entry) => entry.id === item.messageId);
  return message && messageMedia(message).find((entry) => entry.id === item.id);
}
