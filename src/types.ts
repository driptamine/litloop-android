export type ChatUser = {
  full_name?: string | null;
  id: number;
  username?: string | null;
  avatar?: string | null;
  last_seen_at?: string | null;
};

export type Chat = {
  id: number;
  chat_type: string;
  name: string;
  image_url?: string | null;
  is_saved_messages?: boolean;
  other_participant?: ChatUser | null;
  participant_count?: number;
  username?: string | null;
  avatar?: string | null;
  last_message?: {
    id?: number;
    user_id?: number | null;
    created_at?: string;
    text?: string | null;
    attachments?: unknown[] | null;
    voice_message?: { id: number } | null;
  } | null;
  unread_count?: number;
};

export type ChatFolder = {
  emoji: string;
  chat_ids: number[];
};

export type Message = {
  id: number;
  chat_id: number;
  user_id?: number | null;
  username?: string | null;
  avatar?: string | null;
  text: string;
  created_at: string;
  is_read?: boolean;
  attachments?: unknown[] | null;
  voice_message?: { id: number; url?: string | null } | null;
  edited_at?: string | null;
  reply_to?: number | null;
  reply_to_message?: { id?: number; username?: string; text?: string } | null;
};

export type UserProfile = ChatUser & {
  username: string;
  cover_image?: string | null;
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  bio?: string | null;
};

export type Post = {
  id: number;
  author?: (ChatUser & { username: string }) | null;
  created_at: string;
  title?: string;
  description?: string;
  photos?: unknown[];
  videos?: unknown[];
  tracks?: unknown[];
  likes_count: number;
  is_liked: boolean;
  is_disliked?: boolean;
  dislikes_count?: number;
  views_count?: number;
  impressions_count?: number;
  reddit?: { author?: string; subreddit?: string };
};
