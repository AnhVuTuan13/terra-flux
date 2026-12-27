import * as THREE from 'three';

type P = readonly [number, number, number];
export const v = (p: P): THREE.Vector3 => new THREE.Vector3(...p);

/** Nhựa bóng như đồ chơi. */
export function plastic(color: number, rough = 0.38): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.7, clearcoatRoughness: 0.22 });
}

export function soft(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
}

function add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Ống uốn: các đoạn thẳng, góc bo tròn bán kính `bend`. */
export function pipe(parent: THREE.Object3D, mat: THREE.Material, pts: P[], r = 0.045, bend = 0.16, closed = false): void {
  const p = pts.map(v);
  const n = p.length;
  const path = new THREE.CurvePath<THREE.Vector3>();
  const cut = (i: number, to: number): THREE.Vector3 => {
    const a = p[i]!;
    const d = p[to]!.clone().sub(a);
    return a.clone().addScaledVector(d.clone().normalize(), Math.min(bend, d.length() * 0.48));
  };
  let from = closed ? cut(0, 1) : p[0]!;
  const start = from;
  for (let i = 1; i < (closed ? n + 1 : n); i++) {
    const k = i % n;
    if (!closed && i === n - 1) {
      path.add(new THREE.LineCurve3(from, p[k]!));
      break;
    }
    const inn = cut(k, (k - 1 + n) % n);
    const out = k === 0 ? start : cut(k, (k + 1) % n);
    path.add(new THREE.LineCurve3(from, inn));
    path.add(new THREE.QuadraticBezierCurve3(inn, p[k]!, out));
    from = out;
  }
  add(parent, new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, n > 9 ? n * 3 : Math.max(8, n * 6), r, r < 0.03 ? 6 : 8, closed), mat);
  if (!closed) for (const e of [p[0]!, p[n - 1]!]) add(parent, new THREE.SphereGeometry(r, 10, 8), mat).position.copy(e);
}

const spheres = new Map<number, THREE.SphereGeometry>();
/** Bi nhỏ dùng ít tam giác hơn. */
function sphereFor(r: number): THREE.SphereGeometry {
  const n = r < 0.06 ? 8 : r < 0.13 ? 12 : r < 0.25 ? 16 : 24;
  let g = spheres.get(n);
  if (!g) spheres.set(n, (g = new THREE.SphereGeometry(1, n, Math.round(n * 0.7))));
  return g;
}

export function ball(parent: THREE.Object3D, mat: THREE.Material, at: P, size: P | number): THREE.Mesh {
  const m = add(parent, sphereFor(typeof size === 'number' ? size : Math.max(...size)), mat);
  m.position.set(...at);
  if (typeof size === 'number') m.scale.setScalar(size);
  else m.scale.set(...size);
  return m;
}

/** Khối tròn xoay quanh trục y theo các cặp [bán kính, cao]. */
export function lathe(parent: THREE.Object3D, mat: THREE.Material, prof: [number, number][], seg = 26): THREE.Mesh {
  return add(parent, new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);
}

export function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, at: P = [0, 0, 0]): THREE.Mesh {
  const m = add(parent, geo, mat);
  m.position.set(...at);
  return m;
}

/** Tay, chân: ống nối hai điểm, đặt lại mỗi khung hình. */
export class Limb {
  readonly mesh: THREE.Mesh;
  constructor(parent: THREE.Object3D, mat: THREE.Material, r: number) {
    this.mesh = add(parent, new THREE.CylinderGeometry(r, r, 1, 14), mat);
  }
  set(a: THREE.Vector3, b: THREE.Vector3): void {
    const d = b.clone().sub(a);
    this.mesh.position.copy(a).addScaledVector(d, 0.5);
    this.mesh.scale.y = d.length();
    this.mesh.quaternion.setFromUnitVectors(UP, d.normalize());
  }
}
const UP = new THREE.Vector3(0, 1, 0);
