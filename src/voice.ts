import type { AudioRenderer, ConvaiClient } from '@convai/web-sdk/vanilla';

export const voiceCopy = {
  offline: ['Voice off', 'Connect before entering VR.', 'Select Nikhil for a chime.'],
  connecting: ['Connecting', 'Joining Convai.', 'Your mic starts off.'],
  muted: ['Mic off', 'Select Nikhil to talk.', 'Select again to mute.'],
  ready: ['Mic on', 'Say hello to Nikhil.', 'Select Nikhil to mute.'],
  listening: ['Listening', 'Go ahead. I can hear you.', 'Select Nikhil to mute.'],
  thinking: ['Thinking', 'Getting a reply.', 'Select Nikhil to mute.'],
  speaking: ['Speaking', 'Nikhil is replying.', 'Select Nikhil to mute.'],
  failed: ['Voice unavailable', 'Exit VR to reconnect.', 'Check your key and mic.'],
} as const;

type Phase = keyof typeof voiceCopy;

interface VoiceState {
  phase: Phase;
  active: boolean;
  live: boolean;
  micPending: boolean;
  micError?: boolean;
}

type ConnectStage = 'loading' | 'convai' | 'room';
const progress = {
  loading: 'Loading Convai voice…',
  convai: 'Contacting Convai…',
  room: 'Joining the voice room…',
};

// SDK messages may contain private request details. Only display fixed text.
function connectionFailure(stage: ConnectStage, error?: unknown): string {
  if (stage === 'loading') return 'Voice software did not load. Reload the page and retry.';
  if (stage === 'room') return 'Could not join the voice room. Try another Wi-Fi network or a hotspot.';
  const message = error instanceof Error ? error.message : '';
  if (/401|403|unauthori[sz]ed|forbidden|invalid credentials|api[ _-]?key/i.test(message)) {
    return 'Convai rejected the credentials. Check the API key and character access.';
  }
  if (/quota|credits|usage limit|rate limit|429/i.test(message)) {
    return 'Convai usage limit reached. Check your credits or retry later.';
  }
  if (/character|404/i.test(message)) return 'Check the Convai character ID and access to that character.';
  if (!error || /fetch|network|timeout/i.test(message)) {
    return 'Convai did not respond. Check your internet connection and retry.';
  }
  return 'Could not connect to Convai. Check your character ID and API key, then retry.';
}

function microphoneFailure(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Mic off. Allow microphone access for this site and Quest Browser, then try Turn mic on again.';
  }
  if (name === 'NotFoundError') return 'Mic off. Quest Browser could not find a microphone.';
  return 'Mic off. Close other apps using the microphone, then try Turn mic on again.';
}

