import type { CallKind, CallSignal, CallStatus, IncomingCall, SignalEvent } from './calls/types';
import type { Chat, ChatFolder, ChatUser, Message, Post, UserProfile } from './types';

const BASE = 'https://litloop.duckdns.org';

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export type ApiSession = {
  accessToken: string;
  refresh: (rejectedToken: string) => Promise<string | null>;
};

let apiSession: ApiSession | null = null;

export function setApiSession(session: ApiSession | null) {
  apiSession = session;
}

export function resolveMediaUrl(path?: string | null): string | undefined {
  const value = path?.trim();
  if (!value) return undefined;

  try {
    const source = value.startsWith('//') ? `https:${value}` : value;
    const url = new URL(source, `${BASE}/`);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      // The server signs the encoded R2 path and query string.
      return /^https?:\/\//i.test(source) ? source : url.href;
    }
  } catch {
    return undefined;
  }
}

async function request<T>(path: string, options: RequestInit, accessToken?: string): Promise<T> {
  const response = await fetch(BASE + path, {
    ...(accessToken ? { cache: 'no-store' as const } : {}),
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) throw new HttpError(response.status);
  return response.json();
}

// Inspect expiry only to schedule refresh. Authentication remains server-side.
function expiresSoon(token: string): boolean {
  try {
    const payload = token.split('.')[1];
    if (!payload) return false;
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let bits = 0;
    let buffer = 0;
    let json = '';
    for (const character of payload.replace(/=+$/, '')) {
      const value = alphabet.indexOf(character);
      if (value < 0) return false;
      buffer = (buffer << 6) | value;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        json += String.fromCharCode((buffer >> bits) & 255);
      }
    }
    const { exp } = JSON.parse(json);
    return typeof exp === 'number' && Number.isFinite(exp) && exp * 1000 <= Date.now() + 30_000;
  } catch {
    return false;
  }
}

async function withApiSession<T>(
  send: (accessToken?: string) => Promise<T>,
  signal?: AbortSignal | null,
  allowRefresh = true,
): Promise<T> {
  const session = apiSession;
  let accessToken = session?.accessToken;
  // Public endpoints accept expired credentials as a guest instead of returning 401.
  // Refresh first so their personalized reaction flags cannot silently disappear.
  if (allowRefresh && session && accessToken && expiresSoon(accessToken)) {
    const replacement = await session.refresh(accessToken);
    if (session !== apiSession || signal?.aborted) throw new Error('Request canceled.');
    if (!replacement) throw new HttpError(401);
    accessToken = replacement;
  }
  let result: T;
  try {
    result = await send(accessToken);
  } catch (error) {
    if (
      !(error instanceof HttpError) ||
      error.status !== 401 ||
      !allowRefresh ||
      !session ||
      !accessToken ||
      session !== apiSession ||
      signal?.aborted
    )
      throw error;
    const replacement = await session.refresh(accessToken);
    if (!replacement || session !== apiSession || signal?.aborted) throw error;
    result = await send(replacement);
  }
  if (session !== apiSession || signal?.aborted) throw new Error('Request canceled.');
  return result;
}

function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  return withApiSession(
    (token) => request<T>(path, options, token),
    options.signal,
    path !== '/users/me/password',
  );
}

export async function listChats(signal?: AbortSignal): Promise<Chat[]> {
  const response = await req<{ chats: Chat[] }>('/chats', { signal });
  if (!Array.isArray(response?.chats)) throw new Error('Invalid chat list from the server.');
  return response.chats;
}

export async function registerCallPushDevice(token: string, signal: AbortSignal): Promise<boolean> {
  const { registered } = await req<{ registered: boolean }>('/chats/calls/push-device', {
    method: 'PUT',
    body: JSON.stringify({ token }),
    signal,
  });
  return registered === true;
}

export async function listChatFolders(signal: AbortSignal): Promise<ChatFolder[]> {
  const { tabs } = await req<{ tabs: ChatFolder[] }>('/chats/tabs', { signal });
  return tabs;
}

export async function saveChatFolders(tabs: ChatFolder[]): Promise<ChatFolder[]> {
  const response = await req<{ tabs: ChatFolder[] }>('/chats/tabs', {
    method: 'PUT',
    body: JSON.stringify({ tabs }),
  });
  return response.tabs;
}

