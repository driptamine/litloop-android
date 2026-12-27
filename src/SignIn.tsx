import { useScreenTopInset } from './ScreenTopInset';
import { SearchButton } from './SearchButton';
import { AccountMenu } from './AccountMenu';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
      <View style={[styles.header, { marginTop: topInset + 6 }]}>
        <AccountMenu />
        <Text accessibilityRole="header" style={styles.title}>
          LitLoop
        </Text>
        <SearchButton />
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: overlayHeight + 16 }]}>
        <AccountOptions />
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    content: { padding: 16, paddingTop: 24 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: 16,
      marginVertical: 6,
    },
    title: { flex: 1, fontSize: 22, fontWeight: 'bold', color: colors.text },
  }),
);
