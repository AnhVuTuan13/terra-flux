import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ANCHORS, along, GAP, HALF_WIDTH, inGap, LENGTH, pointAt, roadY, SEGS } from '../../shared/track.ts';
import { merge, tint } from './bake.ts';

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let seed = 7;
const rnd = (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const M = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

const COARSE = Array.from({ length: Math.floor(LENGTH / 3) }, (_, i) => {
  const s = i * 3;
  const p = pointAt(s);
  return { s, x: p.x, z: p.z, y: inGap(s) || (s > GAP.from - 14 && s < GAP.to) ? roadY(GAP.to + 1) : p.y };
});
const MID = pointAt(GAP.mid);
const WATER = roadY(GAP.to + 1) - 8;

function ground(x: number, z: number): { y: number; d: number; dig: number } {
  let d = Infinity;
  let y = 0;
  let other = Infinity;
  for (const p of COARSE) {
    const q = Math.hypot(p.x - x, p.z - z);
    if (q < d) {
      d = q;
      y = p.y;
    }
    if (Math.abs(along(p.s, GAP.mid)) > 26) other = Math.min(other, q);
  }
  const bump = Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027) * 0.5 + Math.sin(x * 0.011 - z * 0.017) * 0.5 + 0.55;
  let h = y - 0.4 + smooth(15, 75, d) * bump * 17 - smooth(10, 26, d) * y * 0.25;
  const u = (x - MID.x) * Math.sin(MID.yaw) + (z - MID.z) * Math.cos(MID.yaw);
  const w = Math.abs((x - MID.x) * Math.cos(MID.yaw) - (z - MID.z) * Math.sin(MID.yaw));
  const dig = smooth(18, 10.5, Math.abs(u)) * smooth(15, 28, other) * smooth(95, 60, w);
  h += (WATER - 3 - h) * dig;
  return { y: h, d, dig };
}

