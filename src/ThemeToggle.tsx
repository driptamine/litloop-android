import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';
import { themedStyles, useAppTheme } from './AppTheme';

export function ThemeToggle() {
  const { mode, colors, toggleTheme } = useAppTheme();
  const styles = useStyles();
  const dark = mode === 'dark';

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Dark theme"
      accessibilityState={{ checked: dark }}
      onPress={toggleTheme}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Ionicons name={dark ? 'sunny-outline' : 'moon-outline'} color={colors.accent} size={22} />
    </Pressable>
  );
}

const useStyles = themedStyles(colors => StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.accentSoft },
  pressed: { opacity: 0.7 },
}));
