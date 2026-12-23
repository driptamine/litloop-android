module.exports = ({ config }) => {
  const versionCode = Number(process.env.GITHUB_RUN_NUMBER);
  if (!Number.isSafeInteger(versionCode) || versionCode < 1) return config;

  return { ...config, android: { ...config.android, versionCode } };
};
