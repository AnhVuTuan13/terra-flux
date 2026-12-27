import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Look } from '../../shared/maps.ts';
import { merge, tint } from './bake.ts';

export const M = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

type G = THREE.BufferGeometry;
/** Khối có thể có phần tự phát sáng vẽ riêng. */
export interface Prop {
  solid?: G;
  glow?: G;
}
export const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
export const glow = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });

const blob = new THREE.IcosahedronGeometry(1, 2);
const lump = new THREE.IcosahedronGeometry(1, 1);
const chunk = new THREE.IcosahedronGeometry(1, 0);
const orb = new THREE.SphereGeometry(1, 18, 12);
/** Bi ít tam giác hơn cho cây cối vì có hàng trăm cây. */
const seed = new THREE.SphereGeometry(1, 11, 8);
const bead = new THREE.SphereGeometry(1, 6, 4);
const dome = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const cyl = (a: number, b: number, h: number, n = 10): G => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r: number, h: number, n = 12): G => new THREE.ConeGeometry(r, h, n);
const box = (x: number, y: number, z: number, r = 0.1): G => new RoundedBoxGeometry(x, y, z, 2, r);
const ring = (r: number, t: number): G => new THREE.TorusGeometry(r, t, 8, 24);
const turn = (n: number, f: (a: number, i: number) => G): G[] => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i));

const trunk = cyl(0.22, 0.34, 2, 8);
const tree = (bark: number, a: number, b: number, c: number): G =>
  merge([tint(trunk, bark, M(0, 1, 0)), tint(blob, a, M(0, 3.1, 0, 1.75)), tint(lump, b, M(0.7, 4.1, 0.3, 1.2)), tint(lump, c, M(-0.6, 4.4, -0.2, 1.05))]);
const pine = (a: number, b: number, c: number): G[] => [tint(trunk, 0x8a5632, M(0, 0.8, 0)), tint(cone(1.8, 2.4), a, M(0, 2.6, 0)), tint(cone(1.4, 2.1), b, M(0, 4, 0)), tint(cone(0.95, 1.8), c, M(0, 5.3, 0))];
/** Cột trụ xương rồng có hai nhánh. */
const saguaro = (k = 1): G[] => [
  tint(cyl(0.42, 0.48, 3, 12), 0x3f9a52, M(0, 1.5 * k, 0, 1, k, 1)),
  tint(seed, 0x3f9a52, M(0, 3 * k, 0, 0.42)),
  ...[-1, 1].flatMap((q) => [tint(cyl(0.2, 0.2, 0.8, 8), 0x4bab5e, M(q * 0.6, (1.3 + q * 0.25) * k, 0, 1, 1, 1, 0, 0, Math.PI / 2)), tint(cyl(0.2, 0.2, 0.9, 8), 0x4bab5e, M(q * 0.95, (1.3 + q * 0.25) * k + 0.4, 0)), tint(bead, 0x4bab5e, M(q * 0.95, (1.3 + q * 0.25) * k + 0.85, 0, 0.2)), tint(bead, 0x4bab5e, M(q * 0.95, (1.3 + q * 0.25) * k, 0, 0.2))]),
  ...turn(8, (a) => tint(new THREE.BoxGeometry(0.05, 2.7, 0.05), 0xe9f5c8, M(Math.sin(a) * 0.45, 1.5 * k, Math.cos(a) * 0.45, 1, k, 1))),
  tint(bead, 0xff6f9d, M(0, 3.45 * k, 0, 0.2, 0.14, 0.2)),
];
/** Cây cành trần có hoa: mai, đào. */
const blossom = (petal: number, heart: number): G =>
  merge([
    tint(cyl(0.12, 0.26, 2.2, 8), 0x6b4630, M(0, 1.1, 0)),
    ...turn(5, (a, i) => tint(cyl(0.05, 0.12, 1.9, 6), 0x6b4630, M(Math.sin(a) * 0.6, 2.7 + (i % 2) * 0.3, Math.cos(a) * 0.6, 1, 1, 1, a, 0.75))),
    ...turn(9, (a, i) => tint(lump, i % 3 ? petal : heart, M(Math.sin(a) * (0.8 + (i % 3) * 0.35), 3 + (i % 4) * 0.42, Math.cos(a) * (0.8 + (i % 3) * 0.35), 0.62 + (i % 2) * 0.2))),
  ]);
const pumpkin = (y = 0.75): G[] => [
  ...turn(7, (a) => tint(seed, 0xff8a1f, M(Math.sin(a) * 0.42, y, Math.cos(a) * 0.42, 0.62, 0.78, 0.62))),
  tint(cyl(0.08, 0.14, 0.45, 8), 0x5a8a3a, M(0, y + 0.85, 0, 1, 1, 1, 0, 0.2)),
];
const jackFace = (y = 0.75, z = 0.98): G[] => [
  ...[-0.32, 0.32].map((x) => tint(cone(0.2, 0.3, 3), 0xffe25a, M(x, y + 0.2, z, 1, 1, 0.3))),
  tint(box(0.8, 0.16, 0.1, 0.04), 0xffe25a, M(0, y - 0.24, z)),
  ...[-0.2, 0.2].map((x) => tint(box(0.14, 0.14, 0.1, 0.02), 0xffe25a, M(x, y - 0.12, z))),
];

