import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from './AppTheme';

export const indentWidth = 22;
export const maxIndent = 6;
export const avatarSize = 32;
export const rowPadding = 6;
const lineX = (depth: number) => depth * indentWidth + avatarSize / 2;

export function ThreadLines({
  continuing,
  level,
  hasNextSibling,
  parentId,
  id,
  collapsed,
  showChildren,
  toggle,
}: {
  continuing: { level: number; id: number }[];
  level: number;
  hasNextSibling: boolean;
  parentId?: number;
  id: number;
  collapsed: boolean;
  showChildren: boolean;
  toggle: (id: number) => void;
}) {
  const { colors } = useAppTheme();
  const parentRail = level - 1;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {continuing
        .filter((rail) => rail.level < parentRail)
        .map((rail) => (
          <Pressable
            key={rail.level}
            accessibilityRole="button"
            accessibilityLabel="Collapse ancestor thread"
            hitSlop={{ left: 8, right: 8 }}
            style={[styles.stem, { left: lineX(rail.level), backgroundColor: colors.border }]}
            onPress={() => toggle(rail.id)}
          />
        ))}
      {parentRail >= 0 && (
        <>
          {hasNextSibling && parentId !== undefined && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Collapse parent thread"
              hitSlop={{ left: 8, right: 8 }}
              style={[styles.stem, { left: lineX(parentRail), backgroundColor: colors.border }]}
              onPress={() => toggle(parentId)}
            />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={collapsed ? 'Expand reply' : 'Collapse reply'}
            style={[styles.branch, { left: lineX(parentRail), borderColor: colors.border }]}
            onPress={() => toggle(id)}
          />
        </>
      )}
      {showChildren && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Collapse thread"
          hitSlop={{ left: 9, right: 9 }}
          style={[
            styles.stem,
            { left: lineX(level), top: rowPadding + avatarSize, backgroundColor: colors.border },
          ]}
          onPress={() => toggle(id)}
        />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  stem: { position: 'absolute', top: 0, bottom: 0, width: 1 },
  branch: {
    position: 'absolute',
    top: 0,
    width: indentWidth,
    height: rowPadding + avatarSize / 2,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderBottomLeftRadius: 8,
  },
});
