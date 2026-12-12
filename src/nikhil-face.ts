import type { ConvaiClient } from '@convai/web-sdk/vanilla';
import { ARKIT_ORDER_61 } from '@convai/web-sdk/lipsync-helpers';

type Queue = ConvaiClient['blendshapeQueue'];
const channels = Object.fromEntries(ARKIT_ORDER_61.map((name, i) => [name, i]));

// Convai may deliver a whole reply in advance. Only advance at the audio
// turn's playback rate, independent of headset refresh rate.
export class FacePlayback {
  private queue?: Queue;
  private carry = 0;
  private age = 0;
  private last: Float32Array | null = null;

  sample(queue: Queue | undefined, delta: number): Float32Array | null {
    const interrupted = queue?.consumeNormalizationSignal();
    if (queue !== this.queue || interrupted) {
      this.queue = queue;
      this.carry = this.age = 0;
      this.last = null;
    }
    if (!queue) return null;
    this.age += delta;
    const playing = queue.isBotSpeaking() ||
      (queue.hasReceivedEndSignal() && queue.getFramesConsumed() > 0);
    if (playing && queue.hasFrames()) {
      this.carry += delta * queue.getPlaybackFps();
      const due = Math.floor(this.carry);
      if (due > 0) {
        const count = Math.min(due, queue.length);
        // Apply our own short smoothing envelope to preserve fast syllables.
        const frame = queue.getFrame(count - 1);
        queue.consumeFrames(count);
        this.carry -= due;
        if (frame && frame.length === ARKIT_ORDER_61.length) {
          this.last = frame;
          this.age = 0;
        }
      }
    } else {
      this.carry = 0;
    }
    if (queue.isConversationEnded()) {
      queue.reset();
      this.last = null;
    }
    if (this.age > 0.1 || !playing) this.last = null;
    return this.last;
  }
}

// The 51 numbered Reallusion targets have the same names as ARKit after
// removing their Axx_ prefixes and underscores. TongueOut uses a bone.
export class NikhilFace {
  readonly playback = new FacePlayback();
  private readonly values = new Float32Array(52);
  private readonly direct: [number, number][] = [];
  private readonly target: Float32Array;
  private smile = 0.18;
  private jaw = 0;
  tongue = 0;

  private readonly slots: Record<string, number>;
  readonly weights: number[];

  constructor(slots: Record<string, number>, weights: number[]) {
    this.slots = slots;
    this.weights = weights;
    this.target = new Float32Array(weights.length);
    for (const [name, slot] of Object.entries(slots)) {
      if (!/^A\d\d_/.test(name)) continue;
      const channel = channels[name.slice(4).replace(/_/g, '')];
      if (channel === undefined) throw new Error('Unknown Nikhil channel ' + name);
      this.direct.push([slot, channel]);
    }
    if (this.direct.length !== 51 || weights.length !== 121) {
      throw new Error('Expected the complete Nikhil face rig');
    }
  }

