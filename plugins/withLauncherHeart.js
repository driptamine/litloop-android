const { withFinalizedMod } = require('expo/config-plugins');
const { readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

module.exports = function withLauncherHeart(config) {
  return withFinalizedMod(config, [
    'android',
    async (mod) => {
      const resources = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/mipmap-anydpi-v26');
      for (const icon of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
        const path = join(resources, icon);
        const original = await readFile(path, 'utf8');
        // The mark covers 55% of the image. A 32% inset on each side makes
        // it 30% of the 72dp launcher viewport on a 108dp adaptive layer.
        const updated = original.replace(
          /<foreground\s+android:drawable="@mipmap\/ic_launcher_foreground"\s*\/>/,
          '<foreground><inset android:inset="32%" android:drawable="@mipmap/ic_launcher_foreground" /></foreground>',
        );
        if (updated !== original) await writeFile(path, updated);
      }
      return mod;
    },
  ]);
};
