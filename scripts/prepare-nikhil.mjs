import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

// Convai's Reallusion sample stores the rig and its idle motion in separate files.
const revision = '772e8d96349e9361e959f964a16eaf4c3eea464b';
const io = new NodeIO();
async function load(name) {
  const response = await fetch(
    `https://raw.githubusercontent.com/Conv-AI/Reallusion-web/${revision}/public/${name}.glb`,
    { signal: AbortSignal.timeout(90000) },
  );
  if (!response.ok) throw new Error(`Cannot download ${name}.glb (HTTP ${response.status})`);
  return io.readBinary(new Uint8Array(await response.arrayBuffer()));
}

const [model, motion] = await Promise.all([load('nikhil'), load('animations')]);
const root = model.getRoot();
const mesh = root.listMeshes()[0];
const primitive = mesh.listPrimitives()[0];

// Preserve the full Reallusion face rig, including the source target order.
const names = mesh.getExtras().targetNames;
if (names.length !== 121 || new Set(names).size !== 121 || primitive.listTargets().length !== 121) {
  throw new Error('Expected all 121 Nikhil blendshapes');
}
mesh.setWeights(names.map(() => 0));

for (const texture of root.listTextures()) {
  if (texture.getSize()[0] <= 1024) continue;
  const size = texture.getName().includes('Diffuse') ? 2048 : 1024;
  const image = await sharp(texture.getImage()).resize(size).jpeg({
    quality: 92, chromaSubsampling: '4:4:4',
  }).toBuffer();
  texture.setImage(image).setMimeType('image/jpeg');
}

// Replace the one-frame T-pose with the looping Idle clip on matching bones.
for (const animation of root.listAnimations()) {
  for (const channel of animation.listChannels()) channel.dispose();
  for (const sampler of animation.listSamplers()) {
    sampler.getInput()?.dispose();
    sampler.getOutput()?.dispose();
    sampler.dispose();
  }
  animation.dispose();
}
const bones = new Map(root.listNodes().map(node => [node.getName(), node]));
const idle = model.createAnimation('Idle');
const source = motion.getRoot().listAnimations().find(clip => clip.getName() === 'Idle');
const accessors = new Map();
function copy(accessor) {
  if (!accessors.has(accessor)) {
    accessors.set(accessor, model.createAccessor().setBuffer(root.listBuffers()[0])
      .setType(accessor.getType()).setArray(accessor.getArray()));
  }
  return accessors.get(accessor);
}
for (const channel of source.listChannels()) {
  const name = channel.getTargetNode().getName();
  const bone = bones.get(name);
  if (!bone) throw new Error(`Missing Nikhil bone ${name}`);
  const input = channel.getSampler();
  // Give the editor and the first rendered frame a natural standing pose.
  const first = input.getOutput().getElement(0, []);
  switch (channel.getTargetPath()) {
    case 'translation': bone.setTranslation(first); break;
    case 'rotation': bone.setRotation(first); break;
    case 'scale': bone.setScale(first); break;
  }
  const sampler = model.createAnimationSampler().setInterpolation(input.getInterpolation())
    .setInput(copy(input.getInput())).setOutput(copy(input.getOutput()));
  idle.addSampler(sampler).addChannel(model.createAnimationChannel()
    .setSampler(sampler).setTargetNode(bone).setTargetPath(channel.getTargetPath()));
}
await io.write('public/nikhil-121.glb', model);