  update(frame: Float32Array | null, delta: number, blink: number, fallback: number): number {
    const v = this.values;
    for (let i = 0; i < v.length; ++i) {
      const value = frame?.[i] ?? 0;
      v[i] = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    }
    const s = this.slots;
    const w = this.target;
    if (!frame) v[channels.JawOpen] = Math.min(0.55, fallback * 2);
    const open = v[channels.JawOpen];
    const close = Math.min(open, v[channels.MouthClose]);
    const press = (v[channels.MouthPressLeft] + v[channels.MouthPressRight]) * 0.5;
    const gap = (open - close) * (1 - press);
    const funnel = v[channels.MouthFunnel];
    const pucker = v[channels.MouthPucker];
    const stretch = (v[channels.MouthStretchLeft] + v[channels.MouthStretchRight]) * 0.5;
    const upper = (v[channels.MouthUpperUpLeft] + v[channels.MouthUpperUpRight]) * 0.5;
    const lower = (v[channels.MouthLowerDownLeft] + v[channels.MouthLowerDownRight]) * 0.5;
    const dental = v[channels.MouthRollLower] * (1 - gap);
    const seal = Math.max(press, close);
    const side = v[channels.MouthLeft] - v[channels.MouthRight];
    const sneer = Math.min(v[channels.NoseSneerLeft], v[channels.NoseSneerRight]);
    const puff = v[channels.CheekPuff];
    const inner = v[channels.BrowInnerUp];

    // Reserve part of each motion for the overlapping expression and speech
    // shapes below. Applying duplicate shapes at full strength distorts lips.
    v[channels.MouthClose] = close;
    for (let i = 0; i < this.direct.length; ++i) {
      const binding = this.direct[i];
      w[binding[0]] = 0.8 * v[binding[1]];
    }
    w[s.V_Open] = gap * 0.3;
    w[s.V_Explosive] = seal * 0.22;
    w[s.V_Dental_Lip] = dental * 0.32;
    w[s['V_Tight-O']] = funnel * 0.2;
    w[s.V_Tight] = pucker * 0.18;
    w[s.V_Wide] = stretch * 0.28;
    w[s.V_Affricate] = funnel * (1 - gap) * upper * 0.25;
    w[s.V_Lip_Open] = gap * 0.14;

    w[s.Brow_Raise_Inner_Left] = w[s.Brow_Raise_Inner_Right] = inner * 0.16;
    w[s.Brow_Raise_Outer_Left] = v[channels.BrowOuterUpLeft] * 0.16;
    w[s.Brow_Raise_Outer_Right] = v[channels.BrowOuterUpRight] * 0.16;
    w[s.Brow_Raise_Left] = inner * v[channels.BrowOuterUpLeft] * 0.08;
    w[s.Brow_Raise_Right] = inner * v[channels.BrowOuterUpRight] * 0.08;
    w[s.Brow_Drop_Left] = v[channels.BrowDownLeft] * 0.16;
    w[s.Brow_Drop_Right] = v[channels.BrowDownRight] * 0.16;
    w[s.Eye_Blink_L] = v[channels.EyeBlinkLeft] * 0.2;
    w[s.Eye_Blink_R] = v[channels.EyeBlinkRight] * 0.2;
    w[s.Eyes_Blink] = blink * (1 - Math.max(v[channels.EyeBlinkLeft], v[channels.EyeBlinkRight]));
    w[s.Eye_Wide_L] = v[channels.EyeWideLeft] * 0.18;
    w[s.Eye_Wide_R] = v[channels.EyeWideRight] * 0.18;
    w[s.Eye_Squint_L] = v[channels.EyeSquintLeft] * 0.18;
    w[s.Eye_Squint_R] = v[channels.EyeSquintRight] * 0.18;
    w[s.Nose_Scrunch] = sneer * 0.1;
    w[s.Nose_Flanks_Raise] = sneer * 0.1;
    w[s.Nose_Flank_Raise_L] = v[channels.NoseSneerLeft] * 0.15;
    w[s.Nose_Flank_Raise_R] = v[channels.NoseSneerRight] * 0.15;
    w[s.Nose_Nostrils_Flare] = sneer * 0.18;
    w[s.Cheek_Raise_L] = v[channels.CheekSquintLeft] * 0.18;
    w[s.Cheek_Raise_R] = v[channels.CheekSquintRight] * 0.18;
    w[s.Cheeks_Suck] = pucker * (1 - puff) * 0.12;
    w[s.Cheek_Blow_L] = w[s.Cheek_Blow_R] = puff * 0.2;
    this.smile += ((frame || fallback ? 0 : 0.18) - this.smile) * (1 - Math.exp(-16 * delta));
    w[s.Mouth_Smile] = this.smile;
    w[s.Mouth_Smile_L] = v[channels.MouthSmileLeft] * 0.2;
    w[s.Mouth_Smile_R] = v[channels.MouthSmileRight] * 0.2;
    w[s.Mouth_Frown] = Math.min(v[channels.MouthFrownLeft], v[channels.MouthFrownRight]) * 0.1;
    w[s.Mouth_Frown_L] = v[channels.MouthFrownLeft] * 0.14;
    w[s.Mouth_Frown_R] = v[channels.MouthFrownRight] * 0.14;
    w[s.Mouth_Blow] = puff * funnel * 0.12;
    w[s.Mouth_Pucker] = pucker * (1 - gap) * 0.09;
    w[s.Mouth_Pucker_Open] = pucker * gap * 0.15;
    w[s.Mouth_Widen] = stretch * 0.16;
    w[s.Mouth_Widen_Sides] = stretch * 0.12;
    w[s.Mouth_Dimple_L] = v[channels.MouthDimpleLeft] * 0.2;
    w[s.Mouth_Dimple_R] = v[channels.MouthDimpleRight] * 0.2;
    w[s.Mouth_Plosive] = seal * 0.15;
    w[s.Mouth_Lips_Tight] = press * 0.18;
    w[s.Mouth_Lips_Tuck] = Math.min(v[channels.MouthRollUpper], v[channels.MouthRollLower]) * 0.15;
    w[s.Mouth_Lips_Open] = gap * 0.08;
    w[s.Mouth_Lips_Part] = gap * 0.12;
    w[s.Mouth_Bottom_Lip_Down] = lower * 0.12;
    w[s.Mouth_Top_Lip_Up] = upper * 0.15;
    w[s.Mouth_Top_Lip_Under] = v[channels.MouthRollUpper] * 0.18;
    w[s.Mouth_Bottom_Lip_Under] = v[channels.MouthRollLower] * 0.12;
    w[s.Mouth_Snarl_Upper_L] = v[channels.NoseSneerLeft] * upper * 0.18;
    w[s.Mouth_Snarl_Upper_R] = v[channels.NoseSneerRight] * upper * 0.18;
    w[s.Mouth_Snarl_Lower_L] = v[channels.NoseSneerLeft] * lower * 0.12;
    w[s.Mouth_Snarl_Lower_R] = v[channels.NoseSneerRight] * lower * 0.12;
    w[s.Mouth_Bottom_Lip_Bite] = dental * 0.15;
    w[s.Mouth_Down] = Math.max(0, lower - upper) * 0.1;
    w[s.Mouth_Up] = Math.max(0, upper - lower) * 0.1;
    w[s.Mouth_L] = Math.max(0, side) * 0.2;
    w[s.Mouth_R] = Math.max(0, -side) * 0.2;
    w[s.Mouth_Lips_Jaw_Adjust] = close * 0.12;
    w[s.Mouth_Bottom_Lip_Trans] = v[channels.JawForward] * 0.12;
    w[s.Mouth_Skewer] = Math.abs(side) * gap * 0.08;
    w[s.Mouth_Open] = gap * 0.08;
    const tongue = v[channels.TongueOut];
    w[s.T10_Tongue_Bulge_Left] = tongue * (1 - gap) * (1 + side) * 0.18;
    w[s.T11_Tongue_Bulge_Right] = tongue * (1 - gap) * (1 - side) * 0.18;

    const amount = 1 - Math.exp(-(frame ? 70 : 30) * delta);
    for (let i = 0; i < w.length; ++i) {
      // Snap to zero so inactive morphs can be skipped by the vertex shader.
      const next = this.weights[i] + (w[i] - this.weights[i]) * amount;
      this.weights[i] = next < 0.0001 ? 0 : next;
    }
    this.tongue += (tongue * gap - this.tongue) * amount;
    this.jaw += (open * 0.38 - this.jaw) * amount;
    return this.jaw;
  }
}
