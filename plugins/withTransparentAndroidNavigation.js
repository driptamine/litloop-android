const { withMainActivity } = require('expo/config-plugins');

module.exports = function withTransparentAndroidNavigation(config) {
  return withMainActivity(config, (mod) => {
    const source = mod.modResults.contents;
    if (source.includes('applyTransparentNavigationBar()')) return mod;

    const onCreate = /(^[ \t]*super\.onCreate\((?:null|savedInstanceState)\);?\n[ \t]*})/m;
    if (mod.modResults.language !== 'kt' || !onCreate.test(source)) {
      throw new Error('Could not configure the Android navigation bar in MainActivity');
    }

    mod.modResults.contents = source.replace(onCreate, (block) => `${block.replace(/\n[ \t]*}$/, '')}
    applyTransparentNavigationBar()
  }

  override fun onResume() {
    super.onResume()
    applyTransparentNavigationBar()
  }

  @Suppress("DEPRECATION")
  private fun applyTransparentNavigationBar() {
    androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
    window.statusBarColor = android.graphics.Color.TRANSPARENT
    window.navigationBarColor = android.graphics.Color.TRANSPARENT
    if (android.os.Build.VERSION.SDK_INT >= 28) {
      window.navigationBarDividerColor = android.graphics.Color.TRANSPARENT
    }
    if (android.os.Build.VERSION.SDK_INT >= 29) {
      window.isNavigationBarContrastEnforced = false
      window.isStatusBarContrastEnforced = false
    }
  }`);
    return mod;
  });
};
