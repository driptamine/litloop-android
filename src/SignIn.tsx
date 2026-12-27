import { useScreenTopInset } from './ScreenTopInset';
import { FeedHeader, feedHeaderHeight } from './FeedHeader';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountOptions } from './AccountOptions';
import { themedStyles } from './AppTheme';
import { useBottomOverlayHeight } from './Navigation';

export function SignIn() {
  const styles = useStyles();
  const topInset = useScreenTopInset();
  const overlayHeight = useBottomOverlayHeight();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <FeedHeader title="LitLoop" />
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: feedHeaderHeight + topInset + 24, paddingBottom: overlayHeight + 16 }]}>
        <AccountOptions />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    content: { padding: 16, paddingTop: 24 },

  }),
);
