export async function prepareMedia() {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    throw new Error('Camera and microphone are unavailable in this browser.');
  }
}
