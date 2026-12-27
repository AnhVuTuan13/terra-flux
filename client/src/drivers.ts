import * as THREE from 'three';
import type { DriverId } from '../../shared/net.ts';
import { ball, lathe, mesh, pipe, plastic, soft } from './shapes.ts';

type P = [number, number, number];

export interface DriverSpec {
  name: string;
  /** Màu nhận dạng: thân, bụng, tay chân, bàn tay. */
  skin: number;
  belly: number;
  limb: number;
  hand: number;
  /** Đồ đua: thân áo, tay áo và ống quần, sọc. */
  suit: [number, number, number];
  /** Màu dây móc. */
  rope: number;
  foot: 'web' | 'paw' | 'claw';
  /** Nửa kích thước thân. */
  torso: P;
}

export const DRIVERS: Record<DriverId, DriverSpec> = {
  ech: { name: 'Ếch', skin: 0x62c93a, belly: 0xf3f6c4, limb: 0x62c93a, hand: 0x7ddb4e, suit: [0x2f9a4a, 0x2f9a4a, 0xfff1d6], rope: 0xff6f91, foot: 'web', torso: [0.3, 0.34, 0.27] },
  cao: { name: 'Cáo', skin: 0xff7b22, belly: 0xfff1df, limb: 0xff7b22, hand: 0x5a2d1c, suit: [0xd9480f, 0x7a2e14, 0xfff1df], rope: 0xffa24d, foot: 'paw', torso: [0.27, 0.34, 0.24] },
  tete: { name: 'Tê tê', skin: 0xb87440, belly: 0xf6dfb8, limb: 0xd9a066, hand: 0xf0cf9c, suit: [0xe0a13c, 0xc98534, 0x5e3820], rope: 0xd9a066, foot: 'claw', torso: [0.3, 0.36, 0.27] },
  noc: { name: 'Cá nóc', skin: 0xffcf3a, belly: 0xfff6dd, limb: 0xffa92e, hand: 0xffa92e, suit: [0xff8f1f, 0xffb52e, 0xfff6dd], rope: 0x7fd8ff, foot: 'paw', torso: [0.27, 0.32, 0.25] },
  tho: { name: 'Thỏ', skin: 0xfffaf2, belly: 0xffe9dc, limb: 0xfffaf2, hand: 0xfffaf2, suit: [0xff8fb3, 0xffb3cb, 0xffffff], rope: 0xffb3cb, foot: 'paw', torso: [0.27, 0.34, 0.25] },
  rua: { name: 'Rùa', skin: 0x6fbf4a, belly: 0xf6eab8, limb: 0x6fbf4a, hand: 0x86d160, suit: [0xc98a3c, 0x9a6a30, 0xf6eab8], rope: 0x8fd96a, foot: 'claw', torso: [0.31, 0.35, 0.27] },
  canhcut: { name: 'Cánh cụt', skin: 0x24457e, belly: 0xffffff, limb: 0x24457e, hand: 0x24457e, suit: [0x2f6fd0, 0x24457e, 0xffffff], rope: 0xffa51f, foot: 'web', torso: [0.35, 0.4, 0.31] },
  gaumeo: { name: 'Gấu mèo', skin: 0x8d97a3, belly: 0xe6e9ec, limb: 0x6d7681, hand: 0x2e3238, suit: [0x59636f, 0x3b424b, 0xffd23f], rope: 0xb9c2cc, foot: 'paw', torso: [0.29, 0.34, 0.26] },
  gautruc: { name: 'Gấu trúc', skin: 0xffffff, belly: 0xffffff, limb: 0x23252c, hand: 0x23252c, suit: [0xffffff, 0x23252c, 0x35b85a], rope: 0x6fdc7a, foot: 'paw', torso: [0.35, 0.37, 0.31] },
};