const PLANTS = {
  round: (): Prop => ({ solid: tree(0x9a6238, 0x3f9f45, 0x57b84c, 0x6ac955) }),
  sakura: (): Prop => ({ solid: tree(0x7a4a3a, 0xff9ec4, 0xffb9d5, 0xffd3e4) }),
  maple: (): Prop => ({ solid: tree(0x7a4a30, 0xd9482b, 0xee6a30, 0xf58a3a) }),
  amber: (): Prop => ({ solid: tree(0x8a5a34, 0xf0a52c, 0xf7be45, 0xffd76a) }),
  pine: (): Prop => ({ solid: merge(pine(0x2c8a5a, 0x37a067, 0x48b877)) }),
  snowpine: (): Prop => ({ solid: merge([...pine(0x3f8f78, 0x5aa88e, 0xf2faff), tint(cone(1.45, 1.0), 0xffffff, M(0, 3.35, 0)), tint(cone(1.12, 0.9), 0xffffff, M(0, 4.7, 0))]) }),
  mai: (): Prop => ({ solid: blossom(0xffd23f, 0xfff0a0) }),
  dao: (): Prop => ({ solid: blossom(0xff7fa8, 0xffc4d8) }),
  shroom: (): Prop => ({
    solid: merge([
      tint(cyl(0.42, 0.58, 1.8, 12), 0xfff1da, M(0, 0.9, 0)),
      tint(dome, 0xff5a48, M(0, 1.6, 0, 1.5, 0.95, 1.5)),
      tint(new THREE.CircleGeometry(1.5, 20).rotateX(Math.PI / 2), 0xf6d9b8, M(0, 1.61, 0)),
      ...turn(5, (a) => tint(chunk, 0xffffff, M(Math.cos(a) * 1.02, 2.15, Math.sin(a) * 1.02, 0.24, 0.12, 0.24))),
    ]),
  }),
  rock: (): Prop => ({ solid: merge([tint(chunk, 0xb9b4c6, M(0, 0.4, 0, 1.3, 0.9, 1.1)), tint(chunk, 0xa49fb5, M(1, 0.2, 0.4, 0.7))]) }),
  tulip: (): Prop => ({
    solid: merge(turn(7, (a, i) => merge([tint(cyl(0.05, 0.05, 0.8, 5), 0x4fa345, M(Math.sin(a * 2.3) * 0.9, 0.4, Math.cos(a * 1.7) * 0.9)), tint(bead, [0xff5a7a, 0xffc414, 0xffffff][i % 3]!, M(Math.sin(a * 2.3) * 0.9, 0.95, Math.cos(a * 1.7) * 0.9, 0.2, 0.28, 0.2))]))),
  }),
  sunflower: (): Prop => ({
    solid: merge(
      [[0, 0, 2.6], [0.95, 0.5, 2.1], [-0.8, 0.7, 2.3]].flatMap(([x, z, h]) => [
        tint(cyl(0.07, 0.09, h!, 6), 0x4f9a3a, M(x!, h! / 2, z!)),
        tint(bead, 0x5fb04a, M(x! + 0.28, h! * 0.5, z!, 0.34, 0.08, 0.2)),
        ...turn(10, (a) => tint(bead, 0xffc414, M(x! + Math.sin(a) * 0.48, h! + Math.cos(a) * 0.48, z! + 0.1, 0.2, 0.2, 0.07))),
        tint(bead, 0x6b4020, M(x!, h!, z! + 0.14, 0.36, 0.36, 0.14)),
      ]),
    ),
  }),
  melon: (): Prop => ({ solid: merge([tint(seed, 0x3c9a4a, M(0, 0.55, 0, 0.75, 0.6, 0.6)), tint(seed, 0x2f7f3e, M(1.1, 0.42, 0.5, 0.55, 0.45, 0.48)), tint(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI), 0xff5a5a, M(-0.9, 0.35, 0.7, 0.55, 0.5, 0.4))]) }),
  hay: (): Prop => ({ solid: merge([tint(cyl(1.1, 1.1, 1.5, 20), 0xe9bd55, M(0, 1.1, 0, 1, 1, 1, 0, 0, Math.PI / 2)), tint(cyl(0.75, 0.75, 1.54, 16), 0xd6a53f, M(0, 1.1, 0, 1, 1, 1, 0, 0, Math.PI / 2))]) }),
  snowman: (): Prop => ({
    solid: merge([
      tint(seed, 0xffffff, M(0, 0.8, 0, 1)),
      tint(seed, 0xffffff, M(0, 2.1, 0, 0.72)),
      tint(seed, 0xffffff, M(0, 3.1, 0, 0.5)),
      tint(ring(0.48, 0.13), 0xe8505b, M(0, 2.68, 0, 1, 1, 1, 0, Math.PI / 2)),
      tint(cone(0.1, 0.55, 8), 0xff8a1f, M(0, 3.1, 0.68, 1, 1, 1, 0, Math.PI / 2)),
      tint(cyl(0.36, 0.36, 0.55, 14), 0x2b2d3c, M(0, 3.8, 0)),
      tint(cyl(0.6, 0.6, 0.08, 16), 0x2b2d3c, M(0, 3.52, 0)),
      ...[-0.17, 0.17].map((x) => tint(seed, 0x17212e, M(x, 3.24, 0.44, 0.07))),
    ]),
  }),
  igloo: (): Prop => ({ solid: merge([tint(dome, 0xeaf6ff, M(0, 0, 0, 2.3, 2, 2.3)), tint(cyl(0.95, 0.95, 1.3, 16), 0xd6ebfa, M(0, 0.35, 2.2, 1, 1, 1, 0, Math.PI / 2)), tint(cyl(0.68, 0.68, 1.34, 16), 0x3a5670, M(0, 0.35, 2.2, 1, 1, 1, 0, Math.PI / 2))]) }),
  ice: (): Prop => ({ solid: merge([tint(chunk, 0x9fe0f7, M(0, 0.9, 0, 0.6, 1.6, 0.6)), tint(chunk, 0xc9f0fc, M(0.6, 0.5, 0.3, 0.4, 0.95, 0.4, 1)), tint(chunk, 0x86d2f0, M(-0.55, 0.45, 0.2, 0.4, 0.8, 0.4, 2))]) }),
  palm: (): Prop => ({
    solid: merge([
      ...[0, 1, 2, 3, 4].map((i) => tint(cyl(0.2 - i * 0.02, 0.26 - i * 0.02, 1.05, 8), i % 2 ? 0xa9744a : 0x9a673f, M(i * i * 0.07, 0.5 + i, 0, 1, 1, 1, 0, 0, -0.07 * i))),
      ...turn(8, (a, i) => tint(seed, i % 2 ? 0x3fae58 : 0x57c465, M(1.2 + Math.sin(a) * 1.05, 5.1 - (i % 2) * 0.22, Math.cos(a) * 1.05, 0.34, 0.09, 1.25, a, 0.35))),
      ...[0, 2, 4].map((a) => tint(seed, 0x7a4a2c, M(1.2 + Math.sin(a) * 0.3, 4.75, Math.cos(a) * 0.3, 0.22))),
    ]),
  }),
  parasol: (): Prop => ({
    solid: merge([
      tint(cyl(0.06, 0.06, 2.8, 8), 0xffffff, M(0, 1.4, 0)),
      ...turn(8, (a, i) => tint(new THREE.ConeGeometry(1.7, 0.8, 3, 1, false, a, Math.PI / 4), i % 2 ? 0xffffff : 0xff5a5a, M(0, 2.8, 0))),
      tint(box(0.8, 0.12, 2, 0.05), 0x3e8bff, M(1.3, 0.2, 0)),
    ]),
  }),
  shell: (): Prop => ({ solid: merge([...turn(5, (_a, i) => tint(cone(0.17, 0.9, 8), i % 2 ? 0xffb3a0 : 0xffd3c4, M((i - 2) * 0.2, 0.42, 0, 1, 1, 1, 0, 0, Math.PI - (i - 2) * 0.32))), tint(new THREE.TorusGeometry(0.3, 0.13, 8, 5), 0xff9a4d, M(1.1, 0.14, 0.5, 1, 1, 1, 0, Math.PI / 2))]) }),
  cake: (): Prop => ({
    solid: merge([
      tint(box(1.7, 0.9, 1.7, 0.12), 0x3f8f45, M(0, 0.45, 0)),
      tint(box(0.16, 0.94, 1.76, 0.03), 0xffe9a8, M(0, 0.45, 0)),
      tint(box(1.76, 0.94, 0.16, 0.03), 0xffe9a8, M(0, 0.45, 0)),
      tint(box(1.3, 0.8, 1.3, 0.12), 0x4fa650, M(0.15, 1.3, 0.05, 1, 1, 1, 0.5)),
      tint(box(1.36, 0.82, 0.14, 0.03), 0xe3342f, M(0.15, 1.3, 0.05, 1, 1, 1, 0.5)),
    ]),
  }),
  lantern: (): Prop => ({
    solid: merge([tint(cyl(0.07, 0.09, 3.6, 8), 0x7a3a2a, M(0, 1.8, 0)), tint(box(1.3, 0.1, 0.1, 0.03), 0x7a3a2a, M(0.5, 3.5, 0)), tint(cyl(0.3, 0.3, 0.14, 12), 0xffd23f, M(1, 3.2, 0)), tint(cyl(0.3, 0.3, 0.14, 12), 0xffd23f, M(1, 2.2, 0))]),
    glow: merge([tint(seed, 0xff4a35, M(1, 2.7, 0, 0.62, 0.5, 0.62))]),
  }),
  dead: (): Prop => ({
    solid: merge([
      tint(cyl(0.16, 0.42, 3.2, 7), 0x4a3b45, M(0, 1.6, 0, 1, 1, 1, 0, 0.06)),
      ...turn(6, (a, i) => tint(cyl(0.04, 0.13, 1.9, 5), 0x54434e, M(Math.sin(a) * 0.65, 2.5 + i * 0.28, Math.cos(a) * 0.65, 1, 1, 1, a, 0.9 - i * 0.06))),
      ...turn(4, (a, i) => tint(cyl(0.02, 0.06, 1, 4), 0x54434e, M(Math.sin(a) * 1.5, 3.5 + i * 0.3, Math.cos(a) * 1.5, 1, 1, 1, a, 0.2))),
    ]),
  }),
  jack: (): Prop => ({ solid: merge(pumpkin()), glow: merge(jackFace()) }),
  grave: (): Prop => ({ solid: merge([tint(box(1.1, 1.2, 0.28, 0.08), 0x8b8a9c, M(0, 0.6, 0, 1, 1, 1, 0, 0, 0.08)), tint(cyl(0.55, 0.55, 0.28, 18), 0x8b8a9c, M(-0.08, 1.2, 0, 1, 1, 1, 0, Math.PI / 2, 0)), tint(seed, 0x5b5a45, M(0, 0.05, 0.9, 0.8, 0.22, 1.1))]) }),
  /** Cây rừng cao, tán xoè nhiều tầng, dây leo rủ. */
  jungle: (): Prop => ({
    solid: merge([
      tint(cyl(0.35, 0.75, 7, 9), 0x7a5a3c, M(0, 3.5, 0)),
      ...turn(4, (a) => tint(cone(0.3, 1.6, 5), 0x7a5a3c, M(Math.sin(a) * 0.75, 0.6, Math.cos(a) * 0.75, 1, 1, 1, a, -0.35))),
      ...turn(6, (a, i) => tint(lump, i % 2 ? 0x2f9a4a : 0x46b552, M(Math.sin(a) * 1.7, 6.8 + (i % 2) * 0.8, Math.cos(a) * 1.7, 1.7, 0.9, 1.7))),
      tint(lump, 0x5cc85c, M(0, 8.1, 0, 1.9, 1.1, 1.9)),
      ...turn(5, (a, i) => tint(cyl(0.05, 0.05, 2.6 + (i % 2), 5), 0x4f8f3a, M(Math.sin(a) * 2.2, 5.3, Math.cos(a) * 2.2))),
    ]),
  }),
  fern: (): Prop => ({
    solid: merge([...turn(9, (a, i) => tint(bead, i % 2 ? 0x37a34c : 0x58c25a, M(Math.sin(a) * 0.85, 0.75, Math.cos(a) * 0.85, 0.24, 0.07, 1.05, a, -0.55))), ...[0, 2.1, 4.2].map((a) => tint(bead, 0xff5f7e, M(Math.sin(a) * 0.35, 1.25, Math.cos(a) * 0.35, 0.22, 0.3, 0.22)))]),
  }),
  banana: (): Prop => ({
    solid: merge([tint(cyl(0.24, 0.34, 2.6, 8), 0x8fae4a, M(0, 1.3, 0)), ...turn(7, (a, i) => tint(seed, i % 2 ? 0x4fbf4a : 0x76d455, M(Math.sin(a) * 1.2, 2.9 - (i % 2) * 0.25, Math.cos(a) * 1.2, 0.48, 0.07, 1.35, a, -0.25))), ...turn(6, (a) => tint(seed, 0xffd23f, M(Math.sin(a) * 0.24, 2.05, Math.cos(a) * 0.24, 0.1, 0.32, 0.1)))]),
  }),
  cactus: (): Prop => ({ solid: merge(saguaro(1.2)) }),
  barrel: (): Prop => ({ solid: merge([...turn(8, (a) => tint(seed, 0x4bab5e, M(Math.sin(a) * 0.3, 0.55, Math.cos(a) * 0.3, 0.42, 0.62, 0.42))), ...turn(5, (a) => tint(bead, 0xffc414, M(Math.sin(a) * 0.25, 1.18, Math.cos(a) * 0.25, 0.14)))]) }),
  mesa: (): Prop => ({ solid: merge([tint(cyl(1.7, 2.2, 1.6, 9), 0xc9713f, M(0, 0.8, 0)), tint(cyl(1.5, 1.75, 1.2, 9), 0xe09255, M(0, 2.1, 0)), tint(cyl(1.35, 1.5, 0.9, 9), 0xc9713f, M(0, 3.1, 0))]) }),
  bones: (): Prop => ({ solid: merge([...[0, 1, 2, 3].map((i) => tint(new THREE.TorusGeometry(0.8 - i * 0.1, 0.09, 6, 12, Math.PI), 0xfff6e0, M(0, 0, i * 0.55 - 0.8))), tint(orb, 0xfff6e0, M(0, 0.45, 1.6, 0.5, 0.45, 0.7)), ...[-0.2, 0.2].map((x) => tint(orb, 0x4a3b30, M(x, 0.6, 2.1, 0.12)))]) }),
  tower: (): Prop => ({
    solid: merge([tint(box(5, 20, 5, 0.3), 0x4a5a96, M(0, 10, 0)), tint(box(3.6, 6, 3.6, 0.3), 0x5d6fb3, M(0, 23, 0)), tint(cyl(0.12, 0.2, 5, 6), 0xdfe6ff, M(0, 28.5, 0))]),
    glow: merge([...[3, 6.4, 9.8, 13.2, 16.6].flatMap((y, i) => [tint(box(5.12, 0.7, 5.12, 0.05), i % 2 ? 0x57e6ff : 0xffe9a8, M(0, y, 0))]), tint(box(3.72, 0.4, 3.72, 0.05), 0xff5fc8, M(0, 24.5, 0)), tint(orb, 0xff5fc8, M(0, 31, 0, 0.45))]),
  }),
  spire: (): Prop => ({
    solid: merge([tint(cyl(1.9, 2.7, 17, 14), 0x76639f, M(0, 8.5, 0)), tint(dome, 0xa1e9ff, M(0, 17, 0, 2.1, 2.5, 2.1))]),
    glow: merge([4, 8, 12, 15.5].map((y, i) => tint(new THREE.TorusGeometry(2.72 - y * 0.045, 0.16, 6, 24), i % 2 ? 0xff7ad9 : 0x57e6ff, M(0, y, 0, 1, 1, 1, 0, Math.PI / 2)))),
  }),
  /** Cây ánh sáng trong bồn. */
  holo: (): Prop => ({
    solid: merge([tint(cyl(1.1, 0.9, 0.7, 12), 0xe6ecff, M(0, 0.35, 0)), tint(cyl(0.14, 0.2, 2.2, 8), 0xe6ecff, M(0, 1.7, 0))]),
    glow: merge([tint(lump, 0x5ff2c4, M(0, 3.5, 0, 1.25)), tint(lump, 0x9dffdf, M(0.6, 4.4, 0.2, 0.75)), tint(new THREE.TorusGeometry(1.7, 0.05, 6, 28), 0x57e6ff, M(0, 3.4, 0, 1, 1, 1, 0, Math.PI / 2.4))]),
  }),
  lamp: (): Prop => ({ solid: merge([tint(cyl(0.1, 0.16, 5, 8), 0xe6ecff, M(0, 2.5, 0)), tint(box(1.8, 0.16, 0.4, 0.06), 0xe6ecff, M(0.7, 5, 0))]), glow: tint(box(1.4, 0.1, 0.3, 0.04), 0x9fefff, M(0.8, 4.88, 0)) }),
} satisfies Record<string, () => Prop>;
export type PlantId = keyof typeof PLANTS;
export const plant = (id: PlantId): Prop => PLANTS[id]();

