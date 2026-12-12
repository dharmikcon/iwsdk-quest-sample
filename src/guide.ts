import {
  AnimationMixer, AssetManager, AudioUtils, createSystem, MathUtils, Mesh,
  Object3D, Pressed, Quaternion, Vector3,
} from '@iwsdk/core';
import { Guide } from './guide-component.js';
import { NikhilFace } from './nikhil-face.js';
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
  private face!: NikhilFace;
  private tongue!: Object3D;
  private tongueRest = 0;
  private nextBlink = 2;
  private speaking = false;
  private missingFrames = 0;

  init(): void {
    const nikhil = this.world.requireSceneObject('nikhil');
    this.nikhil = nikhil;
    const gltf = AssetManager.getGLTF('nikhil', { shared: true })!;
    this.mixer = new AnimationMixer(nikhil);
    this.mixer.clipAction(gltf.animations.find(clip => clip.name === 'Idle')!).play();

    this.head = nikhil.getObjectByName('CC_Base_Head')!;
    this.jaw = nikhil.getObjectByName('CC_Base_JawRoot')!;
    const face = nikhil.getObjectByProperty('isSkinnedMesh', true) as Mesh;
    this.face = new NikhilFace(face.morphTargetDictionary!, face.morphTargetInfluences!);
    this.tongue = nikhil.getObjectByName('CC_Base_Tongue03')!;
    this.tongueRest = this.tongue.position.x;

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

    const frame = this.face.playback.sample(voice.blendshapes, delta);
    this.missingFrames = this.speaking && !frame ? this.missingFrames + delta : 0;
    const fallback = this.missingFrames > 0.15 ? voice.outputLevel() : 0;
    const elapsed = this.mixer.time - this.nextBlink;
    const blink = Math.max(0, 1 - Math.abs(elapsed - 0.1) / 0.1);
    if (elapsed > 0.2) this.nextBlink = this.mixer.time + MathUtils.randFloat(2.5, 5);

    // The idle clip keys both bones. Apply speech offsets after the mixer.
    this.jaw.rotation.z = Math.PI / 2 + this.face.update(frame, delta, blink, fallback);
    this.tongue.position.x = this.tongueRest + this.face.tongue * 1.2;
  }
}
