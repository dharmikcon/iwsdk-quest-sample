import type { AudioRenderer, ConvaiClient } from '@convai/web-sdk/vanilla';

export const voiceCopy = {
  offline: ['Voice off', 'Connect before entering VR.', 'Select Nikhil for a chime.'],
  connecting: ['Connecting', 'Allow microphone access.', 'Your mic starts off.'],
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
  let snapshot: VoiceState = { phase: 'offline', active: false, live: false };
  let client: ConvaiClient | undefined;
  let renderer: AudioRenderer | undefined;
  let attempt = 0;
  let busy = false;
  let connecting = false;
  let timeout: number | undefined;
  let unsubscribe: Array<() => void> = [];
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
      title + '. ' + instruction);
    snapshot = { phase: next, active, live };
    for (const listener of listeners) listener(snapshot);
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
    busy = true;
    mic.disabled = true;
    try {
      const audio = current.audioControls;
      await audio.toggleAudio();
    } catch {
      if (current === client) stop('Microphone unavailable. Check browser permissions and reconnect.');
    } finally {
      if (current === client) {
        busy = false;
        refresh();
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
    render('connecting');
    timeout = window.setTimeout(() => stop('Connection timed out. Check your network and retry.'), 45000);
    try {
      // Browser permission prompts can interrupt an immersive session.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach(track => track.stop());
      if (id !== attempt) return;
      const { ConvaiClient, AudioRenderer } = await import('@convai/web-sdk/vanilla');
      if (id !== attempt) return;
      const current = new ConvaiClient({ characterId, apiKey, enableVideo: false,
        enableLipsync: true, blendshapeConfig: { format: 'arkit' },
        startWithAudioOn: false, startWithVideoOn: false, logRtviMessages: false });
      client = current;
      unsubscribe = [
        current.on('disconnected', () => stop('Chat disconnected. Reconnect to try again.')),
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
      const denied = error instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'NotReadableError'].includes(error.name);
      stop(denied ? 'Allow microphone access in browser settings, then retry.' :
        'Could not connect. Check your network, character ID and API key, then retry.');
    }
  };

  const hide = () => { if (document.hidden && (client || connecting)) stop(); };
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