const eyes = (y: number, z: number, gap: number, r: number): G[] => [-gap, gap].flatMap((x) => [tint(orb, 0xffffff, M(x, y, z, r)), tint(orb, 0x17212e, M(x, y + r * 0.1, z + r * 0.62, r * 0.55))]);

/** Hình của chướng ngại, mặt quay về +z, bán kính chừng 1 mét trước khi phóng theo r. */
export function creature(look: Look): Prop {
  switch (look) {
    case 'duck': {
      const one = (x: number, z: number, k: number, body: number): G[] =>
        [tint(orb, body, M(0, 0.62, 0, 0.62, 0.5, 0.85)), tint(orb, body, M(0, 1.3, 0.5, 0.42)), tint(cone(0.3, 0.5, 10), body, M(0, 0.85, -0.85, 1, 1, 0.6, 0, -0.9)), tint(box(0.42, 0.12, 0.42, 0.05), 0xff8a1f, M(0, 1.22, 0.98)), ...eyes(1.42, 0.8, 0.2, 0.1), ...[-0.25, 0.25].map((q) => tint(box(0.2, 0.16, 0.36, 0.04), 0xff8a1f, M(q, 0.09, 0.1)))].map((g) => g.applyMatrix4(M(x, 0, z, k)));
      return { solid: merge([...one(0, 0, 1.15, 0xffffff), ...one(0.15, -1.75, 0.65, 0xffd84a), ...one(-0.15, -2.8, 0.65, 0xffd84a), ...one(0.12, -3.85, 0.65, 0xffd84a), ...one(-0.1, -4.85, 0.6, 0xffd84a)]) };
    }
    case 'crab':
      return {
        solid: merge([
          tint(orb, 0xf0503c, M(0, 0.62, 0, 1.15, 0.5, 0.8)),
          ...[-0.35, 0.35].flatMap((x) => [tint(cyl(0.05, 0.05, 0.5, 6), 0xf0503c, M(x, 1.2, 0.35)), tint(orb, 0xffffff, M(x, 1.48, 0.38, 0.2)), tint(orb, 0x17212e, M(x, 1.5, 0.53, 0.1))]),
          ...[-1, 1].flatMap((q) => [tint(orb, 0xff6a50, M(q * 1.35, 0.95, 0.55, 0.45, 0.36, 0.36)), tint(cone(0.2, 0.6, 8), 0xff6a50, M(q * 1.45, 1.35, 0.7, 1, 1, 0.7, 0, 0, q * -0.4)), ...[0, 1, 2].map((i) => tint(cyl(0.06, 0.09, 0.95, 6), 0xd8402e, M(q * 1.1, 0.32, -0.45 + i * 0.4, 1, 1, 1, 0, 0, q * 0.9)))]),
        ]),
      };
    case 'rock':
      return { solid: merge([tint(chunk, 0x9c8f86, M(0, 0, 0, 1)), tint(chunk, 0x857970, M(0.25, 0.3, 0.2, 0.85, 0.8, 0.85, 1)), tint(chunk, 0xaea196, M(-0.3, -0.2, 0.1, 0.8, 0.85, 0.8, 2))]) };
    case 'snow':
      return { solid: merge([tint(new THREE.IcosahedronGeometry(1, 2), 0xffffff), ...turn(9, (a, i) => tint(lump, 0xdcecf8, M(Math.sin(a) * 0.82, Math.cos(a * 2.2) * 0.45, Math.cos(a) * 0.82, 0.2 + (i % 3) * 0.05)))]) };
    case 'pumpkin':
      return { solid: merge(pumpkin(0)), glow: merge(jackFace(0)) };
    case 'leaf':
      return {
        solid: merge(
          Array.from({ length: 54 }, (_, i) => {
            const h = i / 54;
            const a = i * 2.4;
            const r = 0.25 + h * 1.05;
            return tint(box(0.34, 0.05, 0.24, 0.02), [0xd9482b, 0xf0a52c, 0xffd76a, 0xb5542a][i % 4]!, M(Math.sin(a) * r, h * 3.2 + 0.1, Math.cos(a) * r, 1, 1, 1, a, i, i * 0.7));
          }),
        ),
      };
    case 'cloud':
      return {
        solid: merge([[0, 1.2, 0, 1.1], [1, 1, 0.1, 0.8], [-1, 1, -0.1, 0.85], [0.4, 1.7, 0, 0.75], [-0.5, 1.65, 0.1, 0.7]].map(([x, y, z, r]) => tint(blob, 0x6b6690, M(x!, y!, z!, r!, r! * 0.8, r!)))),
        glow: merge([...[-0.35, 0.35].map((x) => tint(orb, 0xffe25a, M(x, 1.35, 0.98, 0.16, 0.1, 0.1))), ...[-0.5, 0.4].map((x) => tint(cone(0.16, 0.9, 4), 0xffe25a, M(x, 0.05, 0, 1, 1, 0.5, 0, Math.PI, 0)))]),
      };
    case 'ghost':
      return {
        solid: merge([tint(dome, 0xf4f0ff, M(0, 1.5, 0, 0.95, 1.05, 0.95)), tint(cyl(0.95, 1.1, 1.1, 18), 0xf4f0ff, M(0, 0.95, 0)), ...turn(7, (a) => tint(orb, 0xf4f0ff, M(Math.sin(a) * 0.82, 0.42, Math.cos(a) * 0.82, 0.32))), ...[-0.34, 0.34].map((x) => tint(orb, 0x2b2140, M(x, 1.75, 0.84, 0.17, 0.26, 0.12))), tint(orb, 0x2b2140, M(0, 1.2, 0.94, 0.2, 0.28, 0.12)), ...[-1, 1].map((q) => tint(orb, 0xf4f0ff, M(q * 1.05, 1.3, 0.5, 0.22, 0.2, 0.5)))]),
      };
    case 'lion':
      return {
        solid: merge([
          tint(orb, 0xe3342f, M(0, 1.6, 1.3, 1.05, 0.95, 0.9)),
          tint(box(1.6, 0.3, 0.8, 0.12), 0xffd23f, M(0, 0.98, 1.85)),
          tint(box(1.4, 0.18, 0.7, 0.08), 0xffffff, M(0, 1.2, 1.9)),
          ...eyes(1.95, 1.95, 0.42, 0.3),
          tint(orb, 0xffd23f, M(0, 1.6, 2.15, 0.24)),
          tint(cone(0.2, 0.8, 8), 0xffd23f, M(0, 2.75, 1.2)),
          ...turn(9, (a) => tint(orb, 0xffffff, M(Math.cos(a) * 1.05, 1.6 + Math.sin(a) * 0.95, 0.95, 0.26))),
          ...[0, 1, 2, 3].flatMap((i) => [tint(orb, i % 2 ? 0xffd23f : 0xe3342f, M(0, 1.3 + Math.sin(i * 2) * 0.12, 0.2 - i * 0.95, 0.85, 0.72, 0.72)), tint(ring(0.74, 0.12), i % 2 ? 0xe3342f : 0xffd23f, M(0, 1.3, -0.25 - i * 0.95))]),
          tint(cone(0.3, 1.1, 8), 0xffffff, M(0, 1.7, -3.5, 1, 1, 1, 0, -0.9)),
          ...[0.6, -2.1].flatMap((z) => [-0.35, 0.35].map((x) => tint(cyl(0.17, 0.2, 0.9, 8), 0xff8a1f, M(x, 0.45, z)))),
        ]),
      };
    case 'cracker':
      return {
        solid: merge([
          tint(cyl(0.04, 0.04, 2, 5), 0x5a3a2a, M(0, 0.16, 0, 1, 1, 1, 0, Math.PI / 2)),
          ...Array.from({ length: 22 }, (_, i) => tint(cyl(0.1, 0.1, 0.52, 8), i % 5 ? 0xe3342f : 0xffd23f, M(i % 2 ? 0.27 : -0.27, 0.2, -0.95 + (i / 21) * 1.9, 1, 1, 0.11, 0, 0, Math.PI / 2))),
        ]),
      };
    case 'surge':
    case 'wave': {
      const s = new THREE.Shape();
      s.moveTo(-3.4, 0);
      s.bezierCurveTo(-1.6, 0.2, -0.9, 3.1, 1, 3.2);
      s.bezierCurveTo(1.9, 3.1, 1.9, 2.1, 1.1, 2.1);
      s.bezierCurveTo(0.5, 1.4, 0.7, 0.4, 1.5, 0);
      const body = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 10 });
      body.translate(0, 0, -0.5);
      const big = look === 'surge';
      if (big) body.scale(1.5, 1.75, 1);
      return { solid: merge([tint(body, big ? 0x1478b8 : 0x2fc3e6), ...Array.from({ length: 15 }, (_, i) => tint(lump, 0xffffff, M((1.15 + (i % 3) * 0.2) * (big ? 1.5 : 1), (2.65 + (i % 2) * 0.35) * (big ? 1.75 : 1), -0.5 + (i + 0.5) / 15, 0.62, 0.5, 0.045)))]) };
    }
    case 'draft':
      // Bốn vòng gió xếp chồng.
      return { glow: merge([0, 1, 2, 3].flatMap((i) => [tint(new THREE.TorusGeometry(1 - i * 0.1, 0.1, 6, 28), i % 2 ? 0xffffff : 0x1f9cf0, M(0, i * 1.7, 0, 1, 1, 1, 0, Math.PI / 2))])) };
    case 'bolt': {
      const s = new THREE.Shape([[0, 0], [1.5, 4.2], [0.5, 4.2], [2.2, 9], [0.9, 9], [2.6, 15], [0.2, 15], [-1, 8], [0.3, 8], [-0.8, 3.6], [0.35, 3.6]].map(([x, y]) => new THREE.Vector2(x, y)));
      return { glow: tint(new THREE.ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }), 0xfff3a0) };
    }
    case 'meteor':
      return {
        solid: merge([tint(chunk, 0x8d86c4, M(0, 1, 0, 0.95)), tint(chunk, 0x6f68a8, M(0.25, 1.25, 0.2, 0.8, 0.78, 0.8, 1)), tint(chunk, 0xa49edb, M(-0.3, 0.8, 0.1, 0.78, 0.8, 0.78, 2))]),
        glow: merge(turn(5, (a, i) => tint(cone(0.16, 0.7, 5), 0x5ff2ff, M(Math.sin(a) * 0.8, 1 + Math.cos(a) * 0.8, i % 2 ? 0.4 : -0.35, 1, 1, 1, 0, 0, -a)))),
      };
    case 'pylon':
      return {
        solid: merge([tint(cyl(2.1, 2.3, 0.3, 20), 0x3a3f78, M(0, 0.12, 0)), tint(cyl(1.5, 2, 0.4, 20), 0xdfe6ff, M(0, 0.4, 0))]),
        glow: merge([tint(cyl(1.05, 1.25, 5.4, 16), 0xff5fc8, M(0, 3.2, 0)), tint(cyl(0.5, 0.6, 6.4, 12), 0xffffff, M(0, 3.7, 0)), ...[1.4, 3, 4.6].map((y) => tint(ring(1.55, 0.13), 0xffd23f, M(0, y, 0, 1, 1, 1, 0, Math.PI / 2)))]),
      };
    case 'pulse':
      // Dài 1 mét dọc đường, được kéo giãn theo bề dài vùng.
      return { glow: merge([[0.5, 0.42, 0xff5fc8], [1.25, 0.34, 0xffa3e0], [1.95, 0.26, 0xffffff]].map(([y, r, c]) => tint(cyl(r!, r!, 1, 10), c!, M(0, y!, 0, 1, 1, 1, 0, Math.PI / 2)))) };
    case 'crack':
    case 'sink':
      return {};
    case 'vine':
      // Gốc ở trên cao, dây dài 1 mét để kéo giãn theo cú đung đưa.
      return {
        solid: merge([
          tint(cyl(0.16, 0.2, 1, 8), 0x5a9a3f, M(0, -0.5, 0)),
          ...Array.from({ length: 9 }, (_, i) => tint(seed, i % 2 ? 0x3aa24a : 0x74cf58, M(i % 2 ? 0.42 : -0.42, -0.12 - i * 0.1, 0, 0.42, 0.022, 0.26, 0, 0, i % 2 ? -0.03 : 0.03))),
          tint(orb, 0x6fbf4a, M(0, -0.97, 0, 0.62, 0.065, 0.62)),
          ...turn(6, (a) => tint(orb, 0xff5f9a, M(Math.sin(a) * 0.5, -0.97, Math.cos(a) * 0.5, 0.24, 0.026, 0.24))),
        ]),
      };
    case 'laser':
      return { solid: merge([tint(box(1.2, 0.7, 1.2, 0.2), 0x2b2f4a, M(0, 7.3, 0))]), glow: merge([tint(cyl(0.16, 0.16, 7, 8), 0xff3f5f, M(0, 3.5, 0)), tint(cyl(0.05, 0.05, 7, 6), 0xffffff, M(0, 3.5, 0.13)), tint(cyl(0.7, 0.7, 0.06, 18), 0xff3f5f, M(0, 0.1, 0))]) };
    case 'gate':
      return {
        solid: merge([tint(box(5, 2.5, 0.6, 0.18), 0xf4f6ff, M(0, 1.25, 0)), ...[-1.8, -0.6, 0.6, 1.8].map((x) => tint(box(0.5, 2.3, 0.64, 0.06), 0xff7a2f, M(x, 1.25, 0, 1, 1, 1, 0, 0, 0.32)))]),
        glow: tint(box(5, 0.24, 0.7, 0.08), 0xff3f5f, M(0, 2.55, 0)),
      };
    case 'log':
      return {
        solid: merge([
          tint(cyl(0.48, 0.66, 10.4, 11), 0x7a5a3c, M(0, 5.2, 0)),
          ...[2.4, 4.6, 7].map((y) => tint(cyl(0.6, 0.62, 0.35, 11), 0x64462c, M(0, y, 0))),
          ...turn(6, (a, i) => tint(lump, i % 2 ? 0x2f9a4a : 0x5cc85c, M(Math.sin(a) * 0.75, 9.8 + (i % 2) * 0.5, Math.cos(a) * 0.75, 0.85, 0.7, 0.85))),
        ]),
      };
    case 'cactus':
      return { solid: merge([...saguaro(), ...turn(7, (a, i) => tint(chunk, i % 2 ? 0xd8a86a : 0xc08a50, M(Math.sin(a) * 0.75, 0.08, Math.cos(a) * 0.75, 0.3)))]) };
    case 'fist':
      return { solid: merge([tint(box(2.5, 2, 2.6, 0.5), 0xa3c266, M(0, 1.1, 0)), ...[-0.95, -0.32, 0.32, 0.95].map((x) => tint(box(0.62, 1, 1, 0.26), 0xb7d47c, M(x, 0.62, 1.2))), tint(box(0.8, 0.8, 1.5, 0.3), 0xb7d47c, M(1.4, 0.8, 0.4))]) };
  }
}

