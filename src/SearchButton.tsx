import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useAppTheme } from './AppTheme';

export function SearchButton() {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Web search"
      onPress={() => router.navigate('/search/web')}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name="search-outline" size={24} color={colors.text} />
    </Pressable>
  );
}