export async function getMessagePage(
  id: number,
  signal?: AbortSignal,
  after?: number,
  options?: Pick<RequestInit, 'cache'>,
) {
  const query = after === undefined ? '' : `?after=${after}`;
  const response = await req<{ messages: Message[]; has_more?: boolean }>(`/chats/${id}/messages${query}`, {
    ...options,
    signal,
  });
  if (!Array.isArray(response?.messages)) throw new Error('Invalid message list from the server.');
  return { messages: response.messages, hasMore: response.has_more === true };
}

export async function getMessages(id: number, signal?: AbortSignal, after?: number): Promise<Message[]> {
  const page = await getMessagePage(id, signal, after);
  return page.messages;
}

export async function* getChatHistory(id: number, signal: AbortSignal) {
  let after: number | undefined;
  while (!signal.aborted) {
    const page = await getMessagePage(id, signal, after);
    if (signal.aborted) return;
    yield page.messages;
    if (!page.hasMore) return;
    const next = page.messages.at(-1)?.id;
    if (!next || next <= (after ?? 0)) throw new Error('Invalid message cursor.');
    after = next;
  }
}

export type Upload = {
  kind: 'photo' | 'video' | 'track' | 'file';
  uri: string;
  name: string;
  type: string;
  file?: File;
  assetId?: string;
  trackId?: number;
  title?: string;
  artist?: string;
  duration?: number;
  size?: number;
};

export type UploadProgress = {
  filename: string;
  loaded: number;
  total: number;
  stage: 'preparing' | 'uploading' | 'saving' | 'complete';
};
export type UploadObserver = (progress: UploadProgress) => void;

function transferReporter(item: Upload, observer?: UploadObserver) {
  let loaded = 0;
  let total = item.size ?? item.file?.size ?? 0;
  return {
    stage(stage: UploadProgress['stage']) {
      if (stage === 'complete' && total > 0) loaded = total;
      observer?.({ filename: item.title || item.name, loaded, total, stage });
    },
    progress(bytesSent: number, totalBytes: number) {
      if (totalBytes > 0) total = totalBytes;
      loaded = Math.max(loaded, Math.max(0, total > 0 ? Math.min(bytesSent, total) : bytesSent));
      observer?.({ filename: item.title || item.name, loaded, total, stage: 'uploading' });
    },
  };
}

