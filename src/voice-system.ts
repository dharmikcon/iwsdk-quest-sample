import { createSystem, Pressed, UIKitMLAsset, VisibilityState, type UIKit } from '@iwsdk/core';
import { Guide } from './guide-component.js';
import { voice, voiceCopy } from './voice.js';

export class VoiceSystem extends createSystem({
  selected: { required: [Guide, Pressed] },
}) {
  init(): void {
    const guide = this.world.requireSceneEntity('explorer');
    const panel = this.world.getSceneObject<UIKitMLAsset>('welcome-panel');
    const station = this.world.getSceneObject<UIKitMLAsset>('select-label');
    const heading = panel?.getElementById<UIKit.Text>('voice-heading');
    const hint = panel?.getElementById<UIKit.Text>('voice-hint');
    const detail = panel?.getElementById<UIKit.Text>('voice-detail');
    const end = panel?.getElementById('end-chat');
    const micState = station?.getElementById<UIKit.Text>('mic-state');
    const micAction = station?.getElementById<UIKit.Text>('mic-action');

    // A cached or incomplete panel should never block guide or browser input.
    const unsubscribe = voice.subscribe(({ phase: next, live, active }) => {
      guide.setValue(Guide, 'voiceState', next);
      const [title, instruction, action] = voiceCopy[next];
      heading?.setProperties({ text: title, color: live ? '#c8f570' : '#fafaf7' });
      hint?.setProperties({ text: instruction });
      detail?.setProperties({ text: active && !live && next !== 'muted' ? 'Mic off. Select to talk.' : action });
      micState?.setProperties({ text: active ? (live ? 'Mic on' : 'Mic off') : 'Explorer',
        color: live ? '#c8f570' : '#fafaf7' });
      micAction?.setProperties({ text: active ? (live ? 'Select to mute' : 'Select to talk') :
        (next === 'connecting' ? 'Connecting...' : 'Select to hear a chime') });
      end?.setProperties({ display: active ? 'flex' : 'none' });
    });

    let immersive = false;
    end?.addEventListener('click', voice.endChat);
    this.cleanupFuncs.push(
      unsubscribe,
      this.queries.selected.subscribe('qualify', () => { void voice.toggle(); }),
      this.world.visibilityState.subscribe(state => {
        if (state === VisibilityState.NonImmersive && immersive) voice.endChat();
        immersive = state !== VisibilityState.NonImmersive;
      }),
      () => end?.removeEventListener('click', voice.endChat),
      voice.endChat,
    );
  }
}
