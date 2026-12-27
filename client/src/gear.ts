import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DriverId, GearId, KitId } from '../../shared/net.ts';
import { lamp, type CarSpec } from './cars.ts';
import { DRIVERS, type Beast } from './drivers.ts';
import { ball, lathe, mesh, pipe, plastic } from './shapes.ts';

type P = [number, number, number];

export const GEARS: Record<GearId, { name: string; note: string }> = {
  racer: { name: 'Racer', note: 'Đồ đua, găng tay, giày' },
  none: { name: 'Tự nhiên', note: 'Không mặc gì thêm' },
  speed: { name: 'Speed', note: 'Kính gió, khăn quàng' },
  monster: { name: 'Monster', note: 'Mũ bảo hiểm có sừng nhỏ' },
  explorer: { name: 'Explorer', note: 'Ba lô nhỏ, kính' },
  winter: { name: 'Mùa đông', note: 'Mũ len, khăn quàng' },
  tet: { name: 'Tết', note: 'Áo cách tân, hoa mai' },
  halloween: { name: 'Halloween', note: 'Mũ phù thủy, áo choàng' },
};
export const KITS: Record<KitId, { name: string; note: string; hub?: number; trim?: number }> = {
  none: { name: 'Không gắn', note: 'Xe nguyên bản' },
  spring: { name: 'Mùa xuân', note: 'Hoa và cánh hoa', hub: 0xffb7d5, trim: 0xbfeccb },
  summer: { name: 'Mùa hè', note: 'Phao bơi, ván lướt', hub: 0x35c9e0, trim: 0xff7f5c },
  autumn: { name: 'Mùa thu', note: 'Lá phong, ống xả hình lá', hub: 0xe08a2a, trim: 0xa8482a },
  winter: { name: 'Mùa đông', note: 'Lốp tuyết, đèn, tuyết phủ', hub: 0x9fdcff, trim: 0xf4fbff },
  tet: { name: 'Tết', note: 'Đèn lồng, nơ đỏ, hoa mai', hub: 0xffcf3a, trim: 0xd92b2b },
  halloween: { name: 'Halloween', note: 'Bí ngô, đèn ma', hub: 0xff8a1f, trim: 0x6b3fa8 },
};

const gold = plastic(0xffc531, 0.25);
const red = plastic(0xd92b2b, 0.4);
const white = plastic(0xffffff, 0.45);

