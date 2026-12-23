let initialized = false;

export async function prepareMedia() {
  if (initialized) return;
  try {
    const { registerGlobals } = await import('react-native-webrtc');
    registerGlobals();
    initialized = true;
  } catch {
    throw new Error('Install the latest LitLoop APK to make calls.');
  }
}
