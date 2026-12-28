import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Vibration } from 'react-native';
import { getCallIceServers, getCallState, getIncomingCall, openCallSocket, sendCallCommand } from '../api';
import { useSession } from '../Session';
import { backgroundCalls } from './backgroundCalls';
import { emitChatEvent } from '../chatEvents';
import { callAudio } from './callAudio';
import { CallOverlay } from './CallOverlay';
import { CallPeer, openLocalMedia, stopLocalMedia } from './CallPeer';
import type { CallEvent, CallKind, CallView, IncomingCall, SignalEvent } from './types';

type CallTarget = { chatId: number; name: string; avatar?: string; kind: CallKind };
type RunningCall = {
  id?: number;
  chatId: number;
  direction: 'outgoing' | 'incoming';
  view: CallView;
  controller: AbortController;
  peer?: CallPeer;
  backgroundMedia?: boolean;
  accepted: boolean;
  timeout?: ReturnType<typeof setTimeout>;
  seenSignals: Set<string>;
  signalQueue: Promise<void>;
};

const Calls = createContext<{ busy: boolean; startCall: (target: CallTarget) => void } | null>(null);
const defaultIce = [{ urls: 'stun:stun.l.google.com:19302' }];

function serverClose(call: RunningCall) {
  if (!call.id) return;
  const type = call.direction === 'incoming' && !call.accepted ? 'voip_call_reject' : 'voip_call_end';
  void sendCallCommand(call.chatId, { type, call_id: call.id }).catch(() => {});
}

