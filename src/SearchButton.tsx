import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import { Pressable } from 'react-native';
import { useAppTheme } from './AppTheme';

export function SearchButton({ onPress, label }: { onPress?: () => void; label?: string }) {
  const { colors } = useAppTheme();
  const pathname = usePathname();
  const destination = pathname === '/fyp' ? '/search/movies' : pathname === '/chat' ? '/search/chats' : '/search/web';
  const searchLabel = pathname === '/fyp' ? 'Search movies' : pathname === '/chat' ? 'Search chats and users' : 'Web search';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? searchLabel}
      onPress={onPress ?? (() => router.navigate(destination))}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name="search-outline" size={24} color={colors.text} />
    </Pressable>
  );
}