/** Khung đứng yên đi kèm vài chướng ngại: giàn dây leo, giàn laser, cổng tự động. */
export function frame(look: Look): Prop | null {
  const W = 11.4;
  if (look === 'vine')
    return { solid: merge([...[-1, 1].flatMap((q) => [tint(cyl(0.5, 0.85, 12, 9), 0x7a5a3c, M(q * W, 5.6, 0)), ...turn(5, (a, i) => tint(lump, i % 2 ? 0x2f9a4a : 0x5cc85c, M(q * W + Math.sin(a) * 1.7, 11.6 + (i % 2) * 0.8, Math.cos(a) * 1.7, 1.7, 1, 1.7)))]), tint(cyl(0.34, 0.34, W * 2, 8), 0x8a6844, M(0, 10.6, 0, 1, 1, 1, 0, 0, Math.PI / 2)), ...[-7, -3.5, 3.5, 7].map((x) => tint(lump, 0x46b552, M(x, 10.7, 0, 0.9, 0.6, 0.9)))]) };
  if (look === 'laser')
    return { solid: merge([...[-1, 1].map((q) => tint(box(0.8, 8, 0.8, 0.2), 0xdfe6ff, M(q * W, 3.9, 0))), tint(box(W * 2 + 0.8, 0.7, 0.9, 0.2), 0x53609c, M(0, 7.9, 0))]), glow: tint(box(W * 2, 0.14, 0.95, 0.04), 0xff4a6a, M(0, 7.5, 0)) };
  if (look === 'gate')
    return { solid: merge([...[-1, 1].map((q) => tint(box(1, 6.4, 1, 0.24), 0x53609c, M(q * (W - 1.4), 3.1, 0))), tint(box(W * 2 - 1.8, 1, 1.1, 0.24), 0xdfe6ff, M(0, 6.4, 0))]), glow: merge([-1, 1].map((q) => tint(box(0.2, 5, 1.05, 0.04), 0xffc44a, M(q * (W - 1.4), 3, 0)))) };
  return null;
}

