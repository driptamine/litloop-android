export type CallKind = 'voice' | 'video';

export type IncomingCall = {
  type: 'incoming_call';
  call_id: number;
  chat_id: number;
  caller_name: string;
  call_type: CallKind;
  expires_at: string;
};

export type CallSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | (RTCIceCandidateInit & { type: 'candidate'; candidate: string });

export type SignalEvent = {
  type: 'voip_webrtc_signal';
  call_id: number;
  chat_id: number;
  signal_id?: string;
  signal_data: CallSignal;
};

export type CallEvent = IncomingCall | SignalEvent | {
  type: 'call_accepted' | 'call_closed';
  call_id: number;
  chat_id: number;
};

export type CallStatus = 'initiated' | 'ongoing' | 'completed' | 'rejected' | 'expired';
export type CallPhase = 'incoming' | 'starting' | 'ringing' | 'connecting' | 'connected' | 'ended';

export type CallView = {
  name: string;
  avatar?: string;
  kind: CallKind;
  phase: CallPhase;
  local?: MediaStream;
  remote?: MediaStream;
  muted?: boolean;
  cameraOff?: boolean;
  speakerOn?: boolean;
  message?: string;
};
