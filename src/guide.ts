import {
  AnimationMixer, AssetManager, AudioUtils, createSystem, MathUtils, Mesh,
  Object3D, Pressed, Quaternion, Vector3,
} from '@iwsdk/core';
import { Guide } from './guide-component.js';
import { voice } from './voice.js';

export class GuideSystem extends createSystem({
  selected: { required: [Guide, Pressed] },
}) {
  private readonly viewer = new Vector3();
  private readonly position = new Vector3();
  private mixer!: AnimationMixer;
  private nikhil!: Object3D;
  private readonly idleHead = new Quaternion();
  private head!: Object3D;
  private jaw!: Object3D;
  private weights!: number[];
  private lips!: number;
  private blink!: number;
  private nextBlink = 2;
  private speaking = false;
  private mouth = 0;

  init(): void {
    const nikhil = this.world.requireSceneObject('nikhil');
    this.nikhil = nikhil;
    const gltf = AssetManager.getGLTF('nikhil', { shared: true })!;
    this.mixer = new AnimationMixer(nikhil);
    this.mixer.clipAction(gltf.animations.find(clip => clip.name === 'Idle')!).play();

    this.head = nikhil.getObjectByName('CC_Base_Head')!;
    this.jaw = nikhil.getObjectByName('CC_Base_JawRoot')!;
    const face = nikhil.getObjectByProperty('isSkinnedMesh', true) as Mesh;
    const targets = face.morphTargetDictionary!;
    this.weights = face.morphTargetInfluences!;
    this.lips = targets.V_Open;
    this.blink = targets.Eyes_Blink;
    this.weights[targets.Mouth_Smile] = 0.2;

    this.cleanupFuncs.push(
      this.queries.selected.subscribe('qualify', entity => {
        const phase = entity.getValue(Guide, 'voiceState');
        if (phase === 'offline' || phase === 'failed') AudioUtils.play(entity);
      }),
      voice.subscribe(({ phase }) => { this.speaking = phase === 'speaking'; }),
      () => {
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(nikhil);
      },
    );
  }

  update(delta: number): void {
    this.player.head.getWorldPosition(this.viewer);
    this.nikhil.getWorldPosition(this.position);
    this.nikhil.lookAt(this.viewer.x, this.position.y, this.viewer.z);
    this.mixer.update(delta);

    // Keep some of the idle nods while looking at a seated or standing viewer.
    this.head.getWorldPosition(this.position);
    const distance = this.position.distanceTo(this.viewer);
    if (distance > 0.35) {
      this.idleHead.copy(this.head.quaternion);
      this.viewer.y = this.position.y + MathUtils.clamp(
        this.viewer.y - this.position.y - 0.07, -0.4 * distance, 0.4 * distance,
      );
      this.head.lookAt(this.viewer);
      this.head.quaternion.slerp(this.idleHead, 0.2);
    }

    // Nikhil's V_Open shapes the lips. His jaw pivots separately around local Z.
    const target = this.speaking ? Math.min(0.85, voice.outputLevel() * 3.5) : 0;
    this.mouth = MathUtils.damp(this.mouth, target, 20, delta);
    this.jaw.rotation.z = Math.PI / 2 + this.mouth * 0.28;
    this.weights[this.lips] = this.mouth;

    const elapsed = this.mixer.time - this.nextBlink;
    this.weights[this.blink] = Math.max(0, 1 - Math.abs(elapsed - 0.1) / 0.1);
    if (elapsed > 0.2) this.nextBlink = this.mixer.time + MathUtils.randFloat(2.5, 5);
  }
}
