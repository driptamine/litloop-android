module.exports = ({ config }) => {
  const githubPreview = process.env.LITLOOP_ANDROID_PREVIEW === '1';
  if (!githubPreview) return config;

  return {
    ...config,
    scheme: 'litloop-preview',
    android: {
      ...config.android,
      package: `${config.android.package}.preview`,
      versionCode: Number(process.env.GITHUB_RUN_NUMBER || 1),
    },
  };
};
