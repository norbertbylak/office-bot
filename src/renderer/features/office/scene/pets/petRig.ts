import {
  AnimationMixer,
  Box3,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

function isMesh(node: Object3D): node is Mesh {
  return node instanceof Mesh;
}

/** A species shares its sampled gait across instances. Only the phase differs per pet. */
export function preparePetRig({ scene, animations }: GLTF) {
  const copy = scene.clone(true);
  copy.updateMatrixWorld(true);
  const box = new Box3().setFromObject(copy, true);
  const center = box.getCenter(new Vector3());
  const parts: Mesh[] = [];
  copy.traverse((node) => {
    if (isMesh(node)) parts.push(node);
  });
  const capture = () => parts.map((part) => part.matrixWorld.clone());
  const rest = capture();
  const gait: Matrix4[][] = [];
  const walk = animations.find((clip) => clip.name === "walk");
  if (walk && walk.duration > 0) {
    const mixer = new AnimationMixer(copy);
    mixer.clipAction(walk).play();
    const samples = Math.ceil(walk.duration * 30);
    for (let frame = 0; frame < samples; frame++) {
      mixer.setTime((frame / samples) * walk.duration);
      copy.updateMatrixWorld(true);
      gait.push(capture());
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(copy);
  }
  return {
    parts,
    center,
    rest,
    gait,
    stride: walk?.duration ?? 0,
    height: box.max.y - box.min.y,
    origin: new Matrix4().makeTranslation(-center.x, -box.min.y, -center.z),
  };
}