async function uploadAttachment<T>(path: string, item: Upload, observer?: UploadObserver): Promise<T> {
  const report = transferReporter(item, observer);
  report.stage('preparing');
  if (item.file) {
    const body = new FormData();
    body.append('file', item.file, item.name);
    const result = await req<T>(path, { method: 'POST', body });
    report.stage('complete');
    return result;
  }
  return withApiSession(async (token) => {
    const { File, UploadType } = await import('expo-file-system');
    const result = await new File(item.uri).upload(BASE + path, {
      httpMethod: 'POST',
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType: item.type,
      onProgress: ({ bytesSent, totalBytes }) => report.progress(bytesSent, totalBytes),
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (result.status < 200 || result.status >= 300) throw new HttpError(result.status);
    const data = JSON.parse(result.body) as T;
    report.stage('complete');
    return data;
  });
}

export const getAccount = (signal: AbortSignal) => req<ChatUser>('/users/me', { signal });
export const editAccount = (username: string, full_name: string) =>
  req<ChatUser>('/users/me', { method: 'PUT', body: JSON.stringify({ username, full_name }) });

export function setAvatar(item: Upload) {
  return uploadAttachment<{ avatar: string }>('/users/me/avatar', item);
}

export const changePassword = (old_password: string, new_password: string) =>
  req('/users/me/password', { method: 'POST', body: JSON.stringify({ old_password, new_password }) });

const uploaded = new WeakMap<Upload, { session: ApiSession; id: number }>();

async function putMedia(item: Upload, url: string, headers: Record<string, string>, observer?: (sent: number, total: number) => void) {
  if (item.file) {
    const response = await fetch(url, { method: 'PUT', headers, body: item.file });
    if (!response.ok) throw new HttpError(response.status);
    return response.headers.get('etag');
  }
  const { File } = await import('expo-file-system');
  const result = await new File(item.uri).upload(url, {
    httpMethod: 'PUT', headers, mimeType: item.type,
    onProgress: ({ bytesSent, totalBytes }) => observer?.(bytesSent, totalBytes),
  });
  if (result.status < 200 || result.status >= 300) throw new HttpError(result.status);
  return Object.entries(result.headers).find(([key]) => key.toLowerCase() === 'etag')?.[1];
}

async function uploadMedia(item: Upload, session: ApiSession, observer?: UploadObserver) {
  const report = transferReporter(item, observer);
  const cached = uploaded.get(item);
  if (cached?.session === session) { report.stage('complete'); return cached.id; }
  report.stage('preparing');
  const post = <T>(action: string, body: object) => {
    if (session !== apiSession) throw new Error('Account changed');
    return req<T>('/' + item.kind + 's/' + action, { method: 'POST', body: JSON.stringify(body) });
  };
  const { upload_id, key, upload_url, resumable_url } = await post<{
    upload_id: string;
    key: string;
    upload_url?: string;
    resumable_url?: string;
  }>('create_presigned_url', { filename: item.name, content_type: item.type });
  const headers: Record<string, string> = { 'Content-Type': item.type };
  let url: string;
  if (resumable_url) url = resumable_url;
  else if (upload_url) {
    url = BASE + '/uploads/' + encodeURIComponent(upload_id);
    headers.Authorization = 'Bearer ' + session.accessToken;
  } else {
    ({ url } = await post<{ url: string }>('get_presigned_url', { upload_id, key, part_number: 1 }));
  }
  report.stage('uploading');
  const etag = await putMedia(item, url, headers, (sent, total) => {
    if (session === apiSession) report.progress(sent, total);
  });
  if (!upload_url && !resumable_url && !etag) throw new Error('Missing upload receipt');
  report.stage('saving');
  const { id } = await post<{ id: number }>('complete_upload', {
    upload_id,
    key,
    parts: etag ? [{ PartNumber: 1, ETag: etag }] : [],
    name: item.kind === 'track' ? item.title?.trim() || item.name.replace(/\.[^.]+$/, '') : item.name,
    title: item.title?.trim() || item.name,
    artist: item.artist,
    duration: item.duration,
  });
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid attachment');
  uploaded.set(item, { session, id });
  report.stage('complete');
  return id;
}

async function prepareMedia(files: Upload[], session: ApiSession, progress?: (message: string) => void, observer?: UploadObserver) {
  const ids = { photo_ids: [] as number[], video_ids: [] as number[], track_ids: [] as number[] };
  for (const [index, item] of files.entries()) {
    if (item.kind === 'file') throw new Error('Unsupported attachment');
    progress?.('Uploading ' + (index + 1) + ' of ' + files.length + '…');
    const id = item.kind === 'track' && item.trackId ? item.trackId : await uploadMedia(item, session, observer);
    ids[`${item.kind}_ids`].push(id);
  }
  if (session !== apiSession) throw new Error('Account changed');
  return ids;
}

export function uploadLibraryTrack(item: Upload, observer?: UploadObserver) {
  if (!apiSession) throw new HttpError(401);
  if (item.kind !== 'track') throw new Error('Choose an audio track.');
  return uploadMedia(item, apiSession, observer);
}

export const getTrack = (id: number, signal: AbortSignal) => req<unknown>(`/tracks/${id}`, { signal });

export async function createPost(description: string, files: Upload[], progress?: (message: string) => void, observer?: UploadObserver) {
  const session = apiSession;
  if (!session) throw new HttpError(401);
  const ids = await prepareMedia(files, session, progress, observer);
  if (session !== apiSession) throw new Error('Account changed');
  progress?.('Publishing…');
  return req<Post>('/posts/create', { method: 'POST', body: JSON.stringify({ description, ...ids }) });
}

export async function sendMessage(id: number, text: string, files: Upload[] = [], observer?: UploadObserver, replyTo?: number): Promise<Message> {
  if (files.some((file) => !file.trackId && (file.size ?? 0) >= 64 * 1024 * 1024)) {
    throw new Error('Each attachment must be smaller than 64 MB.');
  }
  const attachments = [];
  const account = apiSession;
  for (const item of files) {
    if (account !== apiSession) throw new Error('Account changed');
    if (item.kind === 'track' && item.trackId) {
      const track = await req<{
        r2_url?: string;
        url?: string;
        gcs_url?: string;
        s3_url?: string;
        name?: string;
        artists?: { name?: string }[];
      }>(`/tracks/${item.trackId}`);
      const url = resolveMediaUrl(track.r2_url || track.url || track.gcs_url || track.s3_url);
      if (!url) throw new Error('This track is unavailable.');
      attachments.push({
        url,
        type: item.kind,
        name: track.name || item.name,
        artist: track.artists
          ?.map((artist) => artist.name)
          .filter(Boolean)
          .join(', '),
      });
      continue;
    }
    const result = await uploadAttachment<{ url: string }>('/chats/upload', item, observer);
    if (account !== apiSession || !result.url) throw new Error('Upload canceled');
    attachments.push({
      url: result.url,
      type: item.kind,
      name: item.title || item.name,
      artist: item.artist,
      duration: item.duration,
    });
  }
  if (account !== apiSession) throw new Error('Account changed');
  const response = await req<{ message: Message }>(`/chats/${id}/send`, {
    method: 'POST',
    body: JSON.stringify({ text, attachments, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  return response.message;
}

export async function editChatMessage(chatId: number, messageId: number, text: string): Promise<Message> {
  const result = await req<{ message: Message }>(`/chats/${chatId}/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify({ text }) });
  return result.message;
}
export const deleteChatMessage = (chatId: number, messageId: number, scope: 'me' | 'both') =>
  req<{ deleted: boolean }>(`/chats/${chatId}/messages/${messageId}?scope=${scope}`, { method: 'DELETE' });
export const markChatRead = (chatId: number, signal?: AbortSignal) =>
  req(`/chats/${chatId}/read`, { method: 'POST', body: '{}', signal });

type AuthResponse = {
  token?: string;
  access_token?: string;
  access?: string;
  refresh_token?: string;
  refresh?: string;
  user?: ChatUser;
};

export type AccountSession = {
  account: ChatUser;
  accessToken: string;
  refreshToken?: string;
};

async function authenticate(path: string, body: object, account?: ChatUser): Promise<AccountSession> {
  const response = await request<AuthResponse>(path, {
    method: 'POST',
    credentials: 'omit',
    body: JSON.stringify(body),
  });
  const accessToken = response.access_token || response.access || response.token;
  const user = response.user ?? account;
  if (
    !accessToken ||
    !user ||
    !Number.isSafeInteger(user.id) ||
    user.id < 1 ||
    (account && user.id !== account.id)
  ) {
    throw new Error('The server returned an invalid account session.');
  }
  return {
    account: { id: user.id, username: user.username, full_name: user.full_name, avatar: user.avatar },
    accessToken,
    refreshToken: response.refresh_token || response.refresh,
  };
}

export const oauthExchange = (idToken: string) =>
  authenticate('/users/token-exchange', { id_token: idToken });

export const refreshAccount = (refreshToken: string, account: ChatUser) =>
  authenticate('/auth/refresh', { refresh: refreshToken }, account);

export const revokeAccountAccess = (accessToken: string) =>
  request('/auth/logout', { method: 'POST', credentials: 'omit' }, accessToken);

export type FypMovie = {
  id: number;
  title: string;
  poster?: string | null;
  movie_file?: string | null;
  description?: string | null;
};

export type MovieDetails = {
  images: string[];
  trailers: { title: string; url: string; thumbnail: string; official?: boolean }[];
  imdb_id?: string;
  imdb_rating?: number | null;
};
export const getMovieDetails = (id: number, signal: AbortSignal) => req<MovieDetails>(`/movies/${id}/details`, { signal });

export type FypMeme = { id: number; title: string; url: string };
export type MovieSource = 'popular' | 'catalog';

type MoviePage = { items: FypMovie[]; hasNext: boolean; source: MovieSource };

export async function getFypMovies(
  page: number,
  source: MovieSource,
  signal: AbortSignal,
): Promise<MoviePage> {
  if (source === 'popular') {
    try {
      const data = await req<{
        results: { db_id: number; title: string; poster_path?: string; backdrop_path?: string }[];
        total_pages: number;
      }>(`/movies/feed?page=${page}`, { signal, cache: 'no-cache' });
      const items = data.results
        .filter((movie) => movie.db_id > 0)
        .map((movie) => ({
          id: movie.db_id,
          title: movie.title,
          poster: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : undefined,
          movie_file: movie.backdrop_path
            ? `https://image.tmdb.org/t/p/w780${movie.backdrop_path}`
            : undefined,
        }));
      return { items, hasNext: page < data.total_pages, source };
    } catch (error) {
      if (page !== 1 || !(error instanceof HttpError) || ![502, 503].includes(error.status)) throw error;
    }
  }

  const data = await req<{ items: FypMovie[]; next?: number | null; num_pages?: number }>(
    `/movies/list?page=${page}`,
    { signal, cache: 'no-cache' },
  );
  return {
    items: data.items,
    hasNext: data.num_pages !== undefined ? page < data.num_pages : Boolean(data.next),
    source: 'catalog',
  };
}

export async function getFypMemes(signal: AbortSignal): Promise<FypMeme[]> {
  const data = await req<{ memes: FypMeme[] } | FypMeme[]>('/memes', { signal });
  const items = Array.isArray(data) ? data : data.memes;
  return items.filter((item) => Number.isSafeInteger(item.id) && item.id > 0 && typeof item.url === 'string');
}

export const getMovie = (id: number, signal: AbortSignal) => req<FypMovie>(`/movies/${id}`, { signal });

export async function searchMovies(query: string, page: number, signal: AbortSignal) {
  const data = await req<{ results: { db_id: number; title: string; overview?: string; poster_path?: string }[]; total_pages: number }>(
    `/movies/feed?page=${page}&query=${encodeURIComponent(query)}`, { signal },
  );
  const items: FypMovie[] = data.results.filter(movie => movie.db_id > 0).map(movie => ({ id: movie.db_id, title: movie.title, description: movie.overview, poster: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : undefined }));
  return { items, next: page < data.total_pages ? page + 1 : null };
}

export async function searchChatUsers(query: string, signal: AbortSignal): Promise<ChatUser[]> {
  const data = await req<{ results: ChatUser[] }>(`/users/search?q=${encodeURIComponent(query)}`, { signal });
  return data.results;
}

export const getLikedTracks = (signal: AbortSignal) => req<{ tracks: unknown[] }>('/tracks/liked', { signal });
export const toggleLibraryTrack = (id: number) =>
  req<{ liked: boolean }>(`/tracks/like/${id}`, { method: 'POST', body: '{}' });

export const getFeedPage = (page: number, signal: AbortSignal) =>
  req<{ posts: Post[]; next_page: number | null }>(`/posts/feed?page=${page}`, { signal });

export async function getProfile(username: string, signal: AbortSignal) {
  try {
    return await req<UserProfile>(`/users/${encodeURIComponent(username)}`, { signal });
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  }
}

export async function getProfilePosts(username: string, signal: AbortSignal) {
  const data = await req<{ posts: Post[] }>(`/users/${encodeURIComponent(username)}/posts`, { signal });
  return data.posts;
}

export const getProfileTracks = (username: string, page: number, signal: AbortSignal) =>
  req<{ tracks: { id: number | string; pk?: number }[]; current_page: number; num_pages: number }>(
    `/users/${encodeURIComponent(username)}/tracks?page=${page}`,
    { signal },
  );

type PostReactionResult = {
  liked: boolean;
  likes_count: number;
  disliked?: boolean;
  dislikes_count?: number;
};

export const togglePostLike = (id: number) =>
  req<PostReactionResult>(`/posts/${id}/like`, { method: 'POST' });

export const togglePostDislike = (id: number) =>
  req<PostReactionResult>(`/posts/${id}/dislike`, { method: 'POST' });

export const openDirectChat = (userId: number) => req<Chat>(`/chats/direct/${userId}`, { method: 'POST' });

type CallCommand =
  | { type: 'voip_call_start'; call_type: CallKind }
  | { type: 'voip_call_accept' | 'voip_call_reject' | 'voip_call_end'; call_id: number }
  | { type: 'voip_webrtc_signal'; call_id: number; signal_data: CallSignal };

export function sendCallCommand(chatId: number, command: CallCommand) {
  return req<{ call_id: number; expires_at?: string }>(`/chats/${chatId}/call`, {
    method: 'POST',
    body: JSON.stringify(command),
  });
}

export async function getIncomingCall(signal: AbortSignal) {
  const data = await req<{ incoming_call: IncomingCall | null }>('/chats/calls/incoming', {
    signal,
    cache: 'no-store',
  });
  return data.incoming_call;
}

export async function getCallState(chatId: number, callId: number, signals: boolean, signal: AbortSignal) {
  try {
    return await req<{ status: CallStatus; signals?: SignalEvent[] }>(
      `/chats/${chatId}/call?call_id=${callId}&signals=${signals ? 1 : 0}`,
      { signal, cache: 'no-store' },
    );
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) return { status: 'completed' as const };
    throw error;
  }
}

export async function getCallIceServers(signal: AbortSignal): Promise<RTCIceServer[]> {
  const data = await req<{ iceServers?: RTCIceServer[] }>('/chats/ice_servers', { signal });
  return (data.iceServers ?? []).flatMap((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    const valid = urls.map((url) => url.trim()).filter((url) => /^(stun|turns?):/i.test(url));
    return valid.length ? [{ ...server, urls: valid }] : [];
  });
}

export function openCallSocket() {
  const url = new URL('/ws/notifications', BASE);
  url.protocol = 'wss:';
  url.searchParams.set('token', apiSession?.accessToken ?? '');
  return new WebSocket(url.href);
}

export type WebSearchResult = {
  id: string;
  url: string;
  hostname: string;
  title: string;
  description: string;
  favicon?: string;
};

function webUrl(value: unknown) {
  if (typeof value !== 'string') return;
  try {
    const source = value.trim();
    const url = new URL(source.startsWith('//') ? `https:${source}` : source);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname) return url;
  } catch {
    return undefined;
  }
}