/** Hoa năm cánh, mặt hoa theo +z. */
export function flower(parent: THREE.Object3D, at: P, r: number, petal: THREE.Material, heart: THREE.Material, turn: P = [0, 0, 0]): void {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.set(...turn);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ball(g, petal, [Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, 0], [r * 0.46, r * 0.46, r * 0.16]);
  }
  ball(g, heart, [0, 0, r * 0.1], [r * 0.27, r * 0.27, r * 0.2]);
  parent.add(g);
}
let maple: THREE.ExtrudeGeometry | null = null;
function leaf(parent: THREE.Object3D, mat: THREE.Material, at: P, r: number, turn: P): void {
  if (!maple) {
    const tips: [number, number][] = [[0, 1], [0.13, 0.55], [0.5, 0.72], [0.4, 0.35], [0.95, 0.25], [0.62, -0.02], [0.72, -0.42], [0.1, -0.3], [0.05, -0.8]];
    const pts = [...tips, ...[...tips].reverse().slice(0, -1).map(([x, y]): [number, number] => [-x, y])];
    maple = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.06, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 });
  }
  const m = mesh(parent, maple, mat, at);
  m.rotation.set(...turn);
  m.scale.setScalar(r);
}
function pumpkin(parent: THREE.Object3D, at: P, r: number, back = false): void {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.y = back ? Math.PI : 0;
  const skin = plastic(0xff8a1f, 0.45);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ball(g, skin, [Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45], [r * 0.6, r * 0.8, r * 0.6]);
  }
  pipe(g, plastic(0x4f7a2e), [[0, r * 0.7, 0], [r * 0.12, r * 1.15, 0]], r * 0.13);
  for (const x of [-1, 1]) mesh(g, new THREE.ConeGeometry(r * 0.2, r * 0.26, 3), lamp, [x * r * 0.36, r * 0.16, r * 0.93]).rotation.x = -0.1;
  pipe(g, lamp, [[-r * 0.45, -r * 0.18, r * 0.86], [-r * 0.15, -r * 0.38, r * 0.97], [r * 0.15, -r * 0.38, r * 0.97], [r * 0.45, -r * 0.18, r * 0.86]], r * 0.07);
  parent.add(g);
}
function lantern(parent: THREE.Object3D, at: P, r: number): void {
  const [x, y, z] = at;
  pipe(parent, gold, [[x, y, z], [x, y - r * 0.5, z]], r * 0.07);
  const c = y - r * 1.35;
  ball(parent, red, [x, c, z], [r, r * 0.85, r]);
  for (let i = 0; i < 6; i++) {
    const m = mesh(parent, new THREE.TorusGeometry(r * 0.985, r * 0.035, 5, 20, Math.PI), gold, [x, c, z]);
    m.rotation.set(0, (i / 6) * Math.PI * 2, -Math.PI / 2);
    m.scale.x = 0.87;
  }
  for (const h of [0.82, -0.82]) mesh(parent, new THREE.CylinderGeometry(r * 0.42, r * 0.42, r * 0.18, 16), gold, [x, c + h * r, z]);
  for (const a of [-0.13, 0, 0.13]) pipe(parent, gold, [[x + a * r, c - r * 0.9, z], [x + a * 2 * r, c - r * 1.75, z]], r * 0.05);
}
/** Nơ ruy băng, mặt nơ theo +z. */
function bow(parent: THREE.Object3D, at: P, r: number, mat: THREE.Material, turn = 0): void {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.y = turn;
  for (const x of [-1, 1]) {
    ball(g, mat, [x * r * 0.62, r * 0.12, 0], [r * 0.58, r * 0.36, r * 0.2]).rotation.z = x * 0.35;
    const t = mesh(g, new RoundedBoxGeometry(r * 0.3, r * 0.95, r * 0.08, 2, r * 0.03), mat, [x * r * 0.34, -r * 0.5, 0]);
    t.rotation.z = x * 0.4;
  }
  ball(g, gold, [0, 0, r * 0.08], r * 0.24);
  parent.add(g);
}
function snowCap(parent: THREE.Object3D, at: P, w: number, d: number): void {
  ball(parent, white, at, [w, 0.06, d]);
  for (const [x, z, s] of [[-0.6, 0.2, 0.55], [0.55, -0.1, 0.6], [0.05, 0.35, 0.5]] as const) ball(parent, white, [at[0] + x * w, at[1] - 0.012, at[2] + z * d], [w * s, 0.055, d * s]);
}
function snowflake(parent: THREE.Object3D, at: P, r: number, mat: THREE.Material): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    pipe(parent, mat, [[at[0] - Math.cos(a) * r, at[1] - Math.sin(a) * r, at[2]], [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, at[2]]], r * 0.12);
  }
}