function terrain(): THREE.Mesh {
  const xs = COARSE.map((p) => p.x);
  const zs = COARSE.map((p) => p.z);
  const x0 = Math.min(...xs) - 150;
  const z0 = Math.min(...zs) - 150;
  const cell = 4;
  const nx = Math.ceil((Math.max(...xs) + 150 - x0) / cell);
  const nz = Math.ceil((Math.max(...zs) + 150 - z0) / cell);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array(pos.length);
  const c = new THREE.Color();
  const grass = new THREE.Color(0x7ed04b);
  const deep = new THREE.Color(0x4fb04a);
  const sand = new THREE.Color(0xf2d58d);
  const rock = new THREE.Color(0xc98a55);
  let i = 0;
  for (let b = 0; b <= nz; b++) {
    for (let a = 0; a <= nx; a++, i += 3) {
      const x = x0 + a * cell;
      const z = z0 + b * cell;
      const g = ground(x, z);
      pos.set([x, g.y, z], i);
      const stripe = (Math.sin(x * 0.09) + Math.sin(z * 0.11 + x * 0.03)) * 0.25 + 0.5;
      c.copy(grass).lerp(deep, stripe * 0.75).lerp(sand, smooth(17, 11, g.d)).lerp(rock, smooth(0.05, 0.5, g.dig));
      c.toArray(col, i);
    }
  }
  const idx: number[] = [];
  for (let b = 0; b < nz; b++) {
    for (let a = 0; a < nx; a++) {
      const p = b * (nx + 1) + a;
      idx.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

function road(): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const at = (s: number, d: number, y: number): [number, number, number] => {
    const p = pointAt(s, d);
    return [p.x, p.y + y, p.z];
  };
  const quad = (s0: number, s1: number, d0: number, y0: number, d1: number, y1: number, color: number): void => {
    const a = at(s0, d0, y0);
    const b = at(s1, d0, y0);
    const e = at(s1, d1, y1);
    const f = at(s0, d1, y1);
    pos.push(...a, ...f, ...b, ...b, ...f, ...e);
    c.set(color);
    for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
  };
  const W = HALF_WIDTH;
  const n = Math.round(LENGTH / 1.5);
  for (let i = 0; i < n; i++) {
    let s0 = (i * LENGTH) / n;
    let s1 = ((i + 1) * LENGTH) / n;
    if (s0 > GAP.from && s1 < GAP.to) continue;
    if (s1 > GAP.from && s0 < GAP.from) s1 = GAP.from - 0.001;
    if (s0 < GAP.to && s1 > GAP.to) s0 = GAP.to + 0.001;
    // Bên trái d âm; thứ tự d0 > d1 để mặt hướng lên.
    quad(s0, s1, W - 0.9, 0, -W + 0.9, 0, i % 8 < 4 ? 0x6d7390 : 0x686e8a);
    const curb = i % 4 < 2 ? 0xffffff : 0xf2553f;
    quad(s0, s1, W, 0.07, W - 0.9, 0.02, curb);
    quad(s0, s1, -W + 0.9, 0.02, -W, 0.07, curb);
    quad(s0, s1, W + 1.3, -0.02, W, 0.07, 0xe9c27a);
    quad(s0, s1, -W, 0.07, -W - 1.3, -0.02, 0xe9c27a);
    quad(s0, s1, W + 1.5, -2.6, W + 1.3, -0.02, 0xc98a55);
    quad(s0, s1, -W - 1.3, -0.02, -W - 1.5, -2.6, 0xc98a55);
    if (i % 6 < 3) quad(s0, s1, 0.13, 0.015, -0.13, 0.015, 0xf4f1e6);
  }
  // Vạch xuất phát ca rô.
  for (let a = 0; a < 2; a++) for (let b = 0; b < 14; b++) quad(a, a + 1, W - 0.9 - b * 1.015, 0.02, W - 0.9 - (b + 1) * 1.015, 0.02, (a + b) % 2 ? 0x1c1f2c : 0xffffff);
  // Mũi tên trên dốc trước vực.
  for (let k = 0; k < 4; k++) {
    const s = GAP.from - 24 + k * 6;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const d = side * j * 0.7;
        const [a, b] = side > 0 ? [d + 0.7, d] : [d, d - 0.7];
        quad(s - j * 0.55, s - j * 0.55 + 1.5, a, 0.03, b, 0.03, 0xffd23f);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

function scatter(geo: THREE.BufferGeometry, mat: THREE.Material, list: { m: THREE.Matrix4; color?: number }[], shadow = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const c = new THREE.Color();
  list.forEach((e, i) => {
    mesh.setMatrixAt(i, e.m);
    if (e.color !== undefined) mesh.setColorAt(i, c.set(e.color));
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  mesh.frustumCulled = false;
  return mesh;
}

const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
const plain = new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.4 });

function rails(): THREE.InstancedMesh {
  const list: { m: THREE.Matrix4; color: number }[] = [];
  const colors = [0xf2553f, 0xffffff, 0x3e8bff, 0xffffff];
  const n = Math.round(LENGTH / 2.3);
  for (let i = 0; i < n; i++) {
    const s = (i * LENGTH) / n;
    if (s > GAP.from - 1 && s < GAP.to + 1) continue;
    for (const d of [-HALF_WIDTH - 0.45, HALF_WIDTH + 0.45]) {
      const p = pointAt(s, d);
      const k = 1 + p.k * -d;
      list.push({ m: M(p.x, p.y + 0.36, p.z, 1, 1, k, p.yaw), color: colors[Math.floor(i / 2) % 4]! });
    }
  }
  return scatter(new RoundedBoxGeometry(0.62, 0.82, 2.22, 2, 0.2), plain, list);
}

function boards(): THREE.InstancedMesh {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffd23f';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#1c1f2c';
  g.lineWidth = 22;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(42, 24);
  g.lineTo(84, 64);
  g.lineTo(42, 104);
  g.stroke();
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const list: { m: THREE.Matrix4 }[] = [];
  let s0 = 0;
  for (const seg of SEGS) {
    if (seg.r && seg.r < 40) {
      const side = Math.sign(seg.turn);
      for (let t = 4; t < seg.len; t += 6.5) {
        const p = pointAt(s0 + t, -side * (HALF_WIDTH + 1.5));
        // Quay mặt vào xe đang tới; lật ngang cho cua trái.
        const m = M(p.x, p.y + 1.5, p.z, 1, 1, 1, p.yaw + Math.PI + side * 0.75);
        if (side < 0) m.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
        list.push({ m });
      }
    }
    s0 += seg.len;
  }
  return scatter(new RoundedBoxGeometry(1.9, 1.9, 0.18, 3, 0.08), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), list);
}

function plants(): THREE.Object3D[] {
  const ballG = new THREE.IcosahedronGeometry(1, 2);
  const small = new THREE.IcosahedronGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2, 8);
  const round = merge([tint(trunk, 0x9a6238, M(0, 1, 0)), tint(ballG, 0x3f9f45, M(0, 3.1, 0, 1.75)), tint(small, 0x57b84c, M(0.7, 4.1, 0.3, 1.2)), tint(small, 0x6ac955, M(-0.6, 4.4, -0.2, 1.05))]);
  const cone = (r: number, h: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, 12);
  const pine = merge([tint(trunk, 0x8a5632, M(0, 0.8, 0)), tint(cone(1.8, 2.4), 0x2c8a5a, M(0, 2.6, 0)), tint(cone(1.4, 2.1), 0x37a067, M(0, 4, 0)), tint(cone(0.95, 1.8), 0x48b877, M(0, 5.3, 0))]);
  const cap = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const dots = [0, 1, 2, 3, 4].map((i) => tint(new THREE.IcosahedronGeometry(1, 0), 0xffffff, M(Math.cos(i * 1.257) * 1.02, 2.15, Math.sin(i * 1.257) * 1.02, 0.24, 0.12, 0.24)));
  const shroom = merge([tint(new THREE.CylinderGeometry(0.42, 0.58, 1.8, 12), 0xfff1da, M(0, 0.9, 0)), tint(cap, 0xff5a48, M(0, 1.6, 0, 1.5, 0.95, 1.5)), tint(new THREE.CircleGeometry(1.5, 20).rotateX(Math.PI / 2), 0xf6d9b8, M(0, 1.61, 0)), ...dots]);
  const rock = merge([tint(new THREE.IcosahedronGeometry(1, 0), 0xb9b4c6, M(0, 0.4, 0, 1.3, 0.9, 1.1)), tint(new THREE.IcosahedronGeometry(1, 0), 0xa49fb5, M(1, 0.2, 0.4, 0.7))]);
  const kinds = [round, pine, shroom, rock];
  const lists: { m: THREE.Matrix4 }[][] = [[], [], [], []];
  const xs = COARSE.map((p) => p.x);
  const zs = COARSE.map((p) => p.z);
  const [ax, bx, az, bz] = [Math.min(...xs) - 90, Math.max(...xs) + 90, Math.min(...zs) - 90, Math.max(...zs) + 90];
  for (let i = 0; i < 1500; i++) {
    const x = ax + rnd() * (bx - ax);
    const z = az + rnd() * (bz - az);
    const g = ground(x, z);
    if (g.d < 14.5 || g.dig > 0.02 || g.d > 105) continue;
    if (ANCHORS.some((a) => Math.hypot(a.x - x, a.z - z) < 7)) continue;
    const grove = Math.sin(x * 0.045) + Math.cos(z * 0.05);
    const r = rnd();
    const kind = r < 0.1 ? 3 : r < 0.24 ? 2 : grove > 0 ? 0 : 1;
    const k = 0.75 + rnd() * 0.75;
    lists[kind]!.push({ m: M(x, g.y - 0.15, z, k, k * (0.9 + rnd() * 0.25), k, rnd() * 6.28) });
  }
  return kinds.map((g, i) => scatter(g, toy, lists[i]!));
}

/** Khinh khí cầu: ở đâu có bóng là ở đó móc vào được. */
function balloon(kind: 'corner' | 'sky', tall: number): THREE.Group {
  const g = new THREE.Group();
  const prof = [[0.35, 0], [0.6, 0.25], [1.7, 1.7], [2.35, 3.1], [2.45, 4.1], [2.1, 5.2], [1.2, 6.05], [0, 6.35]].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = tint(new THREE.LatheGeometry(prof, 32), 0xffffff);
  const col = geo.getAttribute('color') as THREE.BufferAttribute;
  const pos = geo.getAttribute('position');
  const a = new THREE.Color(kind === 'sky' ? 0xff7fb0 : 0xffb21e);
  const b = new THREE.Color(0xfff6e2);
  for (let i = 0; i < pos.count; i++) (Math.floor(i / prof.length) % 8 < 4 ? a : b).toArray(col.array, i * 3);
  const parts = [geo, tint(new RoundedBoxGeometry(0.85, 0.6, 0.85, 3, 0.12), 0xa86c3e, M(0, -1.1, 0))];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) parts.push(tint(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), 0x6b4a30, M(x * 0.36, -0.4, z * 0.36)));
  const m = new THREE.Mesh(merge(parts), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.4, side: THREE.DoubleSide }));
  m.position.y = 3.4;
  m.castShadow = true;
  g.add(m);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.16, 12, 32), new THREE.MeshStandardMaterial({ color: 0x4dfcd6, emissive: 0x22e8c0, emissiveIntensity: 1.1 }));
  ring.name = 'ring';
  g.add(ring);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0x6b4a30 }));
  line.position.y = 1.5;
  g.add(line);
  if (tall) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, tall, 6), line.material);
    rope.position.y = -tall / 2 - 0.7;
    g.add(rope);
  }
  return g;
}

