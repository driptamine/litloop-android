import { themedStyles } from './AppTheme';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

type Props = {
  label: string;
  uri?: string;
  kind?: 'person' | 'group' | 'saved';
  size?: number;
  round?: boolean;
};

export function ChatAvatar({ label, uri, kind = 'person', size = 48, round }: Props) {
  const styles = useStyles();
  const [failedUri, setFailedUri] = useState<string>();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.avatar,
        kind === 'group' && styles.groupAvatar,
        kind === 'saved' && styles.savedAvatar,
        { width: size, height: size, borderRadius: round ? size / 2 : 10 },
      ]}
    >
      {kind === 'saved' ? (
        <View style={styles.bookmark}>
          <View style={styles.bookmarkNotch} />
        </View>
      ) : (
        <>
          <Text style={[styles.initial, kind === 'group' && styles.groupInitial, { fontSize: Math.round(size * 0.42) }]} maxFontSizeMultiplier={1.5}>
            {Array.from(label)[0]?.toLocaleUpperCase()}
          </Text>
          {uri && failedUri !== uri && (
            <Image
              key={uri}
              source={{ uri }}
              style={[styles.image, { width: size, height: size }]}
              onError={() => setFailedUri(uri)}
            />
          )}
        </>
      )}
    </View>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surfaceMuted, flexShrink: 0 },
  groupAvatar: { backgroundColor: colors.positiveSoft },
  savedAvatar: { backgroundColor: colors.positiveSoft },
  image: { position: 'absolute', top: 0, left: 0 },
  initial: { color: colors.secondary, fontWeight: '600' },
  groupInitial: { color: colors.positive },
  bookmark: { width: 16, height: 22, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: colors.positive },
  bookmarkNotch: {
    position: 'absolute',
    bottom: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 5,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: colors.positiveSoft,
  },
}));