function searchText(value: unknown) {
  if (typeof value !== 'string') return '';
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (match, entity: string) => {
      if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? match;
      const code = entity[1]?.toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    })
    .trim();
}

export async function getWebSearchPage(query: string, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({ q: query, page: String(page) });
  const data = await req<{ results?: unknown[]; next_page?: number | null }>(
    `/websites/brave/search?${params}`,
    { signal },
  );
  if (!Array.isArray(data?.results)) throw new Error('Invalid search results.');

  const items = new Map<string, WebSearchResult>();
  for (const value of data.results) {
    if (!value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    const url = webUrl(entry.url);
    if (!url || items.has(url.href)) continue;
    items.set(url.href, {
      id: url.href,
      url: url.href,
      hostname: url.hostname,
      title: searchText(entry.title) || url.hostname,
      description: searchText(entry.body) || searchText(entry.description),
      favicon: webUrl(entry.favicon)?.href,
    });
  }
  const next =
    typeof data.next_page === 'number' && Number.isSafeInteger(data.next_page) && data.next_page > page
      ? data.next_page
      : null;
  return { items: [...items.values()], next };
}

export async function getSearchSuggestions(query: string, signal: AbortSignal) {
  const params = new URLSearchParams({ q: query, cp: String(query.length) });
  const data = await req<{ results?: { query?: string }[] }>(`/queries/google/firefox/search?${params}`, {
    signal,
  });
  if (!Array.isArray(data?.results)) return [];
  const items = data.results.flatMap((item) => {
    const suggestion = typeof item?.query === 'string' ? item.query.trim() : '';
    return suggestion ? [suggestion] : [];
  });
  return [...new Set(items)].slice(0, 6);
}

export type Comment = {
  id: number;
  uid: string;
  parent?: string;
  parent_id?: number;
  username: string;
  avatar?: string | null;
  created_at?: string;
  score?: number;
  text: string;
  photos?: unknown[];
  videos?: unknown[];
  tracks?: unknown[];
};
export const comments = (id: number, signal: AbortSignal) =>
  req<{ comments: Comment[] }>(`/posts/${id}/comments`, { signal });
export async function reply(id: number, text: string, parent_comment_id?: number, files: Upload[] = []) {
  const session = apiSession;
  if (!session) throw new HttpError(401);
  const ids = await prepareMedia(files, session);
  if (session !== apiSession) throw new Error('Account changed');
  return req<Comment>(`/posts/${id}/comments/create`, {
    method: 'POST',
    body: JSON.stringify({ text, parent_comment_id, ...ids }),
  });
}
export const getPost = (id: number, signal: AbortSignal) => req<Post>(`/posts/${id}`, { signal });

export const getMemePost = (id: number, signal: AbortSignal) => req<Post>(`/memes/${id}/post`, { signal });
export const countPostView = (id: number) =>
  req('/posts/impressions/batch', {
    method: 'POST',
    body: JSON.stringify({ post_ids: [id] }),
  });

export const getTracks = (query: string, page: number, signal: AbortSignal) =>
  req<{ tracks: { id: string; pk: number }[]; next: number | null }>(
    `/tracks?page=${page}&page_size=24&q=${encodeURIComponent(query)}`,
    { signal },
  );