function gantry(): THREE.Group {
  const g = new THREE.Group();
  const p = pointAt(1);
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = p.yaw;
  const W = HALF_WIDTH + 1.6;
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-W, W]) for (let i = 0; i < 6; i++) parts.push(tint(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16), i % 2 ? 0xffffff : 0xf2553f, M(x, 0.55 + i * 1.1, 0)));
  const m = new THREE.Mesh(merge(parts), toy);
  m.castShadow = true;
  g.add(m);
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#17324a';
  c.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 64; i++) {
    c.fillStyle = i % 2 ? '#fff' : '#17324a';
    c.fillRect((i % 32) * 32, i < 32 ? 0 : 112, 32, 16);
  }
  c.fillStyle = '#ffd23f';
  c.font = '900 84px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('TERRA-FLUX', 512, 68);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map, roughness: 0.6 });
  const side = new THREE.MeshStandardMaterial({ color: 0x17324a });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 1, 2.3, 0.4), [side, side, side, side, face, face]);
  sign.position.y = 6.4;
  sign.castShadow = true;
  g.add(sign);
  return g;
}

export interface Scenery {
  update(t: number): void;
  /** Vòng móc của từng điểm neo. */
  rings: THREE.Object3D[];
}

export function buildScenery(scene: THREE.Scene): Scenery {
  scene.add(terrain(), road(), rails(), boards(), ...plants(), gantry());

  const water = new THREE.Mesh(new THREE.PlaneGeometry(200, 46).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x35b8e8, roughness: 0.12, metalness: 0.1 }));
  water.position.set(MID.x, WATER, MID.z);
  water.rotation.y = MID.yaw;
  scene.add(water);
  // Vách đá dưới hai mép vực.
  for (const s of [GAP.from - 2.2, GAP.to + 2.2]) {
    const p = pointAt(s);
    const h = roadY(s) - WATER + 3;
    const cliff = new THREE.Mesh(new RoundedBoxGeometry(HALF_WIDTH * 2 + 3, h, 4.4, 3, 0.4), new THREE.MeshStandardMaterial({ color: 0xc98a55, roughness: 0.95 }));
    cliff.position.set(p.x, roadY(GAP.to + 1) - 0.16 - h / 2 + (s < GAP.from ? 0.6 : 0), p.z);
    cliff.rotation.y = p.yaw;
    cliff.receiveShadow = true;
    scene.add(cliff);
  }

  const puff = new THREE.IcosahedronGeometry(1, 2);
  const cloud = merge([[0, 0, 0, 5], [4.6, -0.6, 0.5, 3.7], [-4.8, -0.5, -0.4, 3.9], [2, 1.9, -1, 3.4], [-2.2, 1.6, 0.8, 3], [8, -1.4, 0, 2.3], [-8.2, -1.3, 0, 2.5]].map(([x, y, z, r]) => tint(puff, 0xffffff, M(x!, y!, z!, r!, r! * 0.72, r!))));
  const clouds = new THREE.Group();
  const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0xbfe6ff, emissiveIntensity: 0.35, fog: false });
  const cl: { m: THREE.Matrix4 }[] = [];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * 6.283 + rnd() * 0.2;
    const r = 230 + rnd() * 190;
    cl.push({ m: M(Math.cos(a) * r, 62 + rnd() * 60, Math.sin(a) * r, 1.4 + rnd() * 1.7, 1.3 + rnd(), 1.4 + rnd() * 1.3, rnd() * 6) });
  }
  clouds.add(scatter(cloud, cm, cl, false));
  clouds.position.set(-95, 0, 185);
  scene.add(clouds);

  const balloons = ANCHORS.map((a) => {
    const g = balloon(a.kind, a.kind === 'corner' ? a.y - ground(a.x, a.z).y - 0.7 : 0);
    g.position.set(a.x, a.y, a.z);
    scene.add(g);
    return g;
  });
  return {
    rings: balloons.map((b) => b.getObjectByName('ring')!),
    update(t) {
      clouds.rotation.y = t * 0.004;
      balloons.forEach((b, i) => {
        b.rotation.z = Math.sin(t * 0.8 + i * 2) * 0.03;
        b.getObjectByName('ring')!.rotation.y = t * 1.6;
      });
    },
  };
}
