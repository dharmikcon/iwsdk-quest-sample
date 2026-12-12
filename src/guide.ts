import {
  AnimationMixer, AssetManager, AudioUtils, createSystem, MathUtils, Mesh,
  Object3D, Pressed, Vector3,
} from '@iwsdk/core';
import { Guide } from './guide-component.js';
import { voice } from './voice.js';

export class GuideSystem extends createSystem({
  selected: { required: [Guide, Pressed] },
}) {
  private readonly viewer = new Vector3();
  private readonly position = new Vector3();
  private readonly mouths: { weights: number[]; index: number }[] = [];
  private mixer!: AnimationMixer;
  private explorer!: Object3D;
  private speaking = false;
  private mouth = 0;

  init(): void {
    const explorer = this.world.requireSceneObject('explorer');
    this.explorer = explorer;
    const gltf = AssetManager.getGLTF('explorer', { shared: true })!;
    this.mixer = new AnimationMixer(explorer);
    // Convai's demo uses the unsuffixed clip for speech and .004 for rest.
    const idle = this.mixer.clipAction(gltf.animations.find(clip => clip.name.endsWith('Layer0.004'))!);
    const talk = this.mixer.clipAction(gltf.animations.find(clip => clip.name.endsWith('Layer0'))!);
    idle.play();
    explorer.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const index = node.morphTargetDictionary?.mouthOpen;
      if (index !== undefined && node.morphTargetInfluences) {
        this.mouths.push({ weights: node.morphTargetInfluences, index });
      }
    });
    this.cleanupFuncs.push(
      this.queries.selected.subscribe('qualify', entity => {
        const phase = entity.getValue(Guide, 'voiceState');
        if (phase === 'offline' || phase === 'failed') AudioUtils.play(entity);
      }),
      voice.subscribe(({ phase }) => {
        const speaking = phase === 'speaking';
        if (speaking === this.speaking) return;
        this.speaking = speaking;
        const from = speaking ? idle : talk;
        const to = speaking ? talk : idle;
        to.reset().play().crossFadeFrom(from, 0.3, false);
      }),
      () => {
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(explorer);
      },
    );
  }

  update(delta: number): void {
    const explorer = this.explorer;
    this.player.head.getWorldPosition(this.viewer);
    explorer.getWorldPosition(this.position);
    this.viewer.y = this.position.y;
    explorer.lookAt(this.viewer);
    this.mixer.update(delta);
    // Explorer provides mouthOpen and mouthSmile, not a full ARKit face rig.
    const target = this.speaking ? Math.min(0.85, voice.outputLevel() * 3.5) : 0;
    this.mouth = MathUtils.damp(this.mouth, target, 20, delta);
    for (const mouth of this.mouths) mouth.weights[mouth.index] = this.mouth;
  }
}
