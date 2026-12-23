'use dom';

import { useState, type CSSProperties } from 'react';
import type { DOMProps } from 'expo/dom';
import { palettes, type ThemeMode } from './palette';

export default function MediaPlayer({
  sources,
  title,
  mode,
}: {
  sources: string[];
  title: string;
  mode: ThemeMode;
  dom?: DOMProps;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const colors = palettes[mode];
  const source = sources.find((uri) => !failed.includes(uri));
  const advance = () => {
    if (source) setFailed((previous) => [...previous, source]);
  };

  return (
    <div style={frame}>
      {!source ? (
        <div role="status" style={failure}>
          <span>{sources.length ? 'Could not load media.' : 'Media unavailable.'}</span>
          {sources.length ? (
            <button
              style={{ ...retryButton, color: colors.accent, backgroundColor: colors.surface }}
              onClick={() => setFailed([])}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : (
        <audio
          key={source}
          ref={pauseOnDetach}
          aria-label={title}
          src={source}
          controls
          preload="metadata"
          onError={advance}
          style={{ display: 'block', width: '96%', maxWidth: 480 }}
        />
      )}
    </div>
  );
}

function pauseOnDetach(element: HTMLMediaElement | null) {
  if (element) return () => element.pause();
}

const frame: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  background: '#101820',
  color: '#fff',
  fontFamily: 'system-ui',
  colorScheme: 'dark',
};
const failure: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: 8, fontSize: 13 };
const retryButton: CSSProperties = { border: 0, padding: '7px 12px', borderRadius: 12, fontWeight: 700 };
