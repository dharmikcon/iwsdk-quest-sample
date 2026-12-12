import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { ARKIT_ORDER_61, createARKitBlendshapeQueue } from '@convai/web-sdk/lipsync-helpers';
import { FacePlayback, NikhilFace } from '../src/nikhil-face.ts';

const model = await new NodeIO().read('public/nikhil-121.glb');
const mesh = model.getRoot().listMeshes()[0];
const names = mesh.getExtras().targetNames;
const slots = Object.fromEntries(names.map((name, i) => [name, i]));
const rig = () => new NikhilFace(slots, Array(names.length).fill(0));
const pose = values => Float32Array.from(ARKIT_ORDER_61, name => values[name] ?? 0);

test('all 121 real morphs exist and respond to facial input or idle motion', () => {
  const targets = mesh.listPrimitives()[0].listTargets();
  assert.equal(targets.length, 121);
  assert.equal(new Set(names).size, 121);
  for (const target of targets) {
    assert.ok(target.getAttribute('POSITION').getArray().some(x => x !== 0));
  }
  const face = rig();
  const seen = new Set();
  for (const signals of [null, new Float32Array(61).fill(0.35),
    pose({ JawOpen: 0.6, MouthPucker: 0.5, MouthLeft: 0.4, MouthUpperUpLeft: 0.2 }),
    pose({ MouthRight: 0.3, MouthLowerDownLeft: 0.4 })]) {
    face.update(signals, 1 / 60, 0.8, 0);
    face.weights.forEach((value, i) => {
      assert.ok(value >= 0 && value <= 1, names[i]);
      if (value > 0) seen.add(names[i]);
    });
  }
  assert.deepEqual(names.filter(name => !seen.has(name)), []);
});

test('rounding, stretching and closing are independent of volume', () => {
  const face = rig();
  for (const [input, active] of [
    [{ MouthFunnel: 0.7 }, 'V_Tight-O'],
    [{ MouthStretchLeft: 0.8, MouthStretchRight: 0.8 }, 'V_Wide'],
    [{ MouthClose: 0.4 }, 'V_Explosive'],
  ]) {
    face.update(pose({ JawOpen: 0.4, ...input }), 0.25, 0, 1);
    for (const name of ['V_Tight-O', 'V_Wide', 'V_Explosive']) {
      assert.equal(face.weights[slots[name]] > 0.05, name === active, name);
    }
  }
  face.update(pose({ JawOpen: 0.5, TongueOut: 1 }), 0.2, 0, 0);
  assert.ok(face.tongue > 0);
  face.update(null, 0.5, 0, 0);
  assert.ok(face.tongue < 0.001);
  assert.equal(face.weights[slots.A25_Jaw_Open], 0);
});

test('ahead delivery waits for speech, plays at source fps and clears on interruption', () => {
  const queue = createARKitBlendshapeQueue();
  const clock = new FacePlayback();
  const frames = Array.from({ length: 30 }, (_, i) => [...pose({ JawOpen: i / 30 })]);
  queue.startConversation();
  queue.addChunk(frames, { fps: 30, startFrameIndex: 0, responseId: 'reply' });
  assert.equal(clock.sample(queue, 0.5), null);
  assert.equal(queue.length, 30);
  queue.startBotSpeaking();
  for (let i = 0; i < 45; i++) clock.sample(queue, 1 / 90);
  assert.equal(queue.getFramesConsumed(), 15);
  assert.deepEqual(clock.sample(queue, 0.1), new Float32Array(frames[17]));
  queue.interrupt();
  assert.equal(clock.sample(queue, 1 / 90), null);
  assert.equal(clock.sample(undefined, 1 / 90), null);
});
