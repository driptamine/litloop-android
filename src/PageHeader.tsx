import { useScreenTopInset } from './ScreenTopInset';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View, Text } from 'react-native';
import { useAppTheme } from './AppTheme';

export function PageHeader({ title }: { title: string }) {
  const { colors } = useAppTheme();
  const topInset = useScreenTopInset();
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 8,
          paddingTop: topInset + 2,
          paddingBottom: 2,
        }}
      >
        <Pressable
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/feed'))}
          style={{ padding: 10 }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={{ fontSize: 21, fontWeight: '700', color: colors.text }}>{title}</Text>
      </View>
    </>
  );
}
