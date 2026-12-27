import { ActivityIndicator, Text, View } from 'react-native';
import type { UploadProgress } from './api';
import { useAppTheme } from './AppTheme';

export function UploadProgressView({ progress }: { progress: UploadProgress }) {
  const { colors } = useAppTheme();
  const known = progress.total > 0;
  const percent =
    progress.stage === 'complete'
      ? 100
      : Math.min(99, Math.floor((100 * progress.loaded) / Math.max(1, progress.total)));
  const label =
    progress.stage === 'preparing'
      ? 'Preparing upload…'
      : progress.stage === 'saving'
        ? 'Saving on server…'
        : progress.stage === 'complete'
          ? 'Uploaded'
          : 'Uploading…';
  return (
    <View
      style={{
        padding: 12,
        marginHorizontal: 12,
        marginVertical: 6,
        gap: 7,
        borderRadius: 12,
        backgroundColor: colors.surfaceMuted,
      }}
    >
      <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '600' }}>
        {progress.filename}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ color: colors.secondary }}>{label}</Text>
        {known ? (
          <Text style={{ color: colors.text }}>{percent}%</Text>
        ) : (
          <ActivityIndicator size="small" color={colors.text} />
        )}
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`Upload ${progress.filename}`}
        accessibilityValue={known ? { min: 0, max: 100, now: percent } : { text: label }}
        style={{ height: 5, overflow: 'hidden', borderRadius: 3, backgroundColor: colors.border }}
      >
        <View style={{ height: 5, width: `${known ? percent : 0}%`, backgroundColor: colors.accent }} />
      </View>
      <Text style={{ color: colors.secondary, fontSize: 12 }}>
        {(progress.loaded / 1048576).toFixed(1)}
        {known ? ` / ${(progress.total / 1048576).toFixed(1)}` : ''} MiB
      </Text>
    </View>
  );
}
