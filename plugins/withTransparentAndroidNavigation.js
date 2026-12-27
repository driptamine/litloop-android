const { withAndroidStyles, withMainActivity } = require('expo/config-plugins');

module.exports = function withTransparentAndroidNavigation(config) {
  config = withAndroidStyles(config, (mod) => {
    const theme = mod.modResults.resources.style?.find((style) => style.$.name === 'AppTheme');
    if (!theme) throw new Error('Could not find AppTheme for transparent system bars');
    const values = {
      'android:statusBarColor': '@android:color/transparent',
      'android:navigationBarColor': '@android:color/transparent',
      'android:navigationBarDividerColor': '@android:color/transparent',
      'android:enforceStatusBarContrast': 'false',
      'android:enforceNavigationBarContrast': 'false',
      'android:windowDrawsSystemBarBackgrounds': 'true',
    };
    theme.item = (theme.item ?? []).filter((item) => !(item.$.name in values));
    theme.item.push(...Object.entries(values).map(([name, value]) => ({ $: { name }, _: value })));
    return mod;
  });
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

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      window.decorView.post { applyTransparentNavigationBar() }
    }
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
