import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import { createContext, useContext } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAppTheme } from './AppTheme';
import { ChatAvatar } from './ChatAvatar';
import { resolveMediaUrl } from './api';
import { useSession } from './Session';

const tabs = [
  ['/feed', 'Feed', 'home-outline'],
  ['/fyp', 'FYP', 'sparkles-outline'],
  ['/chat', 'Chat', 'chatbubble-outline'],
  ['/music', 'Music', 'musical-notes-outline'],
  ['/profile', 'Profile', 'person-outline'],
] as const;

export const BottomOverlayHeight = createContext(0);

export function useBottomOverlayHeight() {
  return useContext(BottomOverlayHeight);
}

export function Navigation() {
  const { colors } = useAppTheme();
  const path = usePathname();
  const { chats, session } = useSession();
  const unread = chats?.filter((chat) => chat.unread_count).length ?? 0;
  return (
    <View
      style={{
        flexDirection: 'row',
        marginHorizontal: 14,
        marginVertical: 5,
        padding: 4,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: 32,
      }}
    >
      {tabs.map(([url, title, icon]) => {
        const selected =
          path === url ||
          (url === '/feed' && (path.startsWith('/post/') || path === '/compose')) ||
          (url === '/chat' && path.startsWith('/chat/'));
        const color = selected ? colors.accent : colors.secondary;
        return (
          <Pressable
            key={url}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => router.navigate(url)}
            style={{
              flex: 1,
              height: 50,
              borderRadius: 26,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? colors.accentSoft : undefined,
            }}
          >
            {url === '/profile' ? (
              <ChatAvatar
                size={24}
                round
                label={session?.account.username || 'Profile'}
                uri={resolveMediaUrl(session?.account.avatar)}
              />
            ) : (
              <Ionicons name={icon} size={22} color={color} />
            )}
            <Text style={{ fontSize: 12, color, fontWeight: '600' }}>{title}</Text>
            {url === '/chat' && unread > 0 && (
              <Text
                style={{
                  position: 'absolute',
                  top: 0,
                  left: '60%',
                  color: colors.onAction,
                  backgroundColor: colors.action,
                  borderRadius: 10,
                  paddingHorizontal: 5,
                  fontSize: 12,
                }}
              >
                {unread > 99 ? '99+' : unread}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function CreatePostButton() {
  const { session } = useSession();
  const overlayHeight = useBottomOverlayHeight();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Create post"
      onPress={() => router.push(session ? '/compose' : '/profile')}
      style={({ pressed }) => ({
        position: 'absolute',
        bottom: overlayHeight + 10,
        right: 20,
        backgroundColor: '#fff',
        borderRadius: 28,
        width: 56,
        height: 56,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 6,
        shadowColor: '#000',
        shadowOpacity: 0.22,
        shadowRadius: 7,
        shadowOffset: { width: 0, height: 3 },
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Ionicons name="add" size={32} color="#000" />
    </Pressable>
  );
}