/** Biển báo có đèn ở hai lề, chỗ có đàn vật sang đường. */
export function crossing(): { post: G; lamp: G } {
  const s = new THREE.Shape([new THREE.Vector2(0, 1), new THREE.Vector2(0.95, -0.65), new THREE.Vector2(-0.95, -0.65)]);
  const plate = (k: number, d: number): G => {
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelSize: 0.07, bevelThickness: 0.03, bevelSegments: 2 });
    g.scale(k, k, 1);
    return g;
  };
  return {
    post: merge([tint(cyl(0.09, 0.09, 2.7, 8), 0xffffff, M(0, 1.35, 0)), tint(plate(1, 0.1), 0xf2553f, M(0, 3, -0.06)), tint(plate(0.72, 0.1), 0xffffff, M(0, 2.98, 0)), tint(box(0.16, 0.6, 0.1, 0.05), 0x1c1f2c, M(0, 3.05, 0.12)), tint(orb, 0x1c1f2c, M(0, 2.6, 0.12, 0.1))]),
    lamp: merge([-0.42, 0.42].map((x) => tint(orb, 0xffb21e, M(x, 4.35, 0, 0.27)))),
  };
}

/** Quái thú đứng cạnh đường, quay mặt về +z. Tay vẽ riêng vì cử động. */
export function beast(): Prop {
  const fur = 0xa3c266;
  return {
    solid: merge([
      tint(orb, fur, M(0, 6, 0, 4.2, 5, 3.5)),
      tint(orb, 0xdce8ad, M(0, 5.2, 1.5, 2.9, 3.6, 2.4)),
      tint(orb, fur, M(0, 11.3, 0.8, 2.8, 2.4, 2.4)),
      ...[-1.9, 1.9].flatMap((x) => [tint(cone(0.6, 2.6, 10), 0xf3e3c0, M(x, 13.6, 0.4, 1, 1, 1, 0, 0, -x * 0.25)), tint(box(2.2, 3, 2.8, 0.7), 0x8cab55, M(x * 1.2, 1.4, 0.3)), tint(orb, 0x8cab55, M(x * 2.1, 8.4, 0, 1.5))]),
      ...eyes(11.9, 2.7, 0.95, 0.62),
      tint(box(2.6, 0.3, 0.6, 0.1), 0x4a5a30, M(0, 12.75, 2.75, 1, 1, 1, 0, 0.3)),
      tint(orb, 0x5a2a30, M(0, 10.1, 2.7, 1.3, 0.62, 0.5)),
      ...[-0.75, 0.75].map((x) => tint(cone(0.24, 0.8, 8), 0xffffff, M(x, 10.1, 3.1))),
      ...turn(8, (a) => tint(chunk, 0x7d9a4c, M(Math.sin(a) * 2.6, 8.8 + Math.cos(a * 3) * 0.6, Math.cos(a) * 2.2 - 0.6, 0.8))),
    ]),
  };
}

