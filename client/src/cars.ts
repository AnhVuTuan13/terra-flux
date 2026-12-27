import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { KartId } from '../../shared/net.ts';
import { ball, lathe, mesh, pipe, plastic, soft } from './shapes.ts';

type P = [number, number, number];
interface Axle {
  x: number;
  z: number;
  r: number;
  w: number;
}
/** Chỗ gắn phụ kiện: mọi bộ phụ kiện lắp được lên mọi xe. */
export interface Mounts {
  /** Trên mũi xe. */
  nose: P;
  /** Hông xe, lấy đối xứng hai bên. */
  side: P;
  /** Hai góc sau, nhìn rõ nhất khi đua. */
  rear: P;
}
export interface CarSpec {
  name: string;
  note: string;
  front: Axle;
  rear: Axle;
  /** Số gai lốp và độ dày gai. */
  lugs: number;
  lug: number;
  mounts: Mounts;
  /** Chắn bùn tròn, xoay theo bánh lái. */
  fender?: boolean;
  build(k: Paint): void;
}
/** Chất liệu dùng chung khi dựng một xe. */
export interface Paint {
  b: THREE.Group;
  /** Sơn chính theo màu đội, màu phụ đi kèm. */
  tube: THREE.Material;
  trim: THREE.Material;
  cream: THREE.Material;
  dark: THREE.Material;
  metal: THREE.Material;
  /** Sáng rực lên khi tăng tốc. */
  glow: THREE.Material;
  num: number;
}