/** Gắn bộ phụ kiện vào các điểm chung của xe. */
export function dressCar(b: THREE.Object3D, kit: KitId, car: CarSpec): void {
  if (kit === 'none') return;
  const { nose: n, side: s, rear: r } = car.mounts;
  const both = (f: (x: number) => void): void => [-1, 1].forEach(f);
  if (kit === 'spring') {
    const pinks = [plastic(0xff9ec4, 0.5), plastic(0xffffff, 0.5), plastic(0xffd6e6, 0.5), plastic(0xd9b8ff, 0.5)];
    flower(b, [n[0], n[1] + 0.05, n[2]], 0.17, pinks[0]!, gold, [-0.9, 0, 0]);
    both((x) => {
      flower(b, [n[0] + x * 0.24, n[1] - 0.02, n[2] - 0.02], 0.12, pinks[1]!, gold, [-0.9, x * 0.3, 0]);
      flower(b, [x * (s[0] + 0.06), s[1], s[2] + 0.14], 0.12, pinks[2]!, gold, [0, (x * Math.PI) / 2, 0]);
      flower(b, [x * (s[0] + 0.06), s[1] + 0.04, s[2] - 0.12], 0.1, pinks[3]!, gold, [0, (x * Math.PI) / 2, 0]);
      flower(b, [x * r[0], r[1], r[2] - 0.07], 0.17, pinks[0]!, gold, [0, Math.PI, 0]);
      flower(b, [x * (r[0] - 0.19), r[1] - 0.02, r[2] - 0.08], 0.11, pinks[1]!, gold, [0, Math.PI, 0]);
      flower(b, [x * (r[0] + 0.03), r[1] - 0.2, r[2] - 0.07], 0.11, pinks[3]!, gold, [0, Math.PI, 0]);
      for (const [i, y] of [0.06, 0.22].entries()) ball(b, plastic(0x7ccf6a, 0.5), [x * (r[0] + 0.14), r[1] - y, r[2] - 0.04 + i * 0.03], [0.09, 0.045, 0.02]).rotation.z = x * (0.6 - i);
    });
  } else if (kit === 'summer') {
    // Phao bơi khoang đỏ trắng treo góc sau, ván lướt bên kia.
    const coral = plastic(0xff5a4a, 0.35);
    for (let i = 0; i < 8; i++) {
      const m = mesh(b, new THREE.TorusGeometry(0.2, 0.075, 10, 6, Math.PI / 4), i % 2 ? white : coral, [-r[0] - 0.08, r[1] - 0.12, r[2] - 0.1]);
      m.rotation.z = (i * Math.PI) / 4;
    }
    const board = new THREE.Group();
    board.position.set(r[0] + 0.16, r[1] - 0.02, r[2] + 0.02);
    board.rotation.set(-0.28, 0.1, -0.12);
    ball(board, plastic(0x35c9e0, 0.3), [0, 0, 0], [0.15, 0.72, 0.035]);
    ball(board, plastic(0xffe14d, 0.3), [0, 0, 0], [0.05, 0.7, 0.04]);
    ball(board, coral, [0, -0.5, -0.06], [0.015, 0.09, 0.07]);
    b.add(board);
    const green = plastic(0x3fae4f, 0.5);
    flower(b, [n[0], n[1] + 0.06, n[2]], 0.17, plastic(0xff5f8a, 0.45), gold, [-0.9, 0, 0]);
    both((x) => {
      for (const a of [0.35, 0.95]) ball(b, green, [n[0] + x * 0.2 * Math.cos(a * 0.6), n[1] + 0.02, n[2] + (a - 0.65) * 0.25], [0.19, 0.02, 0.055]).rotation.y = -x * (a - 0.65);
      flower(b, [x * (s[0] + 0.06), s[1], s[2]], 0.12, plastic(0xffb03a, 0.45), coral, [0, (x * Math.PI) / 2, 0]);
    });
  } else if (kit === 'autumn') {
    const tones = [plastic(0xe5532d, 0.5), plastic(0xf2a32c, 0.5), plastic(0xc2362a, 0.5)];
    leaf(b, tones[0]!, [n[0], n[1] + 0.02, n[2]], 0.2, [-1.1, 0, 0]);
    both((x) => {
      leaf(b, tones[1]!, [n[0] + x * 0.22, n[1], n[2] - 0.05], 0.14, [-1.1, 0, x * 0.7]);
      leaf(b, tones[2]!, [x * (s[0] + 0.05), s[1], s[2]], 0.15, [0, (x * Math.PI) / 2, 0.4]);
      leaf(b, tones[0]!, [x * r[0], r[1] - 0.02, r[2] - 0.08], 0.2, [0, Math.PI, x * 0.4]);
      leaf(b, tones[1]!, [x * (r[0] - 0.16), r[1] - 0.16, r[2] - 0.09], 0.14, [0, Math.PI, -x * 0.8]);
      // Ống xả hình lá.
      pipe(b, plastic(0x7a4a2a, 0.4), [[x * 0.34, 0.52, -1.1], [x * 0.46, 0.5, -1.36]], 0.045);
      leaf(b, tones[1]!, [x * 0.48, 0.52, -1.42], 0.19, [0, Math.PI, -x * 0.5]);
      leaf(b, tones[2]!, [x * 0.48, 0.52, -1.46], 0.11, [0, Math.PI, -x * 0.5]);
    });
  } else if (kit === 'winter') {
    const ice = plastic(0x9fdcff, 0.2);
    snowCap(b, [n[0], n[1] - 0.04, n[2]], 0.28, 0.17);
    both((x) => {
      snowCap(b, [x * (r[0] - 0.02), r[1] + 0.06, r[2]], 0.13, 0.12);
      snowCap(b, [x * s[0], s[1] + 0.04, s[2]], 0.09, 0.26);
      snowflake(b, [x * (r[0] - 0.02), r[1] - 0.14, r[2] - 0.08], 0.13, ice);
      // Dây đèn tròn nhiều màu phía sau.
      for (let i = 0; i < 3; i++) ball(b, i % 2 ? lamp : plastic([0xff5a5a, 0, 0x4db8ff][i]!, 0.2), [x * (0.12 + i * 0.13), 0.98 - Math.abs(i - 1) * 0.02 - i * 0.02, -1.16], 0.042);
      ball(b, lamp, [x * 0.24, n[1] + 0.05, n[2] + 0.06], 0.055);
    });
    pipe(b, plastic(0x2f6b3f, 0.5), [[-0.42, 0.98, -1.13], [-0.12, 1.0, -1.15], [0.12, 1.0, -1.15], [0.42, 0.98, -1.13]], 0.014);
  } else if (kit === 'tet') {
    bow(b, [n[0], n[1] + 0.04, n[2] + 0.02], 0.22, red);
    both((x) => {
      pipe(b, gold, [[x * r[0], r[1] - 0.02, r[2]], [x * (r[0] + 0.16), r[1] + 0.12, r[2] - 0.06], [x * (r[0] + 0.24), r[1] + 0.06, r[2] - 0.08]], 0.018, 0.08);
      lantern(b, [x * (r[0] + 0.24), r[1] + 0.06, r[2] - 0.08], 0.15);
      for (const [i, z] of [-0.14, 0.04, 0.2].entries()) flower(b, [x * (s[0] + 0.05), s[1] + (i % 2) * 0.07, s[2] + z], 0.09, gold, red, [0, (x * Math.PI) / 2, 0]);
      flower(b, [x * (r[0] - 0.15), r[1] - 0.02, r[2] - 0.07], 0.11, gold, red, [0, Math.PI, 0]);
    });
  } else {
    const purple = plastic(0x6b3fa8, 0.4);
    pumpkin(b, [n[0], n[1] + 0.12, n[2]], 0.19);
    pumpkin(b, [-r[0] - 0.02, r[1] + 0.1, r[2] - 0.03], 0.16, true);
    // Đèn ma: bóng ma nhỏ phát sáng trong lồng đèn.
    const x = r[0] + 0.02;
    const y = r[1] + 0.02;
    const g = lathe(b, lamp, [[0, 0.3], [0.07, 0.28], [0.11, 0.2], [0.12, 0.08], [0.14, 0], [0.09, 0.03], [0, 0.03]], 18);
    g.position.set(x, y, r[2] - 0.03);
    for (const e of [-0.04, 0.04]) ball(b, plastic(0x1b1420), [x + e, y + 0.19, r[2] - 0.135], [0.02, 0.032, 0.015]);
    mesh(b, new THREE.TorusGeometry(0.15, 0.02, 8, 22), purple, [x, y, r[2] - 0.03]).rotation.x = Math.PI / 2;
    both((q) => {
      for (const z of [-0.2, 0, 0.2]) ball(b, z ? purple : plastic(0xff8a1f), [q * (s[0] + 0.05), s[1], s[2] + z], [0.03, 0.065, 0.065]);
    });
  }
}

