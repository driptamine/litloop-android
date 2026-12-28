export type ApkRelease = { tag: string; url: string; build: number };
export function newerApk(value: unknown, installed: number, dismissed: number): ApkRelease | undefined {
  if (!value || typeof value !== 'object' || !('tag' in value) || !('url' in value)) return;
  if (typeof value.tag !== 'string' || typeof value.url !== 'string') return;
  const match = /^android-([1-9]\d*)-([1-9]\d*)$/.exec(value.tag);
  if (!match) return;
  const build = Number(match[1]);
  if (!Number.isSafeInteger(build) || build <= installed || build <= dismissed) return;
  const expected = `https://github.com/driptamine/litloop-android/releases/download/${value.tag}/LitLoop-Android.apk`;
  return value.url === expected ? { tag: value.tag, url: expected, build } : undefined;
}