function dispose(call: RunningCall) {
  clearTimeout(call.timeout);
  call.controller.abort();
  if (call.backgroundMedia) void backgroundCalls?.stopActiveCall?.().catch(() => {});
  try {
    if (call.peer) call.peer.close();
    else if (call.view.local) stopLocalMedia(call.view.local);
  } finally {
    if (call.view.speakerOn !== undefined) {
      try { callAudio?.stop(); } catch { /* The call has already ended. */ }
    }
  }
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { session, chats } = useSession();
  const [view, setView] = useState<CallView | null>(null);
  const active = useRef<RunningCall | null>(null);
  const lastIncomingId = useRef(0);

  const update = useCallback((call: RunningCall, patch: Partial<CallView>) => {
    if (active.current !== call) return;
    call.view = { ...call.view, ...patch };
    setView(call.view);
  }, []);

  const finish = useCallback((call: RunningCall, message?: string, notify = false) => {
    if (active.current !== call) return;
    active.current = null;
    if (call.direction === 'incoming' && call.id) backgroundCalls?.dismiss(call.id);
    dispose(call);
    if (notify) serverClose(call);
    setView(message ? {
      name: call.view.name, avatar: call.view.avatar, kind: call.view.kind, phase: 'ended', message,
    } : null);
  }, []);

  const connect = useCallback((call: RunningCall) => {
    if (active.current !== call || call.accepted) return;
    call.accepted = true;
    clearTimeout(call.timeout);
    update(call, { phase: 'connecting' });
    call.timeout = setTimeout(() => finish(call, 'Could not connect the call.', true), 25000);
    if (call.direction === 'outgoing') {
      void call.peer?.offer().catch(() => finish(call, 'Could not start the call connection.', true));
    }
  }, [finish, update]);

  const receiveSignal = useCallback((call: RunningCall, event: SignalEvent) => {
    if (!call.accepted || !call.peer || call.id !== event.call_id || call.chatId !== event.chat_id) return;
    const signal = event.signal_data;
    if (!signal || (signal.type === 'offer' && call.direction === 'outgoing')) return;
    const key = event.signal_id ?? JSON.stringify(signal);
    if (call.seenSignals.has(key)) return;
    call.seenSignals.add(key);
    call.signalQueue = call.signalQueue
      .then(() => call.peer?.receive(signal))
      .catch(() => finish(call, 'Could not negotiate the call connection.', true));
  }, [finish]);

  const receiveIncoming = useCallback((event: IncomingCall) => {
    if (active.current || !Number.isSafeInteger(event.call_id) || event.call_id <= lastIncomingId.current ||
      !Number.isSafeInteger(event.chat_id) || event.chat_id < 1) return;
    const expires = Date.parse(event.expires_at);
    if (!Number.isFinite(expires) || expires <= Date.now()) return;
    lastIncomingId.current = event.call_id;
    const call: RunningCall = {
      id: event.call_id, chatId: event.chat_id, direction: 'incoming',
      view: { name: event.caller_name || 'Incoming call', kind: event.call_type === 'video' ? 'video' : 'voice', phase: 'incoming' },
      controller: new AbortController(), accepted: false, seenSignals: new Set(), signalQueue: Promise.resolve(),
    };
    active.current = call;
    setView(call.view);
    if (Platform.OS === 'android' && AppState.currentState === 'active') Vibration.vibrate(300);
    call.timeout = setTimeout(() => finish(call), expires - Date.now());
  }, [finish]);

  const onEvent = useCallback((event: CallEvent) => {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'incoming_call') {
      receiveIncoming(event);
      return;
    }
    const call = active.current;
    if (!call?.id || call.id !== event.call_id || call.chatId !== event.chat_id) return;
    if (event.type === 'call_closed') finish(call);
    if (event.type === 'call_accepted' && call.direction === 'outgoing') connect(call);
    if (event.type === 'voip_webrtc_signal') receiveSignal(call, event);
  }, [connect, finish, receiveIncoming, receiveSignal]);

  const answerFromNotification = useEffectEvent(async (signal: AbortSignal) => {
    if (!session || (AppState.currentState && AppState.currentState !== 'active')) return;
    const answer = backgroundCalls?.takeAnswer();
    if (answer?.accountId !== String(session.account.id) || signal.aborted) return;
    try {
      const incoming = await getIncomingCall(signal);
      if (signal.aborted || AppState.currentState === 'background' || incoming?.call_id !== answer.callId) return;
      receiveIncoming(incoming);
      const call = active.current;
      if (call?.id === answer.callId && call.view.phase === 'incoming') await prepare(call);
    } catch {
      // Keep the foreground call screen available if validation could not complete.
    }
  });

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    let socket: WebSocket | undefined;
    let polling = false;

    async function checkIncoming() {
      if (polling || active.current || controller.signal.aborted) return;
      polling = true;
      try {
        const incoming = await getIncomingCall(controller.signal);
        if (incoming && !controller.signal.aborted) receiveIncoming(incoming);
      } catch {
        // An offline or reconnected session will check again.
      } finally {
        polling = false;
      }
    }

    function sync() {
      if (AppState.currentState && AppState.currentState !== 'active') return;
      if (socket?.readyState === WebSocket.OPEN) return;
      void checkIncoming();
      if (socket?.readyState === WebSocket.CONNECTING) return;
      const next = openCallSocket();
      socket = next;
      next.onopen = () => { void checkIncoming(); };
      next.onmessage = event => {
        if (controller.signal.aborted || typeof event.data !== 'string') return;
        try { const data = JSON.parse(event.data); emitChatEvent(data); onEvent(data); } catch { /* Ignore unrelated messages. */ }
      };
      next.onclose = () => { if (socket === next) socket = undefined; };
    }

    sync();
    void answerFromNotification(controller.signal);
    const interval = setInterval(sync, 4000);
    const answers = backgroundCalls?.addListener('onAnswer', () => {
      void answerFromNotification(controller.signal);
    });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        sync();
        void checkIncoming();
        void answerFromNotification(controller.signal);
      }
    });
    return () => {
      controller.abort();
      clearInterval(interval);
      subscription.remove();
      answers?.remove();
      socket?.close();
      if (active.current) dispose(active.current);
      active.current = null;
    };
  }, [session, onEvent, receiveIncoming]);

  async function followCall(call: RunningCall, callId: number) {
    const { signal } = call.controller;
    while (!signal.aborted) {
      try {
        const data = await getCallState(call.chatId, callId, call.view.phase !== 'connected', signal);
        if (signal.aborted) return;
        if (data.status === 'ongoing') {
          connect(call);
          for (const event of data.signals ?? []) receiveSignal(call, event);
        } else if (data.status === 'expired' || data.status === 'rejected' || data.status === 'completed') {
          finish(call, data.status === 'expired' ? 'No one answered the call.' : undefined);
          return;
        }
      } catch {
        // WebSocket notifications or the next request can recover the call state.
      }
      await new Promise(resolve => setTimeout(resolve, call.view.phase === 'connected' ? 10000 : 900));
    }
  }

  async function prepare(call: RunningCall) {
    if (call.direction === 'incoming' && call.id) backgroundCalls?.dismiss(call.id);
    update(call, { phase: 'starting' });
    const { signal } = call.controller;
    const iceRequest = getCallIceServers(signal).catch(() => []);
    try {
      const local = await openLocalMedia(call.view.kind, signal);
      if (!local) return;
      if (signal.aborted) {
        stopLocalMedia(local);
        return;
      }
      let speakerOn: boolean | undefined;
      try {
        if (callAudio?.start()) speakerOn = false;
      } catch {
        // Allow the call to continue with Android's default routing.
      }
      update(call, { local, speakerOn });
      if (backgroundCalls?.startActiveCall) {
        await backgroundCalls.startActiveCall(call.view.name, call.view.kind === 'video');
        call.backgroundMedia = true;
        if (signal.aborted) {
          await backgroundCalls.stopActiveCall?.();
          return;
        }
      }
      const ice = await iceRequest;
      if (signal.aborted) return;
      call.peer = new CallPeer(local, ice.length ? ice : defaultIce, {
        signal: async description => {
          if (!call.id || !call.accepted || signal.aborted) return;
          await sendCallCommand(call.chatId, { type: 'voip_webrtc_signal', call_id: call.id, signal_data: description });
        },
        stream: remote => update(call, { remote }),
        state: state => {
          if (state === 'connected') {
            clearTimeout(call.timeout);
            update(call, { phase: 'connected' });
          } else if (state === 'disconnected' && call.view.phase === 'connected') {
            update(call, { phase: 'connecting' });
            call.timeout = setTimeout(() => finish(call, 'The call connection was lost.', true), 20000);
          } else if (state === 'failed') {
            finish(call, 'The call connection was lost.', true);
          }
        },
      });

      if (call.direction === 'incoming' && call.id) {
        await sendCallCommand(call.chatId, { type: 'voip_call_accept', call_id: call.id });
        if (signal.aborted) {
          call.accepted = true;
          serverClose(call);
          return;
        }
        connect(call);
        void followCall(call, call.id);
        return;
      }

      const started = await sendCallCommand(call.chatId, { type: 'voip_call_start', call_type: call.view.kind });
      if (!Number.isSafeInteger(started.call_id) || started.call_id < 1) throw new Error('Could not start the call.');
      call.id = started.call_id;
      if (signal.aborted) {
        serverClose(call);
        return;
      }
      update(call, { phase: 'ringing' });
      const remaining = Date.parse(started.expires_at ?? '') - Date.now();
      call.timeout = setTimeout(() => finish(call, 'No one answered the call.', true),
        Number.isFinite(remaining) ? Math.max(0, remaining) : 45000);
      void followCall(call, started.call_id);
    } catch (error) {
      const message = !call.view.local && error instanceof Error && error.message.startsWith('Install the latest')
        ? error.message : call.view.local ? 'Could not start the call.' :
          call.view.kind === 'video' ? 'Allow camera and microphone access to continue.' : 'Allow microphone access to continue.';
      finish(call, message, true);
    }
  }

  function startCall({ chatId, name, avatar, kind }: CallTarget) {
    if (active.current || !session) return;
    const call: RunningCall = {
      chatId, direction: 'outgoing', view: { name, avatar, kind, phase: 'starting' },
      controller: new AbortController(), accepted: false, seenSignals: new Set(), signalQueue: Promise.resolve(),
    };
    active.current = call;
    void prepare(call);
  }

  function end() {
    const call = active.current;
    if (call) finish(call, undefined, true);
    else setView(null);
  }

  function accept() {
    const call = active.current;
    if (call?.view.phase === 'incoming') void prepare(call);
  }

  function toggleTrack(kind: 'audio' | 'video') {
    const call = active.current;
    if (!call?.view.local) return;
    const tracks = kind === 'audio' ? call.view.local.getAudioTracks() : call.view.local.getVideoTracks();
    if (!tracks.length) return;
    const enabled = !tracks[0].enabled;
    for (const track of tracks) track.enabled = enabled;
    update(call, kind === 'audio' ? { muted: !enabled } : { cameraOff: !enabled });
  }

  function toggleSpeaker() {
    const call = active.current;
    if (!call || call.view.speakerOn === undefined) return;
    const enabled = !call.view.speakerOn;
    try {
      if (callAudio?.setSpeaker(enabled)) {
        update(call, { speakerOn: enabled, message: undefined });
        return;
      }
    } catch {
      // Keep the displayed setting when Android rejects the selection.
    }
    update(call, { message: 'Could not switch the call audio output.' });
  }

  const pendingName = view?.phase === 'incoming' ? chats?.find(chat => chat.other_participant?.username === view.name) : undefined;
  return (
    <Calls.Provider value={{ busy: !!view, startCall }}>
      {children}
      {view ? <CallOverlay view={view} onAccept={accept} onEnd={end} onMute={() => toggleTrack('audio')}
        onCamera={() => toggleTrack('video')} onSpeaker={toggleSpeaker}
        avatar={pendingName?.other_participant?.avatar ?? undefined} /> : null}
    </Calls.Provider>
  );
}

export function useCalls() {
  const calls = useContext(Calls);
  if (!calls) throw new Error('CallProvider is missing.');
  return calls;
}