export const lamp = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd76a, emissiveIntensity: 1.1, roughness: 0.3 });
export const glass = new THREE.MeshPhysicalMaterial({ color: 0xa8ecff, transparent: true, opacity: 0.4, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
const ink = plastic(0x1b2430, 0.4);

const box = (k: Paint, mat: THREE.Material, size: P, at: P, r = 0.05, rx = 0, rz = 0): THREE.Mesh => {
  const m = mesh(k.b, new RoundedBoxGeometry(...size, 2, Math.min(r, ...size.map((v) => v / 2.01))), mat, at);
  m.rotation.set(rx, 0, rz);
  return m;
};
/** Ống đối xứng hai bên. */
const twin = (k: Paint, mat: THREE.Material, pts: P[], r: number, bend = 0.18): void => {
  for (const x of [-1, 1]) pipe(k.b, mat, pts.map(([a, b, c]): P => [a * x, b, c]), r, bend);
};
/** Một ống liền chạy từ trái sang phải: nửa trái cho trước, nửa phải soi gương. */
const arch = (k: Paint, mat: THREE.Material, half: P[], r: number, bend = 0.18): void => {
  pipe(k.b, mat, [...half.map(([a, b, c]): P => [-a, b, c]), ...[...half].reverse()], r, bend);
};

const STROKES: Record<number, number[][][]> = {
  1: [[[-0.3, 0.6], [0.05, 1], [0.05, -1]]],
  2: [[[-0.5, 0.6], [-0.3, 1], [0.35, 1], [0.5, 0.5], [-0.5, -1], [0.55, -1]]],
  3: [[[-0.5, 1], [0.5, 1], [0, 0.2], [0.5, -0.1], [0.45, -0.85], [-0.1, -1], [-0.5, -0.8]]],
  4: [[[0.25, -1], [0.25, 1], [-0.55, -0.35], [0.6, -0.35]]],
  5: [[[0.5, 1], [-0.4, 1], [-0.45, 0.1], [0.3, 0.2], [0.55, -0.4], [0.2, -1], [-0.5, -0.9]]],
  6: [[[0.4, 1], [-0.3, 0.5], [-0.5, -0.5], [-0.1, -1], [0.45, -0.75], [0.45, -0.1], [0, 0.1], [-0.45, -0.2]]],
  7: [[[-0.5, 1], [0.55, 1], [-0.15, -1]]],
  8: [[[0, 0.05], [-0.45, 0.45], [-0.2, 1], [0.2, 1], [0.45, 0.45], [0, 0.05], [-0.5, -0.45], [-0.25, -1], [0.25, -1], [0.5, -0.45], [0, 0.05]]],
};
/** Biển số tròn; dir 1 nhìn về trước, −1 nhìn về sau. */
function plate(k: Paint, at: P, r: number, dir: 1 | -1, tilt = 0): void {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.set(tilt, dir > 0 ? 0 : Math.PI, 0);
  mesh(g, new THREE.CylinderGeometry(r, r, 0.035, 28), k.cream).rotation.x = Math.PI / 2;
  mesh(g, new THREE.TorusGeometry(r, 0.022, 8, 28), ink);
  for (const line of STROKES[k.num] ?? []) pipe(g, ink, line.map(([x, y]): P => [x! * r * 0.62, y! * r * 0.62, 0.024]), r * 0.13, r * 0.16);
  k.b.add(g);
}
const bolt = (k: Paint, at: P, r = 0.024): void => void ball(k.b, k.metal, at, r);

/** Sàn, bàn đạp, chỗ gác chân. */
function floor(k: Paint, w = 0.42, y = 0.35): void {
  box(k, k.dark, [w * 2, 0.05, 1.42], [0, y, 0.38], 0.025);
  for (const z of [0.1, 0.28, 0.46]) box(k, k.metal, [w * 1.5, 0.014, 0.03], [0, y + 0.03, z], 0.006);
  // Hai bàn đạp nghiêng và thanh gác chân.
  for (const [x, m] of [[-0.24, k.metal], [0.24, k.trim]] as const) {
    pipe(k.b, k.metal, [[x, y, 1.0], [x, y + 0.16, 0.99]], 0.018);
    box(k, m, [0.15, 0.2, 0.035], [x, y + 0.18, 0.97], 0.015, -0.5);
  }
  pipe(k.b, k.metal, [[-w * 0.9, y + 0.07, 0.72], [w * 0.9, y + 0.07, 0.72]], 0.022);
}
/** Ghế nệm đen, lưng ghế thấp để thấy lưng và đuôi nhân vật từ phía sau. */
function seat(k: Paint, long = 0.7): void {
  box(k, k.trim, [0.64, 0.34, long * 0.9], [0, 0.55, -0.5], 0.07);
  box(k, k.dark, [0.74, 0.15, long], [0, 0.82, -0.5 + (long - 0.7) * 0.4], 0.07);
  for (const x of [-1, 1]) box(k, k.dark, [0.11, 0.13, long * 0.86], [x * 0.35, 0.9, -0.52], 0.055);
  box(k, k.dark, [0.62, 0.32, 0.11], [0, 1.03, -0.9], 0.055, 0.2);
  box(k, k.trim, [0.5, 0.2, 0.04], [0, 1.02, -0.965], 0.02, 0.2);
}
/** Động cơ lõi Flux phát sáng phía sau. */
function engine(k: Paint, at: P = [0, 0.7, -1.2], r = 0.17, pots = true): void {
  const [x, y, z] = at;
  box(k, k.dark, [0.5, 0.22, 0.34], [x, y - 0.2, z + 0.02], 0.06);
  ball(k.b, k.glow, at, r);
  for (const a of [0.55, -0.55]) {
    const m = mesh(k.b, new THREE.TorusGeometry(r * 1.12, 0.026, 8, 26), k.metal, at);
    m.rotation.y = a;
  }
  for (const s of [-1, 1]) {
    ball(k.b, k.metal, [x + s * r * 1.18, y, z], [0.05, 0.085, 0.085]);
    if (!pots) continue;
    pipe(k.b, k.metal, [[s * 0.2, y - 0.15, z], [s * 0.27, y - 0.19, z - 0.14], [s * 0.28, y - 0.17, z - 0.3]], 0.05, 0.08);
    const m = lathe(k.b, k.metal, [[0.05, 0], [0.085, 0.14], [0.07, 0.14], [0.04, 0.02]], 16);
    m.position.set(s * 0.28, y - 0.17, z - 0.28);
    m.rotation.x = -Math.PI / 2;
  }
}
const axles = (k: Paint, f: Axle, r: Axle): void => {
  for (const q of [f, r]) pipe(k.b, k.metal, [[-q.x + 0.05, q.r, q.z], [q.x - 0.05, q.r, q.z]], 0.042);
};
/** Cản trước: một ống tròn khép kín, bo góc. */
const hoop = (k: Paint, mat: THREE.Material, w: number, y0: number, y1: number, z: number, r: number, bend = 0.16): void =>
  pipe(k.b, mat, [[-w, y0, z], [w, y0, z], [w, y1, z - 0.06], [-w, y1, z - 0.06]], r, bend, true);

export const CARS: Record<KartId, CarSpec> = {
  classic: {
    name: 'Terra Classic', note: 'Khung ống uốn liền, ghế dài',
    front: { x: 0.84, z: 0.92, r: 0.33, w: 0.15 }, rear: { x: 0.86, z: -0.86, r: 0.37, w: 0.19 }, lugs: 14, lug: 0.035,
    mounts: { nose: [0, 0.78, 1.28], side: [0.74, 0.5, 0.05], rear: [0.52, 1.24, -1.12] },
    build(k) {
      floor(k);
      seat(k, 0.86);
      axles(k, this.front, this.rear);
      const y = 0.36;
      pipe(k.b, k.tube, [[-0.47, y, 1.12], [0.47, y, 1.12], [0.45, y, -1.05], [-0.45, y, -1.05]], 0.056, 0.22, true);
      // Một ống liền: từ mũi, vuốt qua tay vịn, vòng sau lưng ghế rồi sang bên kia.
      arch(k, k.tube, [[0.44, y, 1.08], [0.5, 0.7, 0.62], [0.58, 0.82, -0.2], [0.58, 1.24, -1.08]], 0.054, 0.26);
      arch(k, k.tube, [[0.45, y, -0.98], [0.5, 0.62, -1.4]], 0.05, 0.16);
      // Vè hông.
      twin(k, k.tube, [[0.45, y, 0.48], [0.78, y, 0.4], [0.78, y, -0.34], [0.45, y, -0.42]], 0.05, 0.2);
      hoop(k, k.tube, 0.52, 0.3, 0.64, 1.44, 0.056);
      twin(k, k.metal, [[0.3, 0.34, 1.1], [0.3, 0.38, 1.42]], 0.036);
      plate(k, [0, 0.49, 1.44], 0.19, 1, -0.15);
      plate(k, [0, 0.5, -1.45], 0.15, -1);
      engine(k, [0, 0.74, -1.17]);
      for (const x of [-1, 1]) {
        for (const z of [0.4, -0.34]) bolt(k, [x * 0.8, y + 0.045, z]);
        bolt(k, [x * 0.47, y + 0.055, 1.05]);
        box(k, k.cream, [0.02, 0.09, 0.42], [x * 0.835, y, 0.03], 0.01);
      }
    },
  },
  monster: {
    name: 'Mini Monster', note: 'Bốn bánh khổng lồ, khung cao',
    front: { x: 0.98, z: 0.98, r: 0.54, w: 0.25 }, rear: { x: 1, z: -0.94, r: 0.6, w: 0.29 }, lugs: 12, lug: 0.075,
    mounts: { nose: [0, 0.98, 1.2], side: [0.62, 0.72, 0.02], rear: [0.62, 1.46, -1.02] },
    build(k) {
      floor(k, 0.4, 0.4);
      seat(k);
      axles(k, this.front, this.rear);
      const y = 0.5;
      // Thân nhỏ gọn giữa bốn bánh.
      box(k, k.tube, [1.02, 0.3, 0.66], [0, 0.62, 1.05], 0.13, 0.12);
      twin(k, k.tube, [[0.46, y, 1.1], [0.5, y, -1.1]], 0.062);
      for (const x of [-1, 1]) {
        box(k, k.tube, [0.12, 0.24, 1.0], [x * 0.5, 0.62, 0.08], 0.055);
        box(k, k.cream, [0.02, 0.1, 0.62], [x * 0.566, 0.64, 0.08], 0.01);
        // Giảm xóc lò xo.
        for (const z of [0.98, -0.94]) {
          pipe(k.b, k.metal, [[x * 0.5, 0.82, z * 0.86], [x * 0.7, 0.5, z]], 0.03);
          for (let i = 0; i < 4; i++) {
            const c = mesh(k.b, new THREE.TorusGeometry(0.062, 0.018, 6, 14), k.trim, [x * (0.53 + i * 0.04), 0.77 - i * 0.064, z * (0.88 + i * 0.026)]);
            c.rotation.set(Math.PI / 2, x * 0.55, 0);
          }
        }
        // Ống xả giả dựng đứng.
        pipe(k.b, k.metal, [[x * 0.42, 0.62, -1.02], [x * 0.62, 0.7, -1.12], [x * 0.64, 1.3, -1.2]], 0.058, 0.12);
        ball(k.b, ink, [x * 0.64, 1.335, -1.206], [0.046, 0.03, 0.046]);
        // Đèn pha tròn to.
        const l = lathe(k.b, k.metal, [[0, -0.09], [0.1, -0.07], [0.145, 0.03], [0.15, 0.06], [0.12, 0.06]], 20);
        l.rotation.x = Math.PI / 2;
        l.position.set(x * 0.33, 0.8, 1.38);
        ball(k.b, lamp, [x * 0.33, 0.8, 1.42], [0.122, 0.122, 0.05]);
      }
      // Khung bảo vệ cao, chỉ là ống mảnh nên vẫn thấy nhân vật.
      arch(k, k.tube, [[0.5, 0.72, 0.56], [0.62, 1.12, 0.1], [0.66, 1.46, -0.98]], 0.052, 0.3);
      twin(k, k.tube, [[0.5, y, -1.06], [0.64, 1.44, -1.0]], 0.045);
      hoop(k, k.metal, 0.62, 0.4, 0.74, 1.62, 0.075, 0.2);
      twin(k, k.metal, [[0.34, 0.5, 1.1], [0.34, 0.5, 1.6]], 0.05);
      plate(k, [0, 0.58, 1.62], 0.18, 1, -0.12);
      plate(k, [0, 0.56, -1.4], 0.16, -1);
      engine(k, [0, 0.78, -1.14], 0.18, false);
    },
  },
  flux: {
    name: 'Flux Racer', note: 'Mũi bo tròn, lõi Flux, hai cánh nhỏ',
    front: { x: 0.86, z: 0.98, r: 0.31, w: 0.15 }, rear: { x: 0.88, z: -0.9, r: 0.39, w: 0.23 }, lugs: 18, lug: 0.018,
    mounts: { nose: [0, 0.72, 1.14], side: [0.74, 0.62, -0.1], rear: [0.62, 1.12, -1.2] },
    build(k) {
      floor(k);
      seat(k);
      axles(k, this.front, this.rear);
      // Vỏ mũi bo tròn liền khối, che phần chân.
      ball(k.b, k.tube, [0, 0.47, 0.96], [0.43, 0.27, 0.78]);
      ball(k.b, k.cream, [0, 0.475, 1.1], [0.13, 0.275, 0.7]);
      ball(k.b, k.trim, [0, 0.44, 1.6], [0.2, 0.12, 0.16]);
      box(k, k.tube, [1.24, 0.05, 0.26], [0, 0.3, 1.5], 0.025);
      for (const x of [-1, 1]) {
        box(k, k.trim, [0.05, 0.18, 0.3], [x * 0.62, 0.36, 1.5], 0.025);
        // Hốc hông thuôn dài với vệt sáng.
        ball(k.b, k.tube, [x * 0.58, 0.47, -0.08], [0.21, 0.2, 0.66]);
        ball(k.b, ink, [x * 0.6, 0.49, 0.48], [0.12, 0.11, 0.09]);
        box(k, k.glow, [0.03, 0.045, 0.62], [x * 0.775, 0.51, -0.1], 0.015);
        // Hai cánh sau nhỏ, tách rời.
        pipe(k.b, k.metal, [[x * 0.4, 0.6, -1.06], [x * 0.5, 1.06, -1.2]], 0.03);
        box(k, k.tube, [0.44, 0.05, 0.3], [x * 0.56, 1.1, -1.22], 0.025, 0.22);
        box(k, k.trim, [0.04, 0.24, 0.36], [x * 0.79, 1.1, -1.22], 0.02, 0.12);
        // Vòi phản lực.
        const m = lathe(k.b, k.metal, [[0.07, 0], [0.12, 0.2], [0.1, 0.2], [0.06, 0.04]], 18);
        m.position.set(x * 0.36, 0.5, -1.24);
        m.rotation.x = -Math.PI / 2;
        ball(k.b, k.glow, [x * 0.36, 0.5, -1.32], [0.08, 0.08, 0.03]);
        ball(k.b, lamp, [x * 0.24, 0.56, 1.52], [0.075, 0.04, 0.06]);
      }
      arch(k, k.tube, [[0.42, 0.42, 0.3], [0.5, 0.78, 0.05], [0.5, 1.12, -0.96]], 0.045, 0.24);
      ball(k.b, k.tube, [0, 0.52, -1.0], [0.44, 0.2, 0.36]);
      engine(k, [0, 0.8, -1.2], 0.22, false);
      plate(k, [0, 0.72, 1.24], 0.15, 1, -1.05);
      plate(k, [0, 0.46, -1.38], 0.14, -1);
    },
  },
  bubble: {
    name: 'Bubble Kart', note: 'Thân tròn thấp, chắn bùn, mũi bóng',
    front: { x: 0.8, z: 0.86, r: 0.33, w: 0.17 }, rear: { x: 0.82, z: -0.82, r: 0.36, w: 0.19 }, lugs: 16, lug: 0.022, fender: true,
    mounts: { nose: [0, 0.82, 0.98], side: [0.72, 0.62, 0.02], rear: [0.52, 0.98, -1.02] },
    build(k) {
      floor(k, 0.38);
      seat(k);
      axles(k, this.front, this.rear);
      // Thân bầu: nửa dưới của quả trứng, mép viền tròn; nắp mũi và đuôi.
      const tub = mesh(k.b, new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, Math.PI * 0.46, Math.PI * 0.4), k.tube, [0, 0.72, 0.02]);
      tub.scale.set(0.72, 0.5, 1.28);
      const lip = mesh(k.b, new THREE.TorusGeometry(1, 0.075, 10, 40), k.cream, [0, 0.76, 0.02]);
      lip.rotation.x = Math.PI / 2;
      lip.scale.set(0.7, 1.26, 0.7);
      ball(k.b, k.tube, [0, 0.62, 1.0], [0.52, 0.24, 0.4]);
      ball(k.b, k.tube, [0, 0.66, -1.02], [0.54, 0.24, 0.34]);
      ball(k.b, k.trim, [0, 0.62, 1.42], 0.15);
      for (const x of [-1, 1]) {
        ball(k.b, k.cream, [x * 0.33, 0.74, 1.24], [0.1, 0.1, 0.07]);
        ball(k.b, lamp, [x * 0.33, 0.745, 1.28], [0.078, 0.078, 0.055]);
        ball(k.b, k.trim, [x * 0.36, 0.74, -1.29], [0.075, 0.075, 0.05]);
      }
      // Kính chắn gió nhỏ.
      const w = mesh(k.b, new THREE.CylinderGeometry(0.42, 0.5, 0.3, 24, 1, true, -0.85, 1.7), glass, [0, 0.96, 0.5]);
      w.rotation.x = -0.35;
      arch(k, k.metal, [[0.4, 0.78, 0.8], [0.36, 1.1, 0.72], [0.2, 1.13, 0.83]], 0.02, 0.1);
      engine(k, [0, 0.86, -1.18], 0.16, false);
      for (const x of [-0.24, 0.24]) {
        pipe(k.b, k.metal, [[x, 0.5, -1.0], [x, 0.46, -1.42]], 0.055);
        ball(k.b, ink, [x, 0.46, -1.43], [0.045, 0.045, 0.02]);
      }
      plate(k, [0, 0.845, 1.17], 0.14, 1, -0.95);
      plate(k, [0, 0.6, -1.375], 0.14, -1, 0.1);
    },
  },
  trail: {
    name: 'Trail Explorer', note: 'Cản địa hình, lốp dự phòng, thùng đồ',
    front: { x: 0.88, z: 0.95, r: 0.41, w: 0.19 }, rear: { x: 0.9, z: -0.9, r: 0.43, w: 0.21 }, lugs: 13, lug: 0.055,
    mounts: { nose: [0, 0.94, 1.12], side: [0.74, 0.6, 0.0], rear: [0.56, 1.5, -1.0] },
    build(k) {
      floor(k, 0.42, 0.4);
      seat(k);
      axles(k, this.front, this.rear);
      const y = 0.42;
      pipe(k.b, k.tube, [[-0.48, y, 1.15], [0.48, y, 1.15], [0.48, y, -1.1], [-0.48, y, -1.1]], 0.06, 0.2, true);
      // Nắp mũi vuông bo góc.
      box(k, k.tube, [0.84, 0.2, 0.46], [0, 0.7, 1.05], 0.08, 0.14);
      for (let i = -2; i <= 2; i++) box(k, ink, [0.05, 0.13, 0.03], [i * 0.1, 0.66, 1.28], 0.012);
      // Cản địa hình: ống to, tấm trượt, móc kéo.
      hoop(k, k.dark, 0.6, 0.38, 0.6, 1.56, 0.066, 0.12);
      arch(k, k.dark, [[0.34, 0.6, 1.5], [0.3, 0.92, 1.42]], 0.045, 0.12);
      box(k, k.metal, [0.62, 0.26, 0.04], [0, 0.32, 1.42], 0.02, 0.7);
      for (const x of [-1, 1]) {
        const h = mesh(k.b, new THREE.TorusGeometry(0.055, 0.02, 8, 16), k.trim, [x * 0.42, 0.4, 1.64]);
        h.rotation.y = Math.PI / 2;
        ball(k.b, k.metal, [x * 0.31, 0.72, 1.28], [0.095, 0.095, 0.04]);
        ball(k.b, lamp, [x * 0.31, 0.72, 1.305], [0.075, 0.075, 0.04]);
        // Bậc bảo vệ hông.
        pipe(k.b, k.dark, [[x * 0.48, y, 0.48], [x * 0.8, y, 0.4], [x * 0.8, y, -0.38], [x * 0.48, y, -0.46]], 0.055, 0.14);
        box(k, k.metal, [0.2, 0.03, 0.6], [x * 0.67, y + 0.04, 0.01], 0.012);
        pipe(k.b, k.tube, [[x * 0.48, y, 0.6], [x * 0.54, 0.84, 0.25], [x * 0.6, 0.94, -0.7]], 0.05, 0.2);
        // Hai đèn trên thanh nóc.
        const l = lathe(k.b, k.dark, [[0, -0.07], [0.08, -0.05], [0.1, 0.05], [0.08, 0.05]], 16);
        l.rotation.x = Math.PI / 2;
        l.position.set(x * 0.44, 1.6, -0.98);
        ball(k.b, lamp, [x * 0.44, 1.6, -0.94], [0.08, 0.08, 0.035]);
        ball(k.b, k.trim, [x * 0.44, 1.6, -1.06], [0.05, 0.05, 0.02]);
      }
      arch(k, k.tube, [[0.48, y, -0.86], [0.6, 0.94, -0.96], [0.6, 1.5, -1.0]], 0.052, 0.18);
      // Lốp dự phòng thấp dưới đuôi nhân vật.
      const spare = mesh(k.b, new THREE.TorusGeometry(0.23, 0.095, 10, 26), k.dark, [0, 0.76, -1.36]);
      spare.scale.z = 0.95;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        box(k, k.dark, [0.06, 0.05, 0.16], [Math.cos(a) * 0.32, 0.76 + Math.sin(a) * 0.32, -1.36], 0.015, 0, a + Math.PI / 2);
      }
      plate(k, [0, 0.76, -1.41], 0.17, -1);
      // Thùng đồ nhỏ và cuộn đệm hai bên.
      box(k, plastic(0x9a6a3c, 0.5), [0.34, 0.3, 0.4], [-0.6, 1.08, -1.08], 0.05);
      for (const z of [-1.18, -0.98]) box(k, k.cream, [0.35, 0.31, 0.035], [-0.6, 1.08, z], 0.012);
      const roll = mesh(k.b, new THREE.CapsuleGeometry(0.12, 0.26, 4, 16), plastic(0x5f8f5a, 0.7), [0.6, 1.06, -1.08]);
      roll.rotation.x = Math.PI / 2;
      for (const z of [-1.18, -0.98]) mesh(k.b, new THREE.TorusGeometry(0.122, 0.016, 6, 18), k.cream, [0.6, 1.06, z]);
      for (const x of [-1, 1]) box(k, k.dark, [0.4, 0.035, 0.5], [x * 0.6, 0.92, -1.08], 0.015);
      plate(k, [0, 0.83, 1.12], 0.13, 1, -1.35);
      engine(k, [0, 0.62, -1.08], 0.13);
    },
  },
};