export interface Beast {
  head: THREE.Group;
  lids: THREE.Object3D[];
  /** Tai, vây: phần đung đưa theo xe; ngọn tai trễ hơn gốc tai. */
  ears: THREE.Object3D[];
  tips: THREE.Object3D[];
  /** Chuỗi khớp đuôi, khớp sau gắn vào khớp trước. */
  tail: THREE.Group[];
  /** Má hoặc bọng cổ phồng được. */
  puff: THREE.Object3D[];
  /** Vảy tê tê: khớp riêng để khép lại. */
  mail: THREE.Object3D[];
  /** Khối sọ, để đội mũ và đeo kính cho vừa. */
  skull: { at: P; r: P };
  /** Chỗ đeo ba lô trên lưng. */
  back: P;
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

function smile(root: THREE.Object3D, at: P, r: number, arc: number, tilt = 0): void {
  const m = mesh(root, new THREE.TorusGeometry(r, 0.014, 8, 20, arc), black, at);
  m.rotation.set(tilt, 0, -Math.PI / 2 - arc / 2);
}

const plates = new Map<string, THREE.ExtrudeGeometry>();
/** Một tấm vảy: gốc phẳng ở y = 0, đầu nửa hình tròn hướng xuống −y, dày theo z. */
function plateShape(w: number, l: number): THREE.ExtrudeGeometry {
  const key = `${w.toFixed(3)}/${l.toFixed(3)}`;
  let g = plates.get(key);
  if (!g) {
    const s = new THREE.Shape();
    s.moveTo(-w * 0.8, 0);
    s.lineTo(-w, -l * 0.4);
    s.absellipse(0, -l * 0.4, w, l * 0.6, Math.PI, Math.PI * 2, false, 0);
    s.lineTo(w * 0.8, 0);
    s.closePath();
    g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 1, curveSegments: 7 });
    plates.set(key, g);
  }
  return g;
}
/** Đặt vảy tại p, mặt ngoài theo n, đuôi vảy theo t và hơi vểnh ra. */
function plate(parent: THREE.Object3D, mat: THREE.Material, p: THREE.Vector3, n: THREE.Vector3, t: THREE.Vector3, w: number, l: number, lift = 0.24): void {
  const m = mesh(parent, plateShape(w, l), mat);
  const down = t.clone().addScaledVector(n, -t.dot(n)).normalize();
  const y = down.clone().multiplyScalar(-Math.cos(lift)).addScaledVector(n, -Math.sin(lift));
  const x = new THREE.Vector3().crossVectors(y, n).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  m.position.copy(p);
}
/** Các hàng vảy so le phủ một khối bầu dục, từ cực `pole` lan ra; chỉ giữ chỗ `ok`. */
function armour(parent: THREE.Object3D, mats: THREE.Material[], at: P, r: P, pole: THREE.Vector3, rows: [number, number][], size: number, ok: (n: THREE.Vector3) => boolean, lift = 0.24): void {
  const u = new THREE.Vector3(1, 0, 0);
  const w = new THREE.Vector3().crossVectors(pole, u).normalize();
  rows.forEach(([lat, count], row) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) / 2) / count) * Math.PI * 2;
      const side = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
      const n = pole.clone().multiplyScalar(Math.cos(lat)).addScaledVector(side, Math.sin(lat));
      if (!ok(n)) continue;
      const t = pole.clone().multiplyScalar(-Math.sin(lat)).addScaledVector(side, Math.cos(lat));
      const p = new THREE.Vector3(at[0] + n.x * r[0], at[1] + n.y * r[1], at[2] + n.z * r[2]);
      const face = new THREE.Vector3(n.x / r[0], n.y / r[1], n.z / r[2]).normalize();
      plate(parent, mats[(row + (i % 3 === 0 ? 1 : 0)) % mats.length]!, p, face, t, size, size * 1.9, lift);
    }
  });
}

/** Chuỗi khớp đuôi: mỗi khớp cách khớp trước một đoạn theo +y. */
function chain(steps: number[]): THREE.Group[] {
  return steps.map((y) => {
    const g = new THREE.Group();
    g.position.y = y;
    return g;
  });
}
const link = (list: THREE.Group[]): THREE.Group[] => {
  list.forEach((g, i) => i && list[i - 1]!.add(g));
  return list;
};

