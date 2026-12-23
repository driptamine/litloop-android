import { prepareMedia } from './prepareMedia';
import type { CallKind, CallSignal } from './types';

export function stopLocalMedia(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
  const nativeStream = stream as MediaStream & { release?: () => void };
  nativeStream.release?.();
}

export async function openLocalMedia(kind: CallKind, signal: AbortSignal) {
  await prepareMedia();
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: kind === 'video' ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false,
  });
  if (signal.aborted) {
    stopLocalMedia(stream);
    return;
  }
  if (!stream.getAudioTracks().length || (kind === 'video' && !stream.getVideoTracks().length)) {
    stopLocalMedia(stream);
    throw new Error('Camera or microphone access was denied.');
  }
  return stream;
}

type PeerEvents = {
  signal: (signal: CallSignal) => Promise<void>;
  stream: (stream: MediaStream) => void;
  state: (state: RTCPeerConnectionState) => void;
};

export class CallPeer {
  private readonly connection: RTCPeerConnection;
  private readonly events: PeerEvents;
  private readonly local: MediaStream;
  private fallbackRemote?: MediaStream;
  private candidates: RTCIceCandidateInit[] = [];
  private disposed = false;

  constructor(local: MediaStream, iceServers: RTCIceServer[], events: PeerEvents) {
    this.local = local;
    this.events = events;
    const connection = this.connection = new RTCPeerConnection({ iceServers });
    for (const track of local.getTracks()) connection.addTrack(track, local);
    connection.addEventListener('connectionstatechange', () => {
      if (!this.disposed) events.state(connection.connectionState);
    });
    connection.addEventListener('icecandidate', ({ candidate }) => {
      if (!candidate || !candidate.candidate || this.disposed) return;
      events.signal({ ...candidate.toJSON(), candidate: candidate.candidate, type: 'candidate' }).catch(() => {});
    });
    connection.addEventListener('track', ({ streams, track }) => {
      if (this.disposed) return;
      if (streams[0]) {
        events.stream(streams[0]);
      } else {
        const fallback = this.fallbackRemote ??= new MediaStream();
        fallback.addTrack(track);
        events.stream(fallback);
      }
    });
  }

  async offer() {
    await this.sendDescription(await this.connection.createOffer(), 'offer');
  }

  async receive(signal: CallSignal) {
    if (this.disposed) return;
    const connection = this.connection;
    if (signal.type === 'candidate') {
      if (!signal.candidate) return;
      if (!connection.remoteDescription) this.candidates.push(signal);
      else await this.addCandidate(signal);
      return;
    }

    if (!signal.sdp) return;
    if (signal.type === 'offer' && connection.signalingState !== 'stable') return;
    if (signal.type === 'answer' && connection.signalingState !== 'have-local-offer') return;
    await connection.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
    if (this.disposed) return;
    for (const candidate of this.candidates.splice(0)) await this.addCandidate(candidate);
    if (signal.type === 'offer' && !this.disposed) {
      await this.sendDescription(await connection.createAnswer(), 'answer');
    }
  }

  private async sendDescription(description: RTCSessionDescriptionInit, type: 'offer' | 'answer') {
    if (this.disposed) return;
    await this.connection.setLocalDescription(description);
    const sdp = this.connection.localDescription?.sdp;
    if (!this.disposed && sdp) await this.events.signal({ type, sdp });
  }

  private async addCandidate(candidate: RTCIceCandidateInit) {
    try {
      if (!this.disposed) await this.connection.addIceCandidate(candidate);
    } catch {
      // A stale or rejected candidate does not invalidate the other routes.
    }
  }

  close() {
    if (this.disposed) return;
    this.disposed = true;
    this.connection.close();
    stopLocalMedia(this.local);
  }
}