/** Nửa vòng ôm trên bánh, gốc tọa độ ở tâm bánh. */
export function buildFender(hub: THREE.Object3D, q: Axle, paint: THREE.Material, edge: THREE.Material): void {
  mesh(hub, new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.44), paint, [0, 0.02, 0]).scale.set(q.w * 1.7, q.r + 0.15, q.r + 0.18);
  const e = mesh(hub, new THREE.TorusGeometry(1, 0.07, 6, 24), edge, [0, 0.1, 0]);
  e.rotation.x = Math.PI / 2;
  e.scale.set(q.w * 1.69, q.r + 0.17, 0.5);
}

/** Bánh xe: lốp có gai, mâm sáng năm chấu, ốc. */
export function buildWheel(spin: THREE.Object3D, q: Axle, side: number, lugs: number, lug: number, hub: THREE.Material, metal: THREE.Material, snow: boolean): void {
  const rubber = soft(0x25252d);
  const { r, w } = q;
  const h = r * 0.56;
  mesh(spin, new THREE.LatheGeometry([[h * 0.9, -w * 0.92], [r * 0.85, -w], [r * 0.96, -w * 0.72], [r, -w * 0.3], [r, w * 0.3], [r * 0.96, w * 0.72], [r * 0.85, w], [h * 0.9, w * 0.92]].map(([a, c]) => new THREE.Vector2(a, c)), 32), rubber).rotation.z = Math.PI / 2;
  const block = new THREE.BoxGeometry(w * 0.86, lug + 0.02, ((Math.PI * 2 * r) / lugs) * 0.5);
  const stud = snow ? new THREE.SphereGeometry(0.03, 8, 6) : null;
  const white = plastic(0xffffff, 0.6);
  for (let i = 0; i < lugs * 2; i++) {
    const a = (i / (lugs * 2)) * Math.PI * 2;
    const m = mesh(spin, block, rubber, [(i % 2 ? 1 : -1) * w * 0.46, Math.cos(a) * (r + lug * 0.3), Math.sin(a) * (r + lug * 0.3)]);
    m.rotation.set(a, (i % 2 ? 1 : -1) * 0.25, 0, 'XYZ');
    if (stud && i % 2) mesh(spin, stud, white, [((i % 3) - 1) * w * 0.5, Math.cos(a) * (r + lug), Math.sin(a) * (r + lug)]);
  }
  // Mâm lõm, chấu nổi.
  const face = side * w * 0.8;
  const disc = mesh(spin, new THREE.CylinderGeometry(h, h, w * 1.3, 24), metal);
  disc.rotation.z = Math.PI / 2;
  mesh(spin, new THREE.TorusGeometry(h, r * 0.055, 8, 28), hub, [face * 1.1, 0, 0]).rotation.y = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    pipe(spin, hub, [[face * 1.02, 0, 0], [face * 1.08, Math.cos(a) * h, Math.sin(a) * h]], r * 0.085);
    ball(spin, metal, [face * 1.18, Math.cos(a + 0.63) * h * 0.4, Math.sin(a + 0.63) * h * 0.4], r * 0.05);
  }
  ball(spin, hub, [face * 1.1, 0, 0], [r * 0.14, r * 0.2, r * 0.2]);
}
