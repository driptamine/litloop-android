import { Platform, Text, type TextProps } from 'react-native';

export function HnText({ headline, style, ...props }: TextProps & { headline?: boolean }) {
  const font = headline
    ? Platform.select({ ios: 'Verdana', web: 'Verdana, sans-serif', default: 'sans-serif' })
    : Platform.select({ ios: 'System', web: 'system-ui, sans-serif', default: 'sans-serif' });
  return (
    <Text
      {...props}
      style={[{ fontFamily: font, letterSpacing: headline && Platform.OS === 'android' ? 0.35 : 0 }, style]}
    />
  );
}
