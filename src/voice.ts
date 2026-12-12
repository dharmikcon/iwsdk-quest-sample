import { createSystem, Pressed, UIKitMLAsset, VisibilityState, type UIKit } from '@iwsdk/core';
import type { AudioRenderer, ConvaiClient } from '@convai/web-sdk/vanilla';
import { Robot } from './robot-component.js';

const copy = {
  offline: ['Voice off', 'Connect before entering VR.', 'Select the robot for a chime.'],
  connecting: ['Connecting', 'Allow microphone access.', 'Your mic starts off.'],
  muted: ['Mic off', 'Select the robot to talk.', 'Select again to mute.'],
  ready: ['Mic on', 'Say hello to the robot.', 'Select the robot to mute.'],
  listening: ['Listening', 'Go ahead. I can hear you.', 'Select the robot to mute.'],
  thinking: ['Thinking', 'Getting a reply.', 'Select the robot to mute.'],
  speaking: ['Speaking', 'The robot is replying.', 'Select the robot to mute.'],
  failed: ['Voice unavailable', 'Exit VR to reconnect.', 'Check your key and mic.'],
} as const;

type Phase = keyof typeof copy;

export class VoiceSystem extends createSystem({
  selected: { required: [Robot, Pressed] },
}) {
  init(): void {
    const robot = this.world.requireSceneEntity('robot');
    const panel = this.world.requireSceneObject<UIKitMLAsset>('welcome-panel');
    const station = this.world.requireSceneObject<UIKitMLAsset>('select-label');
    const heading = panel.requireElementById<UIKit.Text>('voice-heading');
    const hint = panel.requireElementById<UIKit.Text>('voice-hint');
    const detail = panel.requireElementById<UIKit.Text>('voice-detail');
    const end = panel.requireElementById('end-chat');
    const micState = station.requireElementById<UIKit.Text>('mic-state');
    const micAction = station.requireElementById<UIKit.Text>('mic-action');
    const form = document.querySelector<HTMLFormElement>('#voice-form')!;
    const character = document.querySelector<HTMLInputElement>('#character')!;
    const key = document.querySelector<HTMLInputElement>('#api-key')!;
    const connect = document.querySelector<HTMLButtonElement>('#connect')!;
    const mic = document.querySelector<HTMLButtonElement>('#mic')!;
    const disconnect = document.querySelector<HTMLButtonElement>('#disconnect')!;
    const status = document.getElementById('voice-status')!;

    let client: ConvaiClient | undefined;
    let renderer: AudioRenderer | undefined;
    let attempt = 0;
    let busy = false;
    let connecting = false;
    let timeout: number | undefined;
    let unsubscribe: Array<() => void> = [];
    const render = (next: Phase, message?: string) => {
      robot.setValue(Robot, 'voiceState', next);
      const [title, instruction, action] = copy[next];
      const audio = connecting ? undefined : client?.audioControls;
      const active = !!audio;
      const live = !!audio && audio.isAudioEnabled && !audio.isAudioMuted;
      heading.setProperties({ text: title, color: live ? '#c8f570' : '#fafaf7' });
      hint.setProperties({ text: instruction });
      detail.setProperties({ text: active && !live && next !== 'muted' ? 'Mic off. Select to talk.' : action });
      micState.setProperties({ text: active ? (live ? 'Mic on' : 'Mic off') : 'Robot',
        color: live ? '#c8f570' : '#fafaf7' });
      micAction.setProperties({ text: active ? (live ? 'Select to mute' : 'Select to talk') :
        (connecting ? 'Connecting...' : 'Select to hear a chime') });
      end.setProperties({ display: active ? 'flex' : 'none' });
      form.hidden = active || connecting;
      connect.disabled = connecting;
      disconnect.hidden = !active && !connecting;
      disconnect.textContent = connecting ? 'Cancel' : 'End chat';
      mic.hidden = !active;
      mic.disabled = busy;
      mic.textContent = live ? 'Mute mic' : 'Turn mic on';
      status.textContent = message ?? (next === 'offline' ? 'Voice is optional. You can explore without it.' :
        title + '. ' + instruction);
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

    let immersive = false;
    const hide = () => { if (document.hidden && (client || connecting)) stop(); };
    form.addEventListener('submit', start);
    mic.addEventListener('click', toggle);
    disconnect.addEventListener('click', endChat);
    end.addEventListener('click', endChat);
    window.addEventListener('pagehide', endChat);
    document.addEventListener('visibilitychange', hide);
    render('offline');
    this.cleanupFuncs.push(
      this.queries.selected.subscribe('qualify', () => { void toggle(); }),
      this.world.visibilityState.subscribe(state => {
        if (state === VisibilityState.NonImmersive && immersive) stop();
        immersive = state !== VisibilityState.NonImmersive;
      }),
      () => form.removeEventListener('submit', start),
      () => mic.removeEventListener('click', toggle),
      () => disconnect.removeEventListener('click', endChat),
      () => end.removeEventListener('click', endChat),
      () => window.removeEventListener('pagehide', endChat),
      () => document.removeEventListener('visibilitychange', hide),
      endChat,
    );
  }
}
