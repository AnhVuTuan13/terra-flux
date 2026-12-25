import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const glossy = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.22 });
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

/** Thêm màu đỉnh, bỏ uv, để các hình khác nhau gộp chung được. */
export function tint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.clone();
  if (m) g.applyMatrix4(m);
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  const c = new THREE.Color(color);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export const merge = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(list)!;

/** Gộp mọi khối đứng yên so với cùng một khớp thành một lưới, để 8 xe không tốn hàng nghìn lệnh vẽ. */
export function bake(root: THREE.Object3D, joints: THREE.Object3D[], keep: THREE.Material[]): void {
  root.updateMatrixWorld(true);
  const moving = new Set([root, ...joints]);
  const groups = new Map<THREE.Object3D, { g: THREE.BufferGeometry[]; m: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || moving.has(o) || keep.includes(o.material as THREE.Material)) return;
    let j: THREE.Object3D = o.parent!;
    while (!moving.has(j)) j = j.parent!;
    const rel = j.matrixWorld.clone().invert().multiply(o.matrixWorld);
    const mat = o.material as THREE.MeshStandardMaterial;
    let b = groups.get(j);
    if (!b) groups.set(j, (b = { g: [], m: [] }));
    (mat.roughness > 0.7 ? b.m : b.g).push(tint(o.geometry as THREE.BufferGeometry, mat.color, rel));
    gone.push(o);
  });
  for (const o of gone) o.removeFromParent();
  for (const [j, b] of groups) {
    for (const [list, mat] of [[b.g, glossy], [b.m, matte]] as const) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      j.add(mesh);
    }
  }
}
