import { useScreenTopInset } from './ScreenTopInset';
import { StyleSheet, Text, View } from 'react-native';
import { AccountMenu } from './AccountMenu';
import { useAppTheme } from './AppTheme';
import { SearchButton } from './SearchButton';

export const feedHeaderHeight = 56;

export function FeedHeader({ title, onSearch, searchLabel }: { title: string; onSearch?: () => void; searchLabel?: string }) {
  const { colors } = useAppTheme();
  const topInset = useScreenTopInset();
  return (
    <View pointerEvents="box-none" style={[styles.header, { top: topInset }]}>
      <AccountMenu />
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text, textShadowColor: colors.background }]}
      >
        {title}
      </Text>
      <SearchButton onPress={onSearch} label={searchLabel} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    position: 'absolute',
    zIndex: 5,
    left: 14,
    right: 14,
    top: 0,
    height: feedHeaderHeight,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 19,
    fontWeight: '800',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
});