/** Dựng đầu, đuôi và phần lưng riêng của từng con. Thân, tay chân dựng chung ở kart.ts. */
export function buildBeast(id: DriverId, rider: THREE.Object3D): Beast {
  const s = DRIVERS[id];
  const root = new THREE.Group();
  const skin = plastic(s.skin, 0.5);
  const pale = plastic(s.belly, 0.55);
  const out: Beast = { head: root, lids: [], ears: [], tips: [], tail: [], puff: [], mail: [], skull: { at: [0, 0.35, 0], r: [0.46, 0.39, 0.4] }, back: [0, 0.4, -0.27] };
  const { lids, ears, tips, puff, mail } = out;
  /** Khớp mới gắn vào đầu. */
  const joint = (list: THREE.Object3D[], at: P, rz = 0): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(...at);
    g.rotation.z = rz;
    root.add(g);
    list.push(g);
    return g;
  };

  if (id === 'ech') {
    out.skull = { at: [0, 0.32, -0.02], r: [0.5, 0.38, 0.42] };
    ball(root, skin, [0, 0.32, 0], [0.5, 0.38, 0.42]);
    ball(root, pale, [0, 0.2, 0.055], [0.455, 0.25, 0.375]);
    for (const x of [-1, 1]) {
      // Mắt lồi hẳn khỏi đầu.
      ball(root, skin, [x * 0.27, 0.7, 0.05], [0.215, 0.225, 0.21]);
      eye(root, lids, x * 0.275, 0.735, 0.185, 0.17, x * 0.16);
      ball(root, blush, [x * 0.35, 0.3, 0.32], [0.07, 0.045, 0.04]);
      const g = joint(puff, [x * 0.33, 0.14, 0.12]);
      ball(g, pale, [0, 0, 0], [0.16, 0.13, 0.17]);
      ball(root, plastic(0x4aa82a, 0.5), [x * 0.2, 0.6, -0.27], [0.07, 0.05, 0.04]);
    }
    ball(root, plastic(0x4aa82a, 0.5), [0, 0.45, -0.39], [0.09, 0.07, 0.04]);
    // Miệng rộng vẽ theo đúng mặt cong của đầu.
    const lip = Array.from({ length: 11 }, (_, i): P => {
      const k = i / 5 - 1;
      const x = k * 0.29;
      const y = 0.2 + 0.09 * k * k;
      const on = (cy: number, cz: number, a: number, b: number, c: number): number => cz + c * Math.sqrt(Math.max(0, 1 - (x / a) ** 2 - ((y - cy) / b) ** 2));
      return [x, y, Math.max(on(0.32, 0, 0.5, 0.38, 0.42), on(0.2, 0.055, 0.455, 0.25, 0.375)) + 0.004];
    });
    pipe(root, black, lip, 0.014, 0.02);
    for (const x of [-0.05, 0.05]) ball(root, black, [x, 0.42, 0.42], 0.014);
  } else if (id === 'cao') {
    const dark = plastic(0x5a2d1c, 0.5);
    out.skull = { at: [0, 0.36, 0], r: [0.46, 0.4, 0.4] };
    ball(root, skin, [0, 0.36, 0], [0.46, 0.4, 0.4]);
    for (const x of [-1, 1]) {
      ball(root, pale, [x * 0.23, 0.22, 0.13], [0.26, 0.2, 0.26]);
      ball(root, pale, [x * 0.43, 0.2, 0.02], [0.11, 0.09, 0.12]).rotation.z = -x * 0.5;
      const ear = joint(ears, [x * 0.28, 0.62, -0.03], -x * 0.32);
      lathe(ear, skin, [[0, 0.6], [0.04, 0.57], [0.14, 0.3], [0.2, 0.06], [0.2, -0.14]], 20).scale.z = 0.5;
      lathe(ear, dark, [[0, 0.625], [0.055, 0.585], [0.122, 0.405], [0.09, 0.4]], 16).scale.z = 0.56;
      const inner = lathe(ear, pale, [[0, 0.42], [0.04, 0.38], [0.125, 0.08]], 16);
      inner.scale.z = 0.35;
      inner.position.z = 0.08;
      eye(root, lids, x * 0.19, 0.43, 0.345, 0.115, x * 0.35);
      ball(root, skin, [x * 0.19, 0.57, 0.34], [0.07, 0.022, 0.03]);
    }
    // Mõm dài, nhìn rõ từ bên cạnh.
    const nose = lathe(root, pale, [[0, 0], [0.17, 0.02], [0.14, 0.14], [0.085, 0.28], [0.045, 0.33], [0, 0.34]], 20);
    nose.rotation.x = Math.PI / 2 + 0.1;
    nose.position.set(0, 0.25, 0.3);
    nose.scale.z = 0.8;
    ball(root, black, [0, 0.25, 0.64], [0.06, 0.047, 0.045]);
    smile(root, [0, 0.17, 0.55], 0.055, 2.2, 0.35);
    // Đuôi xù: to nhất ở giữa, chóp trắng.
    const t = chain([0, 0.26, 0.3, 0.28]);
    ball(t[0]!, skin, [0, 0.1, 0], [0.13, 0.22, 0.13]);
    ball(t[1]!, skin, [0, 0.1, 0], [0.25, 0.29, 0.23]);
    ball(t[2]!, skin, [0, 0.12, 0], [0.31, 0.32, 0.28]);
    ball(t[3]!, pale, [0, 0.13, 0], [0.245, 0.31, 0.225]);
    ball(t[3]!, pale, [0, 0.38, 0], [0.11, 0.17, 0.1]);
    out.tail = link(t);
  } else if (id === 'tete') {
    const mats = [plastic(0xb06a36, 0.42), plastic(0x8f5228, 0.42), plastic(0xc98247, 0.42)];
    const base = plastic(0x6f4022, 0.5);
    out.skull = { at: [0, 0.38, -0.05], r: [0.4, 0.34, 0.42] };
    out.back = [0, 0.44, -0.36];
    // Đầu thuôn về trước: sọ, má kem rồi mõm dài.
    ball(root, base, [0, 0.38, -0.05], [0.37, 0.31, 0.39]);
    ball(root, pale, [0, 0.29, 0.06], [0.35, 0.25, 0.35]);
    const snout = lathe(root, pale, [[0, -0.1], [0.27, -0.06], [0.24, 0.1], [0.16, 0.26], [0.1, 0.4], [0.07, 0.5], [0.045, 0.545], [0, 0.555]], 24);
    snout.rotation.x = Math.PI / 2 + 0.16;
    snout.position.set(0, 0.29, 0.22);
    snout.scale.z = 0.8;
    ball(root, plastic(0x4a2a1c, 0.25), [0, 0.215, 0.765], [0.05, 0.042, 0.035]);
    const helm = new THREE.Group();
    root.add(helm);
    mail.push(helm);
    armour(helm, mats, [0, 0.38, -0.05], [0.385, 0.325, 0.41], new THREE.Vector3(0, 0.72, 0.69), [[0.1, 5], [0.42, 10], [0.76, 13], [1.1, 15], [1.44, 15], [1.78, 15], [2.12, 13]], 0.112, (n) => n.z * 0.72 - n.y * 0.69 < 0.12 && n.y > (n.z > 0 ? 0.12 : -0.6), 0.16);
    for (const x of [-1, 1]) {
      // Mắt to, gần hai bên đầu.
      eye(root, lids, x * 0.285, 0.36, 0.235, 0.125, x * 0.85);
      ball(root, blush, [x * 0.25, 0.22, 0.33], [0.055, 0.04, 0.04]);
      const ear = joint(ears, [x * 0.36, 0.34, 0.02]);
      ball(ear, pale, [x * 0.03, 0, 0], [0.045, 0.1, 0.08]);
      pipe(root, black, [[x * 0.075, 0.2, 0.62], [x * 0.115, 0.19, 0.52], [x * 0.16, 0.21, 0.42]], 0.01, 0.05);
    }
    // Giáp lưng: vảy từ gáy xuống hông, mép vểnh ra.
    const coat = new THREE.Group();
    rider.add(coat);
    mail.push(coat);
    ball(coat, base, [0, 0.27, -0.06], [0.32, 0.36, 0.28]);
    armour(coat, mats, [0, 0.27, -0.06], [0.335, 0.375, 0.295], new THREE.Vector3(0, 1, 0), [[0.62, 9], [0.98, 11], [1.34, 13], [1.7, 13], [2.06, 11]], 0.13, (n) => n.z < 0.12 || (n.z < 0.3 && n.y < 0.4));
    // Đuôi dài, gốc to, ngọn nhỏ.
    const t = chain([0, 0.2, 0.22, 0.22, 0.2]);
    const thick = [0.21, 0.185, 0.15, 0.11, 0.07, 0.035];
    t.forEach((g, i) => {
      const [r0, r1] = [thick[i]!, thick[i + 1]!];
      lathe(g, base, [[0, -0.05], [r0 * 0.9, -0.03], [r1 * 0.9, 0.22], [0, 0.26]], 14);
      for (const [h, k] of [[-0.02, 0], [0.1, 0.5]] as const) {
        const r = r0 + (r1 - r0) * (h / 0.22);
        for (let j = 0; j < 7; j++) {
          const a = ((j + k) / 7) * Math.PI * 2;
          const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
          plate(g, mats[(j + i) % 3]!, n.clone().multiplyScalar(r * 0.92).setY(h), n, new THREE.Vector3(0, 1, 0), r * 0.52, 0.17, 0.2);
        }
      }
    });
    out.tail = link(t);
  } else if (id === 'noc') {
    const fin = plastic(0xff9a26, 0.45);
    out.skull = { at: [0, 0.4, 0], r: [0.52, 0.47, 0.47] };
    out.back = [0, 0.36, -0.27];
    ball(root, skin, [0, 0.4, 0], [0.52, 0.47, 0.47]);
    ball(root, pale, [0, 0.28, 0.03], [0.513, 0.385, 0.475]);
    // Gai tròn đầu.
    const spike = new THREE.CapsuleGeometry(0.034, 0.085, 3, 8);
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i + 0.5) / 28;
      if (y < -0.35) break;
      const a = i * 2.39996;
      const q = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      if (d.z > 0.35 && d.y < 0.72) continue;
      const m = mesh(root, spike, fin);
      m.position.set(d.x * 0.555, 0.4 + d.y * 0.505, d.z * 0.505);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
    for (const x of [-1, 1]) {
      eye(root, lids, x * 0.24, 0.53, 0.385, 0.135, x * 0.45);
      ball(root, blush, [x * 0.34, 0.33, 0.355], [0.065, 0.045, 0.04]);
      // Vây bên to, xòe ba tia.
      const g = joint(ears, [x * 0.48, 0.36, -0.02], -x * 1.15);
      for (const [r, h] of [[-0.45, 0.2], [0, 0.26], [0.45, 0.2]] as const) {
        const m = ball(g, fin, [Math.sin(-r) * h * 0.6, h * 0.62 * Math.cos(r), 0], [0.075, h * 0.72, 0.035]);
        m.rotation.z = r;
      }
    }
    const lips = mesh(root, new THREE.TorusGeometry(0.05, 0.03, 10, 20), plastic(0xff7f8e), [0, 0.33, 0.495]);
    lips.scale.set(1.15, 0.9, 1);
    const top = joint(ears, [0, 0.83, -0.1]);
    ball(top, fin, [0, 0.1, 0], [0.035, 0.17, 0.18]);
    const t = chain([0, 0.26]);
    pipe(t[0]!, skin, [[0, 0, 0], [0, 0.28, 0]], 0.09);
    for (const x of [-1, 1]) ball(t[1]!, fin, [x * 0.11, 0.16, 0], [0.12, 0.25, 0.04]).rotation.z = -x * 0.45;
    out.tail = link(t);
  } else if (id === 'tho') {
    const pink = plastic(0xffa9bd, 0.55);
    out.skull = { at: [0, 0.34, 0], r: [0.45, 0.4, 0.41] };
    ball(root, skin, [0, 0.34, 0], [0.45, 0.4, 0.41]);
    for (const x of [-1, 1]) {
      const ear = joint(ears, [x * 0.17, 0.66, -0.05], -x * 0.16);
      ball(ear, skin, [0, 0.22, 0], [0.115, 0.3, 0.065]);
      ball(ear, pink, [0, 0.22, 0.03], [0.07, 0.25, 0.045]);
      const tip = new THREE.Group();
      tip.position.y = 0.42;
      ball(tip, skin, [0, 0.14, 0], [0.105, 0.25, 0.06]);
      ball(tip, pink, [0, 0.1, 0.028], [0.06, 0.19, 0.042]);
      ear.add(tip);
      tips.push(tip);
      eye(root, lids, x * 0.19, 0.42, 0.355, 0.12, x * 0.35);
      ball(root, blush, [x * 0.31, 0.27, 0.29], [0.06, 0.04, 0.04]);
      ball(root, pale, [x * 0.075, 0.235, 0.38], [0.1, 0.08, 0.08]);
      mesh(root, new THREE.BoxGeometry(0.05, 0.085, 0.025), white, [x * 0.027, 0.13, 0.43]);
      for (const h of [-0.02, 0.025]) pipe(root, soft(0xd8c9c0), [[x * 0.15, 0.23 + h, 0.43], [x * 0.36, 0.23 + h * 2.6, 0.4]], 0.006);
    }
    ball(root, plastic(0xff7f9c, 0.3), [0, 0.29, 0.455], [0.045, 0.034, 0.03]);
    const t = chain([0]);
    for (const [x, y, z, r] of [[0, 0.1, 0, 0.15], [0.07, 0.17, 0.03, 0.09], [-0.07, 0.15, -0.04, 0.09], [0, 0.2, -0.05, 0.08]] as const) ball(t[0]!, skin, [x, y, z], r);
    out.tail = t;
  } else if (id === 'rua') {
    const shell = plastic(0x4d7a34, 0.4);
    const tile = [plastic(0x8a6234, 0.4), plastic(0xa87a40, 0.4)];
    out.skull = { at: [0, 0.34, 0.02], r: [0.41, 0.37, 0.39] };
    out.back = [0, 0.5, -0.5];
    ball(root, skin, [0, 0.34, 0.02], [0.41, 0.37, 0.39]);
    ball(root, pale, [0, 0.2, 0.07], [0.33, 0.21, 0.35]);
    for (const x of [-1, 1]) {
      eye(root, lids, x * 0.18, 0.43, 0.345, 0.12, x * 0.38);
      ball(root, blush, [x * 0.29, 0.28, 0.3], [0.055, 0.04, 0.035]);
      ball(root, black, [x * 0.035, 0.33, 0.41], 0.011);
      ball(root, plastic(0x579c38, 0.5), [x * 0.2, 0.62, -0.12], [0.07, 0.045, 0.06]);
    }
    smile(root, [0, 0.24, 0.405], 0.09, 2.1, 0.1);
    pipe(rider, skin, [[0, 0.44, 0], [0, 0.72, 0.02]], 0.13);
    // Mai: vòm lưng to, viền kem, các ô lục giác.
    const c: P = [0, 0.3, -0.16];
    const r: P = [0.47, 0.47, 0.33];
    ball(rider, shell, c, r);
    const rim = mesh(rider, new THREE.TorusGeometry(0.455, 0.06, 10, 30), pale, [0, 0.3, -0.13]);
    rim.scale.set(1.02, 1.02, 1.1);
    const hex = new THREE.CylinderGeometry(0.125, 0.15, 0.04, 6);
    const lay = (n: THREE.Vector3, k: number, size: number): void => {
      const m = mesh(rider, hex, tile[k % 2]!);
      m.position.set(c[0] + n.x * r[0], c[1] + n.y * r[1], c[2] + n.z * r[2]);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.x / r[0], n.y / r[1], n.z / r[2]).normalize());
      m.scale.set(size, 1, size);
    };
    lay(new THREE.Vector3(0, 0, -1), 1, 1.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      lay(new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, -0.785), 0, 0.98);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      lay(new THREE.Vector3(Math.cos(a) * 0.91, Math.sin(a) * 0.91, -0.41), 1, 0.62);
    }
    const t = chain([0]);
    lathe(t[0]!, skin, [[0.09, -0.02], [0.07, 0.12], [0.02, 0.26], [0, 0.27]], 14);
    out.tail = t;
  } else if (id === 'canhcut') {
    const beak = plastic(0xff9a1f, 0.4);
    out.skull = { at: [0, 0.34, 0], r: [0.43, 0.4, 0.4] };
    out.back = [0, 0.42, -0.33];
    ball(root, skin, [0, 0.34, 0], [0.43, 0.4, 0.4]);
    for (const x of [-1, 1]) {
      ball(root, pale, [x * 0.16, 0.36, 0.13], [0.2, 0.23, 0.29]);
      eye(root, lids, x * 0.17, 0.41, 0.375, 0.11, x * 0.3);
      ball(root, blush, [x * 0.29, 0.25, 0.3], [0.06, 0.04, 0.035]);
    }
    ball(root, pale, [0, 0.2, 0.12], [0.27, 0.17, 0.27]);
    const bill = lathe(root, beak, [[0, -0.02], [0.13, 0], [0.09, 0.12], [0.03, 0.2], [0, 0.21]], 18);
    bill.rotation.x = Math.PI / 2 + 0.1;
    bill.position.set(0, 0.29, 0.37);
    bill.scale.z = 0.55;
    const tuft = joint(ears, [0, 0.72, -0.04]);
    for (const [x, h] of [[-0.05, 0.13], [0, 0.18], [0.05, 0.13]] as const) ball(tuft, skin, [x, 0.05, 0], [0.03, h, 0.03]).rotation.z = -x * 6;
    const t = chain([0]);
    ball(t[0]!, skin, [0, 0.12, 0], [0.15, 0.2, 0.05]);
    out.tail = t;
  } else if (id === 'gaumeo') {
    const dark = plastic(0x24272d, 0.5);
    out.skull = { at: [0, 0.36, 0], r: [0.48, 0.39, 0.4] };
    ball(root, skin, [0, 0.36, 0], [0.48, 0.39, 0.4]);
    for (const x of [-1, 1]) {
      ball(root, pale, [x * 0.24, 0.23, 0.14], [0.22, 0.16, 0.25]);
      // Mặt nạ đen quanh mắt, viền trắng phía trên.
      const brow = ball(root, white, [x * 0.2, 0.53, 0.295], [0.15, 0.06, 0.07]);
      brow.rotation.z = -x * 0.35;
      const mask = ball(root, dark, [x * 0.23, 0.4, 0.235], [0.215, 0.115, 0.185]);
      mask.rotation.z = -x * 0.38;
      eye(root, lids, x * 0.175, 0.42, 0.385, 0.095, x * 0.35);
      const ear = joint(ears, [x * 0.33, 0.64, -0.03], -x * 0.4);
      ball(ear, dark, [0, 0.07, 0], [0.145, 0.16, 0.07]);
      ball(ear, pale, [0, 0.065, 0.04], [0.09, 0.1, 0.045]);
    }
    ball(root, white, [0, 0.25, 0.4], [0.12, 0.09, 0.14]);
    ball(root, black, [0, 0.295, 0.53], [0.05, 0.04, 0.035]);
    smile(root, [0, 0.235, 0.515], 0.05, 2, 0.35);
    // Đuôi khoang đen trắng.
    const t = chain([0, 0.21, 0.22, 0.22, 0.2]);
    const light = plastic(0xeef0f2, 0.5);
    [0.15, 0.21, 0.235, 0.22, 0.17].forEach((r, i) => {
      ball(t[i]!, i % 2 ? light : dark, [0, 0.1, 0], [r, 0.155, r]);
    });
    ball(t[4]!, dark, [0, 0.2, 0], [0.09, 0.13, 0.09]);
    out.tail = link(t);
  } else {
    const dark = plastic(0x23252c, 0.5);
    out.skull = { at: [0, 0.36, 0], r: [0.51, 0.42, 0.43] };
    out.back = [0, 0.38, -0.33];
    ball(root, skin, [0, 0.36, 0], [0.51, 0.42, 0.43]);
    for (const x of [-1, 1]) {
      const patch = ball(root, dark, [x * 0.215, 0.4, 0.315], [0.13, 0.165, 0.11]);
      patch.rotation.set(0, x * 0.35, x * 0.5);
      eye(root, lids, x * 0.195, 0.42, 0.395, 0.09, x * 0.35);
      ball(root, blush, [x * 0.33, 0.24, 0.31], [0.06, 0.04, 0.035]);
      const ear = joint(ears, [x * 0.36, 0.69, -0.03], -x * 0.35);
      ball(ear, dark, [0, 0.05, 0], [0.16, 0.16, 0.09]);
    }
    ball(root, skin, [0, 0.25, 0.37], [0.15, 0.11, 0.1]);
    ball(root, black, [0, 0.3, 0.465], [0.055, 0.04, 0.035]);
    smile(root, [0, 0.23, 0.465], 0.05, 2, 0.2);
    const t = chain([0]);
    ball(t[0]!, skin, [0, 0.08, 0], [0.12, 0.12, 0.11]);
    out.tail = t;
  }
  return out;
}
