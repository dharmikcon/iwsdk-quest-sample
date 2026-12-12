import { createSystem, Pressed, UIKitMLAsset, VisibilityState, type UIKit } from '@iwsdk/core';
import { Guide } from './guide-component.js';
import { voice, voiceCopy } from './voice.js';

export class VoiceSystem extends createSystem({
  selected: { required: [Guide, Pressed] },
}) {
  init(): void {
    const guide = this.world.requireSceneEntity('nikhil');
    const panel = this.world.getSceneObject<UIKitMLAsset>('welcome-panel');
    const station = this.world.getSceneObject<UIKitMLAsset>('select-label');
    const control = this.world.getSceneObject<UIKitMLAsset>('mic-control');
    const toggle = control?.getElementById('mic-toggle');
    const label = control?.getElementById<UIKit.Text>('mic-label');
    const liveIcon = control?.getElementById('live-icon');
    const mutedIcon = control?.getElementById('muted-icon');
    if (toggle) toggle.name = 'mic-toggle';
    const heading = panel?.getElementById<UIKit.Text>('voice-heading');
    const hint = panel?.getElementById<UIKit.Text>('voice-hint');
    const detail = panel?.getElementById<UIKit.Text>('voice-detail');
    const end = panel?.getElementById('end-chat');
    const micState = station?.getElementById<UIKit.Text>('mic-state');
    const micAction = station?.getElementById<UIKit.Text>('mic-action');

    let connected = false;
    let reminder: number | undefined;
    const toggleMic = () => {
      if (connected) {
        void voice.toggle();
      } else if (guide.getValue(Guide, 'voiceState') !== 'connecting') {
        label?.setProperties({ text: 'Connect first' });
        hint?.setProperties({ text: 'Exit to Browser to connect.' });
        clearTimeout(reminder);
        reminder = window.setTimeout(() => {
          label?.setProperties({ text: 'Mic offline' });
          hint?.setProperties({ text: voiceCopy.offline[1] });
        }, 3500);
      }
    };
    toggle?.addEventListener('click', toggleMic);

    // A cached or incomplete panel should never block guide or browser input.
    const unsubscribe = voice.subscribe(({ phase: next, live, active, micPending, micError }) => {
      clearTimeout(reminder);
      guide.setValue(Guide, 'voiceState', next);
      connected = active;
      const micText = micPending ? 'Please wait' : active ? (live ? 'Mute mic' : 'Turn mic on') :
        (next === 'connecting' ? 'Connecting...' : 'Mic offline');
      label?.setProperties({ text: micText, color: live ? '#18220a' : '#fafaf7' });
      toggle?.setProperties({ backgroundColor: live ? '#c8f570' : '#232427' });
      liveIcon?.setProperties({ display: live ? 'flex' : 'none' });
      mutedIcon?.setProperties({ display: live ? 'none' : 'flex' });
      const [title, instruction, action] = voiceCopy[next];
      heading?.setProperties({ text: title, color: live ? '#c8f570' : '#fafaf7' });
      hint?.setProperties({ text: micError ? 'Check browser mic access.' : instruction });
      detail?.setProperties({ text: active && !live && next !== 'muted' ? 'Mic off. Select to talk.' : action });
      micState?.setProperties({ text: active ? (live ? 'Mic on' : 'Mic off') : 'Nikhil',
        color: live ? '#c8f570' : '#fafaf7' });
      micAction?.setProperties({ text: active ? (live ? 'Select to mute' : 'Select to talk') :
        (next === 'connecting' ? 'Connecting...' : 'Select to hear a chime') });
      end?.setProperties({ display: active ? 'flex' : 'none' });
    });

    let immersive = false;
    end?.addEventListener('click', voice.endChat);
    this.cleanupFuncs.push(
      unsubscribe,
      () => clearTimeout(reminder),
      () => toggle?.removeEventListener('click', toggleMic),
      this.queries.selected.subscribe('qualify', () => { void voice.toggle(); }),
      this.world.visibilityState.subscribe(state => {
        if (state === VisibilityState.NonImmersive && immersive) voice.endChat();
        immersive = state !== VisibilityState.NonImmersive;
        if (control) control.visible = immersive;
      }),
      () => end?.removeEventListener('click', voice.endChat),
      voice.endChat,
    );
  }
}