// This form must work even if WebGL or the scene assets are unavailable.
function setupVoice() {
  const form = document.querySelector<HTMLFormElement>('#voice-form')!;
  const character = document.querySelector<HTMLInputElement>('#character')!;
  const key = document.querySelector<HTMLInputElement>('#api-key')!;
  const connect = document.querySelector<HTMLButtonElement>('#connect')!;
  const mic = document.querySelector<HTMLButtonElement>('#mic')!;
  const disconnect = document.querySelector<HTMLButtonElement>('#disconnect')!;
  const status = document.getElementById('voice-status')!;

  const listeners = new Set<(state: VoiceState) => void>();
  let snapshot: VoiceState = { phase: 'offline', active: false, live: false, micPending: false };
  let client: ConvaiClient | undefined;
  let renderer: AudioRenderer | undefined;
  let attempt = 0;
  let busy = false;
  let connecting = false;
  let timeout: number | undefined;
  let unsubscribe: Array<() => void> = [];
  const publish = (state: VoiceState) => {
    snapshot = state;
    for (const listener of listeners) listener(state);
  };
  const render = (next: Phase, message?: string) => {
    const [title, instruction] = voiceCopy[next];
    const audio = connecting ? undefined : client?.audioControls;
    const active = !!audio;
    const live = !!audio && audio.isAudioEnabled && !audio.isAudioMuted;
    form.hidden = active || connecting;
    connect.disabled = connecting;
    disconnect.hidden = !active && !connecting;
    disconnect.textContent = connecting ? 'Cancel' : 'End chat';
    mic.hidden = !active;
    mic.disabled = busy;
    mic.textContent = live ? 'Mute mic' : 'Turn mic on';
    status.textContent = message ?? (next === 'offline' ? 'Voice is optional. You can explore without it.' :
      next === 'muted' ? 'Connected. Mic off. Select Turn mic on before entering VR.' :
      title + '. ' + instruction);
    publish({ phase: next, active, live, micPending: busy, micError: next === 'muted' && !!message });
  };

  const stop = (reason?: string) => {
    ++attempt;
    key.value = '';
    if (!reason) character.value = '';
    clearTimeout(timeout);
    for (const off of unsubscribe) off();
    unsubscribe = [];
    renderer?.destroy();
    renderer = undefined;
    const previous = client;
    client = undefined;
    busy = connecting = false;
    if (previous) void previous.disconnect().catch(() => {});
    render(reason ? 'failed' : 'offline', reason);
  };
  const endChat = () => stop();
  let lastPhase: Phase | undefined;
  let lastMuted: boolean | undefined;
  const refresh = () => {
    if (!client || connecting) return;
    const audio = client.audioControls;
    const state = client.state.agentState;
    const muted = audio.isAudioMuted || !audio.isAudioEnabled;
    const next = state === 'speaking' || state === 'thinking' ? state :
      muted ? 'muted' :
      state === 'listening' ? 'listening' : 'ready';
    mic.disabled = busy;
    if (next === lastPhase && muted === lastMuted) return;
    lastPhase = next;
    lastMuted = muted;
    render(next);
  };
  const toggle = async () => {
    if (connecting || busy || !client) return;
    const current = client;
    const enabling = !snapshot.live;
    busy = true;
    mic.disabled = true;
    publish({ ...snapshot, micPending: true, micError: false });
    status.textContent = enabling ? 'Connected. Starting microphone…' : 'Muting microphone…';
    timeout = window.setTimeout(() => {
      if (current === client) stop('Microphone timed out. Close other apps using the mic and reconnect.');
    }, 20000);
    try {
      await current.audioControls.toggleAudio();
    } catch (error) {
      if (current !== client) return;
      if (!enabling || current.room.localParticipant.isMicrophoneEnabled) {
        stop('Microphone control failed. Chat ended for privacy. Reconnect to try again.');
        return;
      }
      // Permission denial should not require pasting the API key again.
      render('muted', microphoneFailure(error));
    } finally {
      if (current === client) {
        clearTimeout(timeout);
        busy = false;
        if (document.hidden) stop();
        else {
          refresh();
          if (snapshot.micPending) publish({ ...snapshot, micPending: false });
        }
      } else {
        await current.disconnect().catch(() => {});
      }
    }
  };
  const start = async (event: SubmitEvent) => {
    event.preventDefault();
    if (client || connecting) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Microphone unavailable. Open the HTTPS page directly in Quest Browser.';
      return;
    }
    const apiKey = key.value.trim();
    const characterId = character.value.trim();
    if (!apiKey || !characterId) {
      status.textContent = 'Enter both a character ID and a Convai API key.';
      return;
    }
    key.value = '';
    const id = ++attempt;
    connecting = true;
    lastPhase = undefined;
    let stage: ConnectStage = 'loading';
    const advance = (next: ConnectStage) => {
      stage = next;
      render('connecting', progress[next]);
      clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        if (id === attempt) stop(connectionFailure(stage));
      }, next === 'room' ? 30000 : 20000);
    };
    advance('loading');
    try {
      // Connect muted. Only Turn mic on or selecting the avatar opens the mic.
      // A separate getUserMedia probe can hang even before the SDK starts.
      const { ConvaiClient, AudioRenderer } = await import('@convai/web-sdk/vanilla');
      if (id !== attempt) return;
      const current = new ConvaiClient({ characterId, apiKey, enableVideo: false,
        enableLipsync: true, blendshapeConfig: { format: 'arkit' },
        startWithAudioOn: false, startWithVideoOn: false, logRtviMessages: false });
      client = current;
      advance('convai');
      const onRoomState = (state: string) => {
        if (current === client && connecting && state === 'connecting') advance('room');
      };
      current.room.on('connectionStateChanged', onRoomState);
      unsubscribe = [
        () => current.room.off('connectionStateChanged', onRoomState),
        current.on('disconnected', () => {
          if (current === client) stop(connecting ? connectionFailure(stage) : 'Chat disconnected. Reconnect to try again.');
        }),
        current.on('stateChange', refresh),
        current.on('audioStateChange', refresh),
      ];
      await current.connect();
      if (id !== attempt) {
        await current.disconnect();
        return;
      }
      if (!current.state.isConnected) throw new Error('Connection unavailable');
      renderer = new AudioRenderer(current.room);
      clearTimeout(timeout);
      connecting = false;
      refresh();
    } catch (error) {
      if (id !== attempt) return;
      stop(connectionFailure(stage, error));
    }
  };

  const hide = () => {
    // A system permission dialog can briefly hide the tab during mic startup.
    // The toggle checks visibility again when it settles. Page exit always stops.
    if (document.hidden && (client || connecting) && !(busy && !snapshot.live)) stop();
  };
  form.addEventListener('submit', start);
  mic.addEventListener('click', toggle);
  disconnect.addEventListener('click', endChat);
  window.addEventListener('pagehide', endChat);
  document.addEventListener('visibilitychange', hide);
  render('offline');
  return {
    toggle,
    endChat,
    get blendshapes() { return client?.blendshapeQueue; },
    outputLevel() {
      let level = 0;
      client?.room.remoteParticipants.forEach(participant => {
        level = Math.max(level, participant.audioLevel);
      });
      return level;
    },
    subscribe(listener: (state: VoiceState) => void) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    dispose() {
      form.removeEventListener('submit', start);
      mic.removeEventListener('click', toggle);
      disconnect.removeEventListener('click', endChat);
      window.removeEventListener('pagehide', endChat);
      document.removeEventListener('visibilitychange', hide);
      listeners.clear();
      endChat();
    },
  };
}

export const voice = setupVoice();
if (import.meta.hot) import.meta.hot.dispose(voice.dispose);
