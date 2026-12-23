import { TrackRow } from './Music';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { themedStyles, useAppTheme } from './AppTheme';
import type { MediaItem } from './media';
import { VideoPlayer } from './VideoPlayer';
import { PlayGlyph } from './PlayGlyph';
import { MediaImage } from './MediaView';

export function InlinePostMedia({
  item,
  active,
  onPlay,
  renderDetails,
}: {
  item: MediaItem;
  active: boolean;
  onPlay: () => void;
  renderDetails?: (close: () => void) => ReactNode;
}) {
  const { colors } = useAppTheme();
  const styles = useStyles();
  const video = item.category === 'video';
  const playable = item.sources.length > 0;
  const player =
    active && playable && video ? (
      <VideoPlayer item={item} autoPlay inline renderDetails={renderDetails} />
    ) : null;

  if (video) {
    return (
      <View style={styles.video}>
        {player ?? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Play ${item.title}`}
            disabled={!playable}
            onPress={onPlay}
            style={styles.videoPreview}
          >
            {item.poster ? <MediaImage sources={[item.poster]} style={StyleSheet.absoluteFill} /> : null}
            {playable ? (
              <View style={styles.videoPlay}>
                <PlayGlyph playing={false} size={26} color={colors.onAction} />
              </View>
            ) : (
              <Text style={styles.videoTitle}>Video unavailable</Text>
            )}
            <Text style={styles.caption} numberOfLines={1}>
              {item.title}
            </Text>
          </Pressable>
        )}
      </View>
    );
  }

  return <TrackRow item={item} />;
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    video: {
      width: '100%',
      aspectRatio: 16 / 9,
      borderRadius: 10,
      overflow: 'hidden',
      backgroundColor: '#101820',
    },
    videoPreview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    videoPlay: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#0006',
    },
    videoTitle: { color: '#e0eaf6', fontWeight: '600' },
    caption: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      padding: 9,
      color: '#fff',
      backgroundColor: '#101820b3',
      fontSize: 13,
      fontWeight: '600',
    },
  }),
);
