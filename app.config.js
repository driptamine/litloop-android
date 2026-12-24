module.exports = ({ config }) => {
  const versionCode = Number(process.env.GITHUB_RUN_NUMBER);
  const googleServicesFile = process.env.LITLOOP_GOOGLE_SERVICES_FILE;
  return {
    ...config,
    android: {
      ...config.android,
      ...(Number.isSafeInteger(versionCode) && versionCode > 0 ? { versionCode } : {}),
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