export function gift(look: 'star' | 'money' | 'candy' | 'crystal'): Prop {
  if (look === 'star') {
    const s = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.45 : 1), Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.45 : 1))));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    g.translate(0, 0, -0.12);
    return { glow: tint(g, 0xffe25a) };
  }
  if (look === 'crystal') return { glow: merge([tint(cone(0.62, 1.1, 6), 0x4de3f5, M(0, 0.55, 0)), tint(cone(0.62, 0.8, 6), 0x1fb4dc, M(0, -0.4, 0, 1, 1, 1, 0, Math.PI)), tint(ring(0.95, 0.07), 0xffffff, M(0, 0, 0, 1, 1, 1, 0, Math.PI / 2 - 0.3))]) };
  if (look === 'money') return { solid: merge([tint(box(1.1, 1.6, 0.16, 0.06), 0xe3342f), tint(box(1.14, 0.12, 0.2, 0.03), 0xffd23f, M(0, 0.42, 0)), tint(cyl(0.3, 0.3, 0.22, 20), 0xffd23f, M(0, -0.12, 0, 1, 1, 1, 0, Math.PI / 2))]) };
  return { solid: merge([tint(orb, 0xff7fd0, M(0, 0, 0, 0.62)), tint(ring(0.52, 0.12), 0xffffff, M(0, 0, 0, 1, 1, 1, 0.5)), ...[-1, 1].map((q) => tint(cone(0.42, 0.6, 10), 0x8b5cf0, M(q * 0.85, 0, 0, 1, 1, 1, 0, 0, q * (Math.PI / 2))))]) };
}
/** Nấm bật: thân ngắn, mũ to dẹt cho xe nhảy lên. */
export const bouncer = (): Prop => ({
  solid: merge([
    tint(cyl(0.6, 0.8, 0.5, 14), 0xfff1da, M(0, 0.2, 0)),
    tint(dome, 0xff5fa8, M(0, 0.32, 0, 2.05, 0.6, 2.05)),
    ...turn(6, (a) => tint(orb, 0xffffff, M(Math.sin(a) * 1.3, 0.76, Math.cos(a) * 1.3, 0.34, 0.09, 0.34))),
    tint(orb, 0xffffff, M(0, 0.92, 0, 0.42, 0.08, 0.42)),
  ]),
});
/** Cổng hoa: hai cột và một vòm phủ mai, đào, đèn lồng. */
export function flowerGate(): Prop {
  const W = 10.2;
  const arch = (i: number, n: number): [number, number] => {
    const a = (i / n) * Math.PI;
    return [Math.cos(a) * W, 3.6 + Math.sin(a) * 4.6];
  };
  return {
    solid: merge([
      ...[-1, 1].flatMap((q) => [tint(cyl(0.42, 0.5, 4.2, 12), 0xc8242b, M(q * W, 2, 0)), tint(cyl(0.72, 0.82, 0.6, 12), 0xffd23f, M(q * W, 0.2, 0))]),
      ...Array.from({ length: 24 }, (_, i) => tint(orb, 0xc8242b, M(...arch(i + 0.5, 24), 0, 0.5))),
      ...Array.from({ length: 46 }, (_, i) => {
        const [x, y] = arch(i + 0.5, 46);
        return tint(lump, [0xffd23f, 0xff7fa8, 0xfff0a0, 0xffc4d8][i % 4]!, M(x + Math.sin(i * 5) * 0.4, y + 0.25 + Math.cos(i * 3) * 0.35, i % 2 ? 0.42 : -0.42, 0.52 + (i % 3) * 0.12));
      }),
      ...[-0.5, 0.5].flatMap((q) => [tint(cyl(0.24, 0.24, 0.12, 10), 0xffd23f, M(q * 9, 6.35, 0)), tint(cyl(0.04, 0.04, 0.8, 5), 0xffd23f, M(q * 9, 6.7, 0))]),
    ]),
    glow: merge([-0.5, 0.5].map((q) => tint(orb, 0xff4a35, M(q * 9, 5.85, 0, 0.62, 0.5, 0.62)))),
  };
}
export { bead, blob, box, cone, cyl, orb, turn };
