import * as THREE from 'three';
import type { DriverId } from '../../shared/net.ts';
import { ball, lathe, mesh, pipe, plastic, soft } from './shapes.ts';


export interface DriverSpec {
  name: string;
  frame: number;
  accent: number;
  skin: number;
  hand: number;
  shirt: number;
}

export const DRIVERS: Record<DriverId, DriverSpec> = {
  ech: { name: 'Ếch', frame: 0xffc414, accent: 0xff5a36, skin: 0x62c93a, hand: 0x62c93a, shirt: 0xff5a36 },
  cao: { name: 'Cáo', frame: 0x18b7a6, accent: 0xfff1d6, skin: 0xff7b22, hand: 0x5a2d1c, shirt: 0x2b5fb0 },
  tete: { name: 'Tê tê', frame: 0xf0433a, accent: 0xffd23f, skin: 0xe9b98a, hand: 0xe9b98a, shirt: 0x3c8f5a },
  noc: { name: 'Cá nóc', frame: 0x3e8bff, accent: 0xff7fb0, skin: 0xffd84a, hand: 0xffa92e, shirt: 0xff7fb0 },
};

export interface Head {
  root: THREE.Group;
  /** Tai, vây, đuôi: phần đung đưa theo xe. */
  flap: THREE.Object3D[];
  tail: THREE.Object3D | null;
  lids: THREE.Object3D[];
}

const white = plastic(0xffffff, 0.2);
const black = plastic(0x15151c, 0.15);
const blush = soft(0xff8f8f);

function eye(root: THREE.Object3D, lids: THREE.Object3D[], x: number, y: number, z: number, r: number, turn: number): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = turn;
  ball(g, white, [0, 0, 0], [r, r * 1.12, r * 0.6]);
  ball(g, black, [-Math.sign(x) * r * 0.12, 0, r * 0.34], [r * 0.62, r * 0.74, r * 0.36]);
  ball(g, white, [-Math.sign(x) * r * 0.12 + r * 0.16, r * 0.3, r * 0.6], r * 0.17);
  root.add(g);
  lids.push(g);
}

function smile(root: THREE.Object3D, at: [number, number, number], r: number, arc: number, tilt = 0): void {
  const m = mesh(root, new THREE.TorusGeometry(r, 0.014, 8, 24, arc), black, at);
  m.rotation.set(tilt, 0, -Math.PI / 2 - arc / 2);
}