export interface Clothes {
  torso: THREE.Material;
  limb: THREE.Material;
  hand: THREE.Material;
  /** Có giày thì không thấy bàn chân thú. */
  shoe: THREE.Material | null;
  /** Áo che bụng. */
  covered: boolean;
}
export function clothes(id: DriverId, gear: GearId): Clothes {
  const s = DRIVERS[id];
  const bare: Clothes = { torso: plastic(s.skin, 0.55), limb: plastic(s.limb, 0.55), hand: plastic(s.hand, 0.5), shoe: null, covered: false };
  switch (gear) {
    case 'racer':
      return { torso: plastic(s.suit[0], 0.5), limb: plastic(s.suit[1], 0.5), hand: plastic(s.suit[2], 0.4), shoe: plastic(0xffffff, 0.35), covered: true };
    case 'monster':
      return { ...bare, shoe: plastic(0x2b2b34, 0.4) };
    case 'winter':
      return { ...bare, hand: plastic(0xe04848, 0.7) };
    case 'tet':
      return { torso: red, limb: red, hand: bare.hand, shoe: plastic(0x8f1d1d, 0.4), covered: true };
    default:
      return bare;
  }
}

/** Mặc phụ kiện nhân vật. Trả về các mảnh khăn và áo choàng để kart.ts cho bay theo gió. */
export function dressBeast(id: DriverId, gear: GearId, beast: Beast, rider: THREE.Object3D): { scarf: THREE.Mesh[]; cape: THREE.Group | null } {
  const s = DRIVERS[id];
  const [tx, ty, tz] = s.torso;
  const { at, r } = beast.skull;
  const scarf: THREE.Mesh[] = [];
  let cape: THREE.Group | null = null;
  /** Nhóm mà mặt cầu bán kính 1 trùng với da đầu. */
  const cap = new THREE.Group();
  cap.position.set(...at);
  cap.scale.set(...r);
  beast.head.add(cap);
  const dome = (mat: THREE.Material, grow: number, open: number, tilt: number): THREE.Mesh => {
    const m = mesh(cap, new THREE.SphereGeometry(grow, 28, 10, 0, Math.PI * 2, 0, open), mat);
    m.rotation.x = -tilt;
    return m;
  };
  const wrap = (mat: THREE.Material, wool: boolean): void => {
    const knot = mesh(rider, new THREE.TorusGeometry(0.19, 0.075, 10, 24), mat, [0, 0.56, 0]);
    knot.rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) scarf.push(ball(rider, mat, [0, 0, 0], [0.125 - i * 0.006, wool ? 0.05 : 0.035, 0.17]));
  };
  const goggles = (strap: THREE.Material, tint: number): void => {
    const lens = plastic(tint, 0.05);
    if (id === 'ech') {
      // Mắt ếch lồi nên kính ôm quanh từng mắt.
      for (const x of [-1, 1]) {
        const m = mesh(beast.head, new THREE.TorusGeometry(0.2, 0.035, 8, 26), strap, [x * 0.275, 0.735, 0.2]);
        m.rotation.y = x * 0.16;
      }
      pipe(beast.head, strap, [[-0.09, 0.735, 0.24], [0.09, 0.735, 0.24]], 0.03);
      const b = mesh(beast.head, new THREE.TorusGeometry(0.49, 0.03, 8, 32, Math.PI), strap, [0, 0.72, 0.1]);
      b.rotation.x = Math.PI / 2 + Math.PI;
      b.scale.y = 0.75;
      return;
    }
    const y = 0.62;
    const band = mesh(cap, new THREE.TorusGeometry(Math.sqrt(1 - y * y) * 1.02, 0.055, 8, 36), strap, [0, y, 0]);
    band.rotation.x = Math.PI / 2;
    for (const x of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(at[0] + x * r[0] * 0.33, at[1] + r[1] * 0.68, at[2] + r[2] * 0.7);
      g.rotation.set(-0.55, x * 0.35, 0);
      mesh(g, new THREE.TorusGeometry(0.105, 0.032, 8, 22), strap);
      ball(g, lens, [0, 0, 0], [0.1, 0.1, 0.05]);
      ball(g, white, [-0.035, 0.04, 0.04], [0.022, 0.014, 0.012]);
      beast.head.add(g);
    }
  };

  if (gear === 'racer') {
    const stripe = plastic(s.suit[2], 0.4);
    // Sọc dọc thân áo trước sau, cổ áo, khóa kéo.
    ball(rider, stripe, [0, 0.27, 0], [tx * 0.36, ty * 1.01, tz * 1.035]);
    mesh(rider, new THREE.TorusGeometry(0.17, 0.05, 8, 24), stripe, [0, 0.55, 0]).rotation.x = Math.PI / 2;
    pipe(rider, plastic(0x3a4450, 0.4), [[0, 0.5, tz * 0.76], [0, 0.3, tz * 1.05], [0, 0.12, tz * 0.96]], 0.014);
    for (const x of [-1, 1]) mesh(rider, new THREE.TorusGeometry(0.098, 0.03, 8, 18), stripe, [x * 0.24, -0.3, 0.7]).rotation.x = 0.35;
  } else if (gear === 'speed') {
    goggles(plastic(0x2a2f3a, 0.4), 0x37c8ff);
    wrap(red, false);
  } else if (gear === 'monster') {
    const shell = plastic(s.suit[0] === 0xffffff ? 0x35b85a : s.suit[0], 0.3);
    dome(shell, 1.09, 1.12, 0.3);
    const lip = mesh(cap, new THREE.TorusGeometry(Math.sin(1.12) * 1.09, 0.05, 8, 36), white);
    const h = new THREE.Vector3(0, Math.cos(1.12) * 1.09, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.3);
    lip.position.copy(h);
    lip.rotation.x = Math.PI / 2 - 0.3;
    const horn = plastic(0xfff1d6, 0.3);
    for (const x of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(at[0] + x * r[0] * 0.62, at[1] + r[1] * 0.82, at[2] + r[2] * 0.12);
      g.rotation.z = -x * 0.55;
      mesh(g, new THREE.TorusGeometry(0.085, 0.025, 8, 18), white).rotation.x = Math.PI / 2;
      ball(g, horn, [0, 0.04, 0], [0.08, 0.1, 0.08]);
      ball(g, horn, [-x * 0.015, 0.13, 0], [0.055, 0.09, 0.055]);
      ball(g, horn, [-x * 0.045, 0.21, 0], [0.03, 0.075, 0.03]).rotation.z = x * 0.35;
      beast.head.add(g);
    }
  } else if (gear === 'explorer') {
    goggles(plastic(0x6b4a2a, 0.5), 0xffb347);
    const [bx, by, bz] = beast.back;
    const bag = plastic(0xc7853a, 0.6);
    const flap = plastic(0x5f8f4a, 0.6);
    mesh(rider, new RoundedBoxGeometry(0.4, 0.38, 0.2, 4, 0.08), bag, [bx, by - 0.04, bz - 0.08]);
    mesh(rider, new RoundedBoxGeometry(0.42, 0.15, 0.22, 4, 0.07), flap, [bx, by + 0.12, bz - 0.08]);
    mesh(rider, new RoundedBoxGeometry(0.24, 0.15, 0.08, 3, 0.035), flap, [bx, by - 0.1, bz - 0.2]);
    ball(rider, gold, [bx, by + 0.03, bz - 0.2], 0.026);
    const mat = mesh(rider, new THREE.CapsuleGeometry(0.06, 0.3, 4, 12), plastic(0xe8dcc0, 0.7), [bx, by + 0.23, bz - 0.08]);
    mat.rotation.z = Math.PI / 2;
    for (const x of [-1, 1]) pipe(rider, bag, [[x * 0.16, 0.5, bz], [x * 0.2, 0.55, 0.02], [x * 0.19, 0.36, tz * 0.9], [x * 0.24, 0.12, 0.05]], 0.026, 0.1);
  } else if (gear === 'winter') {
    const wool = plastic(0xe04848, 0.72);
    const cream = plastic(0xfff1df, 0.75);
    dome(wool, 1.08, 1.0, 0.34);
    const cuff = mesh(cap, new THREE.TorusGeometry(Math.sin(1.0) * 1.07, 0.115, 8, 34), cream);
    cuff.position.copy(new THREE.Vector3(0, Math.cos(1.0) * 1.07, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.34));
    cuff.rotation.x = Math.PI / 2 - 0.34;
    const top = new THREE.Vector3(0, 1.1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -0.34);
    ball(beast.head, cream, [at[0], at[1] + top.y * r[1] + 0.05, at[2] + top.z * r[2]], 0.12);
    wrap(wool, true);
  } else if (gear === 'tet') {
    // Áo cách tân: tà xòe ngắn, cổ đứng, khuy vàng.
    lathe(rider, red, [[tx * 1.02, 0.2], [tx * 1.12, 0.06], [tx * 1.32, -0.07], [tx * 1.28, -0.08], [tx * 0.9, 0.06]], 26).scale.z = 0.92;
    lathe(rider, gold, [[tx * 1.33, -0.045], [tx * 1.36, -0.08], [tx * 1.31, -0.095], [tx * 1.27, -0.07]], 26).scale.z = 0.92;
    mesh(rider, new THREE.CylinderGeometry(0.16, 0.19, 0.11, 22), red, [0, 0.55, 0]);
    mesh(rider, new THREE.TorusGeometry(0.162, 0.018, 8, 24), gold, [0, 0.605, 0]).rotation.x = Math.PI / 2;
    for (const y of [0.45, 0.33, 0.2]) ball(rider, gold, [0, y, tz * Math.sqrt(Math.max(0, 1 - ((y - 0.26) / ty) ** 2)) + 0.012], 0.028);
    if (id !== 'rua' && id !== 'tete') flower(rider, [0, 0.3, -tz - 0.02], 0.13, gold, white, [0, Math.PI, 0]);
    const n = new THREE.Vector3(0.72, 0.62, 0.32).normalize();
    flower(beast.head, [at[0] + n.x * r[0] * 1.03, at[1] + n.y * r[1] * 1.03, at[2] + n.z * r[2] * 1.03], 0.13, gold, red, [-0.5, 0.95, 0]);
    flower(beast.head, [at[0] - r[0] * 0.55, at[1] + r[1] * 0.55, at[2] - r[2] * 0.7], 0.11, gold, red, [0.4, Math.PI + 0.6, 0]);
  } else if (gear === 'halloween') {
    const violet = plastic(0x4a2f80, 0.55);
    const orange = plastic(0xff8a1f, 0.4);
    const hat = new THREE.Group();
    const small = id === 'ech';
    hat.position.set(at[0], at[1] + r[1] * (small ? 1.02 : 0.8), at[2] - r[2] * (small ? 0.42 : 0.16));
    hat.rotation.set(-0.22, 0, 0.1);
    hat.scale.setScalar(small ? 0.74 : (r[0] / 0.46) * 0.95);
    lathe(hat, violet, [[0, 0], [0.56, -0.03], [0.58, 0], [0.56, 0.025], [0.31, 0.05], [0.27, 0.16], [0.17, 0.38], [0.12, 0.47], [0, 0.48]], 30);
    ball(hat, violet, [0.03, 0.5, -0.04], [0.11, 0.13, 0.1]).rotation.z = -0.5;
    ball(hat, violet, [0.12, 0.58, -0.07], [0.05, 0.11, 0.05]).rotation.z = -1;
    lathe(hat, orange, [[0.315, 0.05], [0.325, 0.07], [0.295, 0.15], [0.28, 0.15]], 28);
    mesh(hat, new THREE.TorusGeometry(0.05, 0.016, 6, 4), gold, [0, 0.11, 0.315]).rotation.z = Math.PI / 4;
    beast.head.add(hat);
    cape = new THREE.Group();
    cape.position.set(0, 0.54, 0);
    const deep = Math.max(0.36, -beast.back[2] + 0.14);
    const shape = (a: number, z: number): THREE.LatheGeometry => new THREE.LatheGeometry([[0.17, 0.02], [0.25, -0.04], [a * 0.92, -0.26], [a * 1.08, -0.46], [a * 1.05, -0.47], [a * 0.89, -0.26], [0.22, -0.05], [0.14, 0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 20, Math.PI * 0.5 + z, Math.PI - z * 2);
    mesh(cape, shape(deep, 0), violet);
    mesh(cape, new THREE.TorusGeometry(0.18, 0.04, 8, 22), orange).rotation.x = Math.PI / 2;
    for (const x of [-0.16, 0, 0.16]) ball(cape, orange, [x, -0.38, -deep * 0.99 * Math.cos(x)], [0.035, 0.045, 0.02]);
    rider.add(cape);
  }
  return { scarf, cape };
}