export function buildHead(id: DriverId): Head {
  const root = new THREE.Group();
  const flap: THREE.Object3D[] = [];
  const lids: THREE.Object3D[] = [];
  let tail: THREE.Object3D | null = null;
  const s = DRIVERS[id];
  const skin = plastic(s.skin, 0.5);

  if (id === 'ech') {
    const belly = plastic(0xe9f7b0, 0.5);
    ball(root, skin, [0, 0.32, 0], [0.5, 0.38, 0.42]);
    ball(root, belly, [0, 0.2, 0.055], [0.455, 0.25, 0.375]);
    for (const x of [-0.25, 0.25]) {
      ball(root, skin, [x, 0.66, 0.08], 0.19);
      eye(root, lids, x, 0.68, 0.2, 0.145, x * 0.5);
      ball(root, blush, [x * 1.42, 0.3, 0.32], [0.07, 0.045, 0.04]);
    }
    // Miệng rộng vẽ theo đúng mặt cong của đầu.
    const lip = Array.from({ length: 13 }, (_, i): [number, number, number] => {
      const k = i / 6 - 1;
      const x = k * 0.29;
      const y = 0.2 + 0.09 * k * k;
      const on = (cy: number, cz: number, a: number, b: number, c: number): number => cz + c * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - ((y - cy) / b) ** 2));
      return [x, y, Math.max(on(0.32, 0, 0.5, 0.38, 0.42), on(0.2, 0.055, 0.455, 0.25, 0.375)) + 0.004];
    });
    pipe(root, black, lip, 0.014, 0.02);
    for (const x of [-0.05, 0.05]) ball(root, black, [x, 0.42, 0.42], 0.014);
  } else if (id === 'cao') {
    const cream = plastic(0xfff1df, 0.55);
    const dark = plastic(0x5a2d1c, 0.5);
    ball(root, skin, [0, 0.36, 0], [0.46, 0.4, 0.4]);
    for (const x of [-1, 1]) {
      ball(root, cream, [x * 0.21, 0.24, 0.16], [0.24, 0.2, 0.25]);
      const ear = new THREE.Group();
      ear.position.set(x * 0.28, 0.64, -0.02);
      ear.rotation.z = -x * 0.3;
      lathe(ear, skin, [[0, 0.44], [0.035, 0.42], [0.11, 0.22], [0.17, 0.02], [0.16, -0.08], [0, -0.1]]).scale.z = 0.6;
      const inner = lathe(ear, dark, [[0, 0.31], [0.03, 0.28], [0.1, 0.06], [0, 0]]);
      inner.scale.z = 0.35;
      inner.position.z = 0.077;
      root.add(ear);
      flap.push(ear);
      eye(root, lids, x * 0.18, 0.42, 0.345, 0.115, x * 0.35);
    }
    ball(root, cream, [0, 0.24, 0.38], [0.14, 0.11, 0.2]);
    ball(root, black, [0, 0.29, 0.56], [0.055, 0.042, 0.04]);
    smile(root, [0, 0.22, 0.545], 0.055, 2.2, 0.35);
    tail = new THREE.Group();
    const t = lathe(tail, skin, [[0, 0], [0.09, 0.08], [0.2, 0.34], [0.22, 0.55], [0.17, 0.75]]);
    const tip = lathe(tail, cream, [[0.17, 0.75], [0.11, 0.89], [0.03, 1], [0, 1.01]]);
    t.material = skin;
    tip.material = cream;
  } else if (id === 'tete') {
    const scale = plastic(0x8a5530, 0.45);
    const scale2 = plastic(0xa86c3e, 0.45);
    ball(root, skin, [0, 0.33, 0.03], [0.42, 0.36, 0.38]);
    // Mũ vảy: ba tầng vảy xếp lợp từ trán ra gáy.
    ball(root, scale, [0, 0.4, -0.06], [0.46, 0.38, 0.4]);
    for (let row = 0; row < 5; row++) {
      const n = 4 + row * 2;
      const lat = 0.12 + row * 0.34;
      for (let i = 0; i < n; i++) {
        const a = Math.PI + (i / (n - 1) - 0.5) * Math.PI * (row < 2 ? 1.7 : 1.25);
        const m = mesh(root, new THREE.SphereGeometry(0.13, 14, 10), (row + i) % 2 ? scale : scale2);
        const d = new THREE.Vector3(Math.sin(a) * Math.sin(lat), Math.cos(lat), Math.cos(a) * Math.sin(lat));
        m.position.set(d.x * 0.45, 0.42 + d.y * 0.37, -0.06 + d.z * 0.39);
        m.lookAt(root.position.clone().add(m.position).add(d));
        m.scale.set(0.95, 1.15, 0.4);
      }
    }
    for (const x of [-1, 1]) {
      eye(root, lids, x * 0.17, 0.38, 0.35, 0.115, x * 0.35);
      ball(root, blush, [x * 0.29, 0.24, 0.3], [0.055, 0.04, 0.04]);
      const ear = ball(root, skin, [x * 0.42, 0.42, 0.06], [0.07, 0.11, 0.09]);
      flap.push(ear);
    }
    ball(root, skin, [0, 0.22, 0.43], [0.12, 0.1, 0.24]);
    ball(root, black, [0, 0.26, 0.655], [0.045, 0.035, 0.03]);
    smile(root, [0, 0.2, 0.62], 0.05, 1.9, 0.4);
    tail = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const r = 0.19 - i * 0.026;
      ball(tail, i % 2 ? scale : scale2, [0, 0.08 + i * 0.13, 0], [r, 0.12, r * 0.7]);
    }
  } else {
    const belly = plastic(0xfff6dd, 0.5);
    const fin = plastic(0xffa92e, 0.45);
    ball(root, skin, [0, 0.4, 0], [0.5, 0.45, 0.45]);
    ball(root, belly, [0, 0.31, 0.03], [0.475, 0.37, 0.445]);
    const spike = new THREE.ConeGeometry(0.035, 0.13, 10);
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i + 0.5) / 30;
      if (y < -0.25) break;
      const a = i * 2.39996;
      const q = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      if (d.z > 0.35 && d.y < 0.72) continue;
      const m = mesh(root, spike, fin);
      m.position.set(d.x * 0.52, 0.4 + d.y * 0.47, d.z * 0.47);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
    for (const x of [-1, 1]) {
      eye(root, lids, x * 0.23, 0.52, 0.37, 0.135, x * 0.45);
      ball(root, blush, [x * 0.33, 0.33, 0.34], [0.065, 0.045, 0.04]);
      const g = new THREE.Group();
      g.position.set(x * 0.47, 0.36, -0.02);
      g.rotation.z = -x * 1.1;
      ball(g, fin, [0, 0.13, 0], [0.09, 0.18, 0.035]);
      root.add(g);
      flap.push(g);
    }
    const lips = mesh(root, new THREE.TorusGeometry(0.05, 0.03, 10, 20), plastic(0xff7f8e), [0, 0.33, 0.475]);
    lips.scale.set(1.15, 0.9, 1);
    const top = new THREE.Group();
    top.position.set(0, 0.8, -0.1);
    ball(top, fin, [0, 0.1, 0], [0.035, 0.17, 0.16]);
    root.add(top);
    flap.push(top);
    tail = new THREE.Group();
    for (const x of [-1, 1]) ball(tail, fin, [x * 0.09, 0.42, 0], [0.12, 0.23, 0.04]).rotation.z = -x * 0.4;
    pipe(tail, skin, [[0, 0, 0], [0, 0.32, 0]], 0.08);
  }
  return { root, flap, tail, lids };
}
