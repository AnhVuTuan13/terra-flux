import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { weatherAt } from '../../shared/hazards.ts';
import { TUNE } from '../../shared/sim.ts';
import type { MapId, YardId } from '../../shared/maps.ts';
import { Cut, HALF_WIDTH, trackOf, type Track } from '../../shared/track.ts';
import { arena, outside } from './arena.ts';
import { merge, tint } from './bake.ts';
import { board } from './lights.ts';
import { blob, cone, cyl, flowerGate, glow, M, orb, plant, toy, turn, type Prop } from './props.ts';
import { Air, Sky } from './sky.ts';
import { bend, lay } from './twist.ts';
import { THEMES, type Theme } from './themes.ts';

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let seed = 7;
const rnd = (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
/** Mặt biển, và đáy vực trên đất liền. */
const SEA = -1.6;

interface Ground {
  y: number;
  /** Khoảng cách tới đường. */
  d: number;
  dig: number;
}
/** Hình đất quanh một đường đua. */
class Land {
  readonly T: Track;
  readonly look: Theme;
  private readonly coarse: { s: number; x: number; z: number; y: number }[];
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;

  constructor(T: Track, look: Theme) {
    this.T = T;
    this.look = look;
    this.coarse = Array.from({ length: Math.floor(T.length / 3) }, (_, i) => {
      const s = i * 3;
      const p = T.pointAt(s);
      const g = T.gaps.find((q) => s > q.from - 14 && s < q.to);
      return { s, x: p.x, z: p.z, y: g ? T.roadY(g.to + 1) : p.y };
    });
    // Chỗ đường nghiêng thì đường thật không nằm trên hình trải phẳng.
    for (const p of [...this.coarse]) {
      if (!T.twist(p.s)) continue;
      const [x, , z] = lay(T, p.s, 0, 0);
      this.coarse.push({ ...p, x, z });
    }
    // Nhánh rẽ cũng cần đất phẳng đỡ bên dưới.
    for (const q of T.cuts) if (q.side) for (let m = 0; m <= q.len; m += 3) {
      const p = q.at(m / q.len);
      this.coarse.push({ s: q.from + (m / q.len) * (q.to - q.from), x: p.x, z: p.z, y: p.y });
    }
    const xs = this.coarse.map((p) => p.x);
    const zs = this.coarse.map((p) => p.z);
    [this.x0, this.x1, this.z0, this.z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  }
  /** Mặt nước dưới vực. */
  water(to: number): number {
    return this.look.land === 'sea' ? SEA : this.T.roadY(to + 1) - 8;
  }
  at(x: number, z: number): Ground {
    const T = this.T;
    let d2 = Infinity;
    let y = 0;
    let s = 0;
    for (const p of this.coarse) {
      const q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < d2) {
        d2 = q;
        y = p.y;
        s = p.s;
      }
    }
    const d = Math.sqrt(d2);
    const bump = Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027) * 0.5 + Math.sin(x * 0.011 - z * 0.017) * 0.5 + 0.55;
    let h: number;
    if (this.look.land === 'sea') h = y - 0.4 + (SEA - 3 - y) * smooth(11, 24 + bump * 9, d) + smooth(60, 85, d) * smooth(0.95, 1.3, bump) * 9;
    else h = y - 0.4 + smooth(15, 75, d) * bump * this.look.relief - smooth(10, 26, d) * y * 0.25;
    let dig = 0;
    // Dưới cầu là nước hoặc khe sâu.
    for (const q of T.def.bridges ?? []) {
      const sea = this.look.land === 'sea';
      const inside = Math.min(s - q.at[0] * T.length, q.at[1] * T.length - s);
      const k = smooth(sea ? -3 : -2.5, sea ? 6 : 5, inside) * (sea ? 1 : smooth(46, 20, d));
      h += ((sea ? SEA - 3 : y - (q.look === 'rope' ? 15 : 6.5)) - h) * k;
      if (!sea) dig = Math.max(dig, k);
    }
    for (const g of T.gaps) {
      const m = T.pointAt(g.mid);
      const half = (g.to - g.from) / 2;
      const u = Math.abs((x - m.x) * Math.sin(m.yaw) + (z - m.z) * Math.cos(m.yaw));
      const w = Math.abs((x - m.x) * Math.cos(m.yaw) - (z - m.z) * Math.sin(m.yaw));
      if (u > half + 5 || w > 95) continue;
      let other = Infinity;
      for (const p of this.coarse) if (Math.abs(T.along(p.s, g.mid)) > half + 12.5) other = Math.min(other, Math.hypot(p.x - x, p.z - z));
      const k = smooth(half + 4.5, half - 3, u) * smooth(15, 28, other) * smooth(95, 60, w);
      h += (this.water(g.to) - 3 - h) * k;
      dig = Math.max(dig, k);
    }
    return { y: h, d, dig };
  }
}

function terrain(land: Land): THREE.Mesh {
  const { look } = land;
  const x0 = land.x0 - 150;
  const z0 = land.z0 - 150;
  const cell = 4;
  const nx = Math.ceil((land.x1 + 150 - x0) / cell);
  const nz = Math.ceil((land.z1 + 150 - z0) / cell);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array(pos.length);
  const c = new THREE.Color();
  const grass = new THREE.Color(look.grass);
  const deep = new THREE.Color(look.deep);
  const sand = new THREE.Color(look.edge);
  const rock = new THREE.Color(look.rock);
  let i = 0;
  for (let b = 0; b <= nz; b++) {
    for (let a = 0; a <= nx; a++, i += 3) {
      const x = x0 + a * cell;
      const z = z0 + b * cell;
      const g = land.at(x, z);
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

function road(T: Track, look: Theme): THREE.Mesh {
  const L = T.length;
  const sky = look.land === 'sky';
  const pos: number[] = [];
  const col: number[] = [];
  /** Chỗ đường xoắn, pháp tuyến lấy theo khung đường để mặt nhựa sáng đều, không bị sọc. */
  const up: (number[] | null)[] = [];
  const c = new THREE.Color();
  const at = (s: number, d: number, y: number): [number, number, number] => {
    // Quãng hẹp thì cả mặt cắt ngang thu lại.
    return lay(T, s, (d * T.half(s)) / HALF_WIDTH, y);
  };
  const quad = (s0: number, s1: number, d0: number, y0: number, d1: number, y1: number, color: number): void => {
    const a = at(s0, d0, y0);
    const b = at(s1, d0, y0);
    const e = at(s1, d1, y1);
    const f = at(s0, d1, y1);
    pos.push(...a, ...f, ...b, ...b, ...f, ...e);
    c.set(color);
    for (let i = 0; i < 6; i++) col.push(c.r, c.g, c.b);
    const [u0, u1] = y0 > -0.5 && y1 > -0.5 ? [T.twist(s0), T.twist(s1)] : [null, null];
    for (const u of [u0, u0, u1, u1, u0, u1]) up.push(u && u.slice(4, 7));
  };
  const W = HALF_WIDTH;
  const n = Math.round(L / 1.5);
  for (let i = 0; i < n; i++) {
    let s0 = (i * L) / n;
    let s1 = ((i + 1) * L) / n;
    if (T.gaps.some((g) => s0 > g.from && s1 < g.to) || T.def.bridges?.some(({ at }) => s0 > at[0] * L && s1 < at[1] * L)) continue;
    for (const g of T.gaps) {
      if (s1 > g.from && s0 < g.from) s1 = g.from - 0.001;
      if (s0 < g.to && s1 > g.to) s0 = g.to + 0.001;
    }
    const open = T.isOpen(s0);
    // Bên trái d âm; thứ tự d0 > d1 để mặt hướng lên.
    quad(s0, s1, W - 0.9, 0, -W + 0.9, 0, look.road[i % 8 < 4 ? 0 : 1]);
    // Quãng không rào thì viền sọc vàng đen cho dễ thấy.
    const curb = open ? (i % 2 ? 0xffd23f : 0x1c1f2c) : look.curb[i % 4 < 2 ? 0 : 1];
    quad(s0, s1, W, 0.07, W - 0.9, 0.02, curb);
    quad(s0, s1, -W + 0.9, 0.02, -W, 0.07, curb);
    const out = open ? 0.15 : 1.3;
    const low = sky ? -1.1 : -2.6;
    quad(s0, s1, W + out, -0.02, W, 0.07, look.edge);
    quad(s0, s1, -W, 0.07, -W - out, -0.02, look.edge);
    quad(s0, s1, W + out + 0.2, low, W + out, -0.02, look.rock);
    quad(s0, s1, -W - out, -0.02, -W - out - 0.2, low, look.rock);
    if (sky) quad(s0, s1, W + out + 0.2, low, -W - out - 0.2, low, look.rock);
    if (i % 6 < 3) quad(s0, s1, 0.13, 0.015, -0.13, 0.015, 0xf4f1e6);
  }
  // Vạch xuất phát ca rô.
  for (let a = 0; a < 2; a++) for (let b = 0; b < 14; b++) quad(a, a + 1, W - 0.9 - b * 1.015, 0.02, W - 0.9 - (b + 1) * 1.015, 0.02, (a + b) % 2 ? 0x1c1f2c : 0xffffff);
  // Vạch nhảy chuẩn: xanh lục, ngay trước mép vực.
  if (T.def.leap) for (const g of T.gaps) for (let k = 0; k < 6; k++) quad(g.from - TUNE.leapZone + (k * TUNE.leapZone) / 6, g.from - TUNE.leapZone + ((k + 0.7) * TUNE.leapZone) / 6, W - 1, 0.025, -W + 1, 0.025, 0x2fe08a);
  // Mũi tên trên dốc trước vực.
  for (const from of T.gaps.flatMap((g) => [0, 1, 2, 3].map((k) => g.from - 24 + k * 6))) {
    const s = from;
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
  const nor = geo.getAttribute('normal');
  up.forEach((u, i) => {
    if (!u) return;
    // Giữ đúng phía mà chiều đỉnh của tam giác đã định, vì vật liệu hai mặt tự lật.
    const k = u[0]! * nor.getX(i) + u[1]! * nor.getY(i) + u[2]! * nor.getZ(i) < 0 ? -1 : 1;
    nor.setXYZ(i, u[0]! * k, u[1]! * k, u[2]! * k);
  });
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

const plain = new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.4 });

function rails(T: Track, look: Theme): THREE.InstancedMesh {
  const list: { m: THREE.Matrix4; color: number }[] = [];
  const n = Math.round(T.length / 2.3);
  for (let i = 0; i < n; i++) {
    const s = (i * T.length) / n;
    if (T.isOpen(s) || T.gaps.some((g) => s > g.from - 1 && s < g.to + 1) || T.bridgeAt(s)?.look === 'rope') continue;
    for (const d of [-T.half(s) - 0.45, T.half(s) + 0.45]) {
      if (T.mouth(s, d)) continue;
      const p = T.pointAt(s, d);
      const k = 1 + p.k * -d;
      list.push({ m: bend(T, s, M(p.x, p.y + 0.36, p.z, 1, 1, k, p.yaw)), color: look.rail[Math.floor(i / 2) % 4]! });
    }
  }
  for (const q of T.cuts) {
    if (!q.side) continue;
    for (let m = 0; m < q.len; m += 2.3) {
      for (const d of [-Cut.WIDE - 0.45, Cut.WIDE + 0.45]) {
        const p = q.at(m / q.len, d);
        const main = T.locate(p.x, p.z, m < q.len / 2 ? q.from + m : q.to - q.len + m);
        if (Math.abs(main.d) > T.half(main.s) + 0.7) list.push({ m: M(p.x, p.y + 0.34, p.z, 0.85, 0.9, 1, p.yaw), color: look.rail[Math.floor(m / 4.6) % 4]! });
      }
    }
  }
  return scatter(new RoundedBoxGeometry(0.62, 0.82, 2.22, 2, 0.2), plain, list);
}

function boards(T: Track): THREE.InstancedMesh {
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
  for (const seg of T.segs) {
    if (seg.r && seg.r < 40) {
      const side = Math.sign(seg.turn);
      for (let t = 4; t < seg.len; t += 6.5) {
        if (T.isOpen(s0 + t)) continue;
        const p = T.pointAt(s0 + t, -side * (HALF_WIDTH + 1.5));
        // Không dựng biển giữa lòng đường tắt.
        if (T.cuts.some((q) => {
          const u = q.locate(p.x, p.z);
          return q.side && u.t > 0 && u.t < 1 && Math.abs(u.d) < Cut.WIDE + 1.5;
        })) continue;
        // Quay mặt vào xe đang tới; lật ngang cho cua trái.
        const m = M(p.x, p.y + 1.5, p.z, 1, 1, 1, p.yaw + Math.PI + side * 0.75);
        if (side < 0) m.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
        list.push({ m: bend(T, s0 + t, m) });
      }
    }
    s0 += seg.len;
  }
  return scatter(new RoundedBoxGeometry(1.9, 1.9, 0.18, 3, 0.08), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), list);
}

/** Vẽ một loại vật ở nhiều chỗ: phần thường và phần phát sáng. */
function spread(p: Prop, list: { m: THREE.Matrix4; color?: number }[], shadow = true): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  if (!list.length) return out;
  if (p.solid) out.push(scatter(p.solid, toy, list, shadow));
  if (p.glow) out.push(scatter(p.glow, glow, list, false));
  return out;
}

function plants(land: Land): THREE.Object3D[] {
  const { T, look } = land;
  const all = look.plants.reduce((n, p) => n + p[1], 0);
  const lists = look.plants.map((): { m: THREE.Matrix4 }[] => []);
  for (let i = 0; i < look.dense; i++) {
    const x = land.x0 - 90 + rnd() * (land.x1 - land.x0 + 180);
    const z = land.z0 - 90 + rnd() * (land.z1 - land.z0 + 180);
    const g = T.field ? { y: 0, d: outside(T.id, x, z) ? 20 : 0, dig: 0 } : land.at(x, z);
    if (g.d < 14.5 || g.dig > 0.02 || g.d > 105 || (look.land === 'sea' && g.y < SEA + 0.6)) continue;
    if (T.anchors.some((a) => Math.hypot(a.x - x, a.z - z) < 7)) continue;
    // Chừa chỗ cho quái thú đứng cạnh đường.
    if (T.hazards.some((h) => h.look === 'fist' && Math.hypot(T.pointAt(h.s, HALF_WIDTH + 8).x - x, T.pointAt(h.s, HALF_WIDTH + 8).z - z) < 12)) continue;
    // Cây cùng loại mọc thành cụm.
    const grove = (Math.sin(x * 0.045) + Math.cos(z * 0.05)) * 0.12;
    let left = Math.min(0.999, Math.max(0, rnd() + grove)) * all;
    const kind = Math.max(0, look.plants.findIndex((p) => (left -= p[1]) < 0));
    const k = 0.75 + rnd() * 0.75;
    lists[kind]!.push({ m: M(x, g.y - 0.15, z, k, k * (0.9 + rnd() * 0.25), k, rnd() * 6.28) });
  }
  return look.plants.flatMap(([id], i) => spread(plant(id), lists[i]!));
}

/** Nhánh rẽ: đường đất có hai vệt bánh xe, chỉ vẽ phần nằm ngoài đường chính. */
function dirtRoad(T: Track, q: Cut, look: Theme): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const base = new THREE.Color(look.edge).lerp(new THREE.Color(0x9a6a3c), 0.55);
  const n = Math.round(q.len / 1.2);
  const W = Cut.WIDE + 0.9;
  const cols: [number, number, number][] = [[-W, -2, 1], [-2, -0.9, 0.78], [-0.9, 0.9, 1.06], [0.9, 2, 0.78], [2, W, 1]];
  for (let i = 0; i < n; i++) {
    for (const [a, b, k] of cols) {
      const p = [q.at(i / n, a), q.at((i + 1) / n, a), q.at((i + 1) / n, b), q.at(i / n, b)];
      const m = (i / n) * q.len;
      const off = p.map((e) => {
        const at = T.locate(e.x, e.z, m < q.len / 2 ? q.from + m : q.to - q.len + m);
        return Math.abs(at.d) - T.half(at.s);
      });
      if (Math.max(...off) < -2.6) continue;
      for (const j of [0, 1, 2, 0, 2, 3]) pos.push(p[j]!.x, p[j]!.y + (off[j]! < 0 ? 0.03 : 0.09), p[j]!.z);
      c.copy(base).multiplyScalar(k * (i % 4 < 2 ? 1 : 0.96));
      for (let j = 0; j < 6; j++) col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

/** Mặt đường tắt: dải mây phẳng có vạch chỉ lối. */
function cloudRoad(q: Cut): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const n = Math.round(q.len / 1.5);
  for (let i = 0; i < n; i++) {
    for (const [a, b, y, color] of [[-Cut.WIDE, Cut.WIDE, -0.03, i % 6 < 3 ? 0xffffff : 0xeef4ff], [-Cut.WIDE, -Cut.WIDE + 0.5, 0, 0xffa6d2], [Cut.WIDE - 0.5, Cut.WIDE, 0, 0xffa6d2], ...(i % 4 < 2 ? [[-0.2, 0.2, 0, 0x7fc8ff]] : [])] as [number, number, number, number][]) {
      const [e, f, g, h] = [q.at(i / n, a), q.at((i + 1) / n, a), q.at((i + 1) / n, b), q.at(i / n, b)];
      for (const p of [e, f, g, e, g, h]) pos.push(p.x, p.y + y, p.z);
      c.set(color);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

/** Đá nổi đỡ đường, cổng trọng lực và lõi của Quần đảo trọng lực. */
function reef(T: Track): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const stones: { m: THREE.Matrix4; color: number }[] = [];
  const shades = [0x8d86c4, 0x7a73b4, 0x9f98d6];
  const roots: { m: THREE.Matrix4 }[] = [];
  const groves: { m: THREE.Matrix4 }[] = [];
  const spikes: { m: THREE.Matrix4 }[] = [];
  const put = (list: { m: THREE.Matrix4; color?: number }[], s: number, d: number, y: number, k: [number, number, number], ry = 0, rx = 0, color?: number): void => {
    const p = T.pointAt(s, d);
    list.push({ m: bend(T, s, M(p.x, p.y + y, p.z, ...k, p.yaw + ry, rx)), ...(color === undefined ? {} : { color }) });
  };
  const tilted = (s: number): boolean => T.shifts.some((q) => s > q.s - 8 && s < q.end + 8);
  for (let s = 3; s < T.length; s += 5.5) {
    if (T.gapNear(s - 3) || T.gapNear(s + 3)) continue;
    for (const q of [-1, 1]) {
      const r = 3.6 + rnd() * 1.6;
      put(stones, s + rnd() * 3, q * (3.6 + rnd() * 2.4), -1 - r * 0.86, [r, r * 0.85, r], rnd() * 6, 0, shades[Math.floor(rnd() * 3)]!);
      if (rnd() < 0.3) put(spikes, s, q * (HALF_WIDTH + 1.6), -1.4, [1, 1 + rnd(), 1], 0, -q * 0.2);
    }
  }
  for (const q of T.cuts) for (let m = 0; m < q.len; m += 4) {
    const p = q.at(m / q.len, (rnd() - 0.5) * 3);
    const r = 2.8 + rnd();
    stones.push({ m: M(p.x, p.y - 0.4 - r * 0.86, p.z, r, r * 0.85, r, rnd() * 6), color: shades[Math.floor(rnd() * 3)]! });
  }
  // Dưới đường nằm ngang là chóp đá; phía sau đường lộn ngược là lưng đảo có cỏ cây, mọc lên trời thật.
  for (let s = 14; s < T.length; s += 27) {
    if (T.gapNear(s - 12) || T.gapNear(s + 12) || tilted(s)) continue;
    const t = T.twist(s);
    if (!t) put(roots, s, 0, -4, [1, 0.8 + rnd() * 0.7, 1], rnd() * 6);
    else if (t[5]! < -0.9) put(groves, s, 0, -7, [1.15, 1.1, 1.25], 0, Math.PI);
    else put(roots, s, 0, -4, [0.9, 0.7 + rnd() * 0.4, 0.9], rnd() * 6);
  }
  out.push(scatter(tint(new THREE.IcosahedronGeometry(1, 1), 0xffffff), toy, stones));
  out.push(...spread({ solid: tint(cone(9.5, 13, 9), 0x6f68a8, M(0, -6.5, 0, 1, 1, 1, 0, Math.PI)) }, roots, false));
  const trees = turn(5, (w, i) => merge([tint(cyl(0.3, 0.45, 3, 7), 0x9a6238, M(Math.sin(w) * 5.5, 2.6, Math.cos(w) * 7)), tint(blob, i % 2 ? 0x4fb04a : 0x35a86a, M(Math.sin(w) * 5.5, 5, Math.cos(w) * 7, 2.1 + (i % 3) * 0.4))]));
  out.push(...spread({ solid: merge([tint(orb, 0x7ed04b, M(0, 0, 0, 11, 2.2, 13)), tint(orb, 0x7f78b8, M(0, -1.4, 0, 10.4, 3, 12.4)), ...trees]) }, groves, false));
  out.push(...spread({ glow: merge([tint(cone(0.5, 2.6, 6), 0x5ff2ff, M(0, 1, 0)), tint(cone(0.3, 1.5, 6), 0xb79bff, M(0.55, 0.6, 0.3, 1, 1, 1, 0, 0, -0.3))]) }, spikes, false));
  // Mỗi chỗ lật có ba vòng: vào, giữa, ra.
  for (const q of T.shifts) {
    const color = q.lean === 90 ? 0xb06bff : q.lean === 180 ? 0xff5fc8 : 0x3fe6ff;
    const rings: { m: THREE.Matrix4 }[] = [];
    for (const s of [q.s, (q.s + q.end) / 2, q.end]) put(rings, s, 0, 2.6, [1, 1, 1]);
    out.push(...spread({ solid: tint(new THREE.TorusGeometry(12.4, 0.75, 10, 48), 0xdfe6ff), glow: merge([tint(new THREE.TorusGeometry(11.5, 0.3, 8, 48), color), ...turn(8, (w) => tint(orb, 0xffffff, M(Math.sin(w) * 12.4, Math.cos(w) * 12.4, 0, 0.95, 0.95, 1)))]) }, rings, false));
  }
  // Lõi nằm giữa cua lớn cuối vòng.
  let s0 = 0;
  for (const g of T.segs) {
    if (g.r > 40) {
      const p = T.pointAt(s0 + g.len / 2, Math.sign(g.turn) * g.r);
      const core = new THREE.Group();
      core.position.set(p.x, p.y + 9, p.z);
      core.add(new THREE.Mesh(merge([tint(new THREE.IcosahedronGeometry(10, 2), 0x4de3f5), ...turn(14, (w, i) => tint(orb, 0xffffff, M(Math.sin(w) * 9.6 * Math.cos(i), Math.sin(i) * 9.6, Math.cos(w) * 9.6 * Math.cos(i), 1.5)))]), glow));
      for (const [r, x, z, c] of [[15, 1.2, 0.3, 0xffd23f], [18, 1.9, -0.5, 0xdfe6ff], [21.5, 1.45, 0.9, 0x8b5cf0]] as const) {
        const hoop = new THREE.Mesh(merge([tint(new THREE.TorusGeometry(r, 0.7, 10, 64), c), ...turn(5, (w) => tint(blob, 0x8d86c4, M(Math.cos(w) * r, Math.sin(w) * r, 0, 1.8)))]), toy);
        hoop.rotation.set(x, 0, z);
        core.add(hoop);
      }
      core.name = 'core';
      out.push(core);
    }
    s0 += g.len;
  }
  return out;
}

/** Cảnh lớn chỉ có ở riêng một bản đồ. */
function landmarks(land: Land): THREE.Object3D[] {
  const { T, look } = land;
  const out: THREE.Object3D[] = [];
  const cx = (land.x0 + land.x1) / 2;
  const cz = (land.z0 + land.z1) / 2;
  const far = Math.hypot(land.x1 - land.x0, land.z1 - land.z0) / 2;
  if (look.peaks) {
    const [a, b] = look.peaks;
    const peak = merge([tint(cone(1, 1, 7), a, M(0, 0.5, 0)), tint(cone(0.36, 0.36, 7), b, M(0, 0.825, 0)), tint(cone(0.7, 0.6, 6), a, M(0.62, 0.3, 0.3, 1, 1, 1, 1))]);
    out.push(scatter(peak, toy, Array.from({ length: 22 }, (_, i) => {
      const w = (i / 22) * 6.283 + rnd() * 0.15;
      const r = far + 105 + rnd() * 70;
      const k = 50 + rnd() * 45;
      return { m: M(cx + Math.cos(w) * r, -6, cz + Math.sin(w) * r, k, 55 + rnd() * 70, k, rnd() * 6) };
    }), false));
  }
  if (look.land === 'sea') {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.water, roughness: 0.16, metalness: 0.15 }));
    sea.position.set(cx, SEA, cz);
    out.push(sea);
    const boat = merge([tint(orb, 0xd9622b, M(0, 0.2, 0, 1.3, 0.8, 3.2)), tint(cyl(0.09, 0.11, 6, 8), 0x7a4a2c, M(0, 3.4, 0)), tint(new THREE.ConeGeometry(2.1, 5, 3), 0xffffff, M(0, 3.7, 0.9, 0.12, 1, 1))]);
    const spots: { m: THREE.Matrix4 }[] = [];
    for (let i = 0; i < 160 && spots.length < 16; i++) {
      const x = cx + (rnd() - 0.5) * far * 3.4;
      const z = cz + (rnd() - 0.5) * far * 3.4;
      if (land.at(x, z).d > 45 && land.at(x, z).y < SEA - 1) spots.push({ m: M(x, SEA, z, 1.4 + rnd(), undefined, undefined, rnd() * 6) });
    }
    out.push(scatter(boat, toy, spots, false));
  }
  if (look.land === 'sky') {
    // Mây đỡ dưới gầm đường và biển mây bên dưới.
    const puffs: { m: THREE.Matrix4 }[] = [];
    for (let s = 0; T.id !== 'dao' && s < T.length; s += 5) {
      if (T.gapNear(s)) continue;
      for (const q of [-1, 1]) {
        const p = T.pointAt(s + rnd() * 4, q * (4 + rnd() * 5));
        const r = 2.4 + rnd() * 1.8;
        puffs.push({ m: M(p.x, p.y - 2.2 - r * 0.62, p.z, r, r * 0.72, r) });
      }
    }
    for (const q of T.cuts) {
      if (q.side) continue;
      for (let m = 0; m < q.len; m += 2.1) {
        for (const side of [-1, 1]) {
          const r = 1.7 + rnd() * 0.9;
          const p = q.at(m / q.len, side * (Cut.WIDE + 0.5 + rnd() * 0.5));
          puffs.push({ m: M(p.x, p.y - r * 0.6, p.z, r, r * 0.72, r) });
        }
        const p = q.at(m / q.len, (rnd() - 0.5) * 3);
        puffs.push({ m: M(p.x, p.y - 1.5, p.z, 2.4, 1.3, 2.4) });
      }
      out.push(cloudRoad(q));
    }
    for (let i = 0; i < 420; i++) {
      const w = rnd() * 6.283;
      const r = Math.sqrt(rnd()) * (far + 260);
      const k = 14 + rnd() * 20;
      puffs.push({ m: M(cx + Math.cos(w) * r, -30 - rnd() * 9, cz + Math.sin(w) * r, k, k * 0.42, k) });
    }
    out.push(scatter(tint(blob, 0xffffff), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0xffffff, emissiveIntensity: T.id === 'dao' ? 0.42 : 0.16 }), puffs, false));
    const isle = merge([tint(orb, 0x7ed04b, M(0, 0, 0, 5, 1.1, 5)), tint(cone(4.6, 7, 9), 0xb98a63, M(0, -3.7, 0, 1, 1, 1, 0, Math.PI)), ...turn(3, (a) => tint(blob, 0x4fb04a, M(Math.sin(a) * 2.2, 3, Math.cos(a) * 2.2, 1.4))), ...turn(3, (a) => tint(cyl(0.2, 0.3, 2, 6), 0x9a6238, M(Math.sin(a) * 2.2, 1.6, Math.cos(a) * 2.2)))]);
    const isles: { m: THREE.Matrix4 }[] = [];
    for (let i = 0; i < 200 && isles.length < 22; i++) {
      const x = cx + (rnd() - 0.5) * far * 2.6;
      const z = cz + (rnd() - 0.5) * far * 2.6;
      if (land.at(x, z).d > 28) isles.push({ m: M(x, 4 + rnd() * 16, z, 1 + rnd() * 1.6, undefined, undefined, rnd() * 6) });
    }
    out.push(scatter(isle, toy, isles, false));
  }
  if (T.id === 'dao') out.push(...reef(T));
  // Miệng nhánh rẽ có bảng mũi tên gỗ.
  const arrow = new THREE.Shape([[-1.1, -0.42], [0.45, -0.42], [0.45, -0.8], [1.35, 0], [0.45, 0.8], [0.45, 0.42], [-1.1, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)));
  const wood = new THREE.ExtrudeGeometry(arrow, { depth: 0.16, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  for (const q of T.cuts) if (q.side) {
    const p = T.pointAt(q.from - 7, q.side * (HALF_WIDTH + 1.7));
    // Bảng quay mặt về xe đang tới nên trái phải bị đảo.
    out.push(dirtRoad(T, q, look), ...spread({ solid: merge([tint(cyl(0.12, 0.15, 3.4, 8), 0x7a5a3c, M(0, 1.6, 0)), tint(wood, 0xffd23f, M(0, 3, 0, 1.25, 1.25, 1, q.side > 0 ? 0 : Math.PI))]) }, [{ m: M(p.x, p.y, p.z, 1, 1, 1, p.yaw + Math.PI) }]));
  }
  if (look.land === 'hill') {
    for (const q of T.def.bridges ?? []) {
      if (q.look === 'rope') continue;
      const m = T.pointAt(((q.at[0] + q.at[1]) / 2) * T.length);
      const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.water, roughness: 0.12, metalness: 0.1 }));
      pond.position.set(m.x, m.y - 3.6, m.z);
      pond.scale.set(40, 1, ((q.at[1] - q.at[0]) * T.length) / 2 + 3);
      pond.rotation.y = m.yaw;
      out.push(pond);
    }
  }
  if (T.def.gates) out.push(...spread(flowerGate(), T.def.gates.map((u) => {
    const p = T.pointAt(u * T.length);
    return { m: M(p.x, p.y, p.z, 1, 1, 1, p.yaw) };
  })));
  /** Chỗ đất trống cách đường chừng near..far mét. */
  const clear = (n: number, near: number, wide: number, size: (i: number) => number): { m: THREE.Matrix4 }[] => {
    const at: { x: number; z: number; m: THREE.Matrix4 }[] = [];
    for (let i = 0; i < 900 && at.length < n; i++) {
      const x = land.x0 - 40 + rnd() * (land.x1 - land.x0 + 80);
      const z = land.z0 - 40 + rnd() * (land.z1 - land.z0 + 80);
      const g = land.at(x, z);
      if (g.d < near || g.d > wide || g.dig || at.some((o) => Math.hypot(o.x - x, o.z - z) < 70)) continue;
      const k = size(at.length);
      at.push({ x, z, m: M(x, g.y - 0.4, z, k, k, k, rnd() * 6) });
    }
    return at;
  };
  if (T.id === 'tet') out.push(...spread(plant('cake'), clear(5, 19, 32, (i) => 4.4 + (i % 2) * 1.2)), ...spread(plant('mai'), clear(4, 18, 30, () => 2.6)), ...spread(plant('dao'), clear(4, 18, 30, () => 2.6)));
  if (T.id === 'ma') {
    // Bí ngô phát sáng dọc hai lề đường ma ám.
    const row: { m: THREE.Matrix4 }[] = [];
    for (const z of T.zones) if (z.kind === 'haunt') for (let s = z.s - z.len; s <= z.s + z.len; s += 6.5) for (const q of [-1, 1]) {
      const p = T.pointAt(s, q * (HALF_WIDTH + 2.1));
      row.push({ m: M(p.x, p.y, p.z, 0.95, undefined, undefined, p.yaw + Math.PI + q * 0.5) });
    }
    out.push(...spread(plant('jack'), row));
  }
  if (T.id === 'cat') {
    const pyramid = merge(Array.from({ length: 9 }, (_, i) => tint(new THREE.BoxGeometry(1.8 - i * 0.2, 0.16, 1.8 - i * 0.2), i % 2 ? 0xe0ac5c : 0xd09a4c, M(0, 0.08 + i * 0.16, 0))));
    out.push(...spread({ solid: pyramid }, clear(3, 42, 95, (i) => 20 + i * 5)));
  }
  if (T.id === 'pho') {
    // Vòng sáng ôm quanh đường.
    const hoop: { m: THREE.Matrix4 }[] = [];
    for (let s = 60; s < T.length - 40; s += 74) {
      if (T.hazards.some((h) => Math.abs(T.along(h.s, s)) < 14)) continue;
      const p = T.pointAt(s);
      hoop.push({ m: M(p.x, p.y, p.z, 1, 1, 1, p.yaw) });
    }
    out.push(...spread({ glow: merge([tint(new THREE.TorusGeometry(10.6, 0.22, 8, 40, Math.PI), 0x57e6ff), tint(new THREE.TorusGeometry(11.3, 0.12, 8, 40, Math.PI), 0xff5fc8)]) }, hoop, false));
  }
  if (T.id === 'tet' || T.id === 'ma') {
    // Dây đèn vắt ngang đường.
    const cord: { m: THREE.Matrix4 }[] = [];
    const bulbs: { m: THREE.Matrix4 }[] = [];
    const post: { m: THREE.Matrix4 }[] = [];
    const step = T.id === 'tet' ? 46 : 92;
    for (let s = 34; s < T.length - 60; s += step) {
      if (T.gapNear(s - 6) || T.gapNear(s + 6)) continue;
      for (const q of [-1, 1]) {
        const p = T.pointAt(s, q * (HALF_WIDTH + 1.5));
        post.push({ m: M(p.x, p.y + 3.6, p.z) });
      }
      for (let i = 0; i <= 12; i++) {
        const d = (i / 12 - 0.5) * 2 * (HALF_WIDTH + 1.5);
        const p = T.pointAt(s, d);
        const y = p.y + 5.5 + (d / (HALF_WIDTH + 1.5)) ** 2 * 1.6;
        cord.push({ m: M(p.x, y, p.z, 1, 1, 1, p.yaw) });
        if (i % 2 && i < 12) bulbs.push({ m: M(p.x, y - 0.6, p.z, 1, 1, 1, p.yaw) });
      }
    }
    const lamp: Prop = T.id === 'tet'
      ? { solid: merge([tint(cyl(0.22, 0.22, 0.12, 10), 0xffd23f, M(0, 0.42, 0)), tint(cyl(0.05, 0.12, 0.5, 6), 0xffd23f, M(0, -0.68, 0))]), glow: tint(orb, 0xff4a35, M(0, 0, 0, 0.5, 0.42, 0.5)) }
      : { glow: merge([tint(orb, 0xff8a1f, M(0, 0, 0, 0.42, 0.36, 0.42))]) };
    out.push(scatter(tint(cyl(0.14, 0.18, 7.4, 8), T.id === 'tet' ? 0xc8242b : 0x3a2f4d), toy, post), scatter(tint(orb, 0x5a3a2a, M(0, 0, 0, 0.85, 0.05, 0.05)), toy, cord, false), ...spread(lamp, bulbs, false));
  }
  if (T.id === 'ma') {
    const moon = new THREE.Mesh(new THREE.SphereGeometry(34, 32, 20), new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false }));
    moon.position.set(cx - 150, 150, cz + far + 230);
    const wall = 0x2a1d3d;
    const castle = merge([tint(new THREE.BoxGeometry(34, 26, 18), wall, M(0, 13, 0)), ...[[-19, 40, 7], [19, 46, 7], [0, 58, 8]].flatMap(([x, h, r]) => [tint(cyl(r!, r! * 1.1, h!, 12), wall, M(x!, h! / 2, 0)), tint(cone(r! * 1.35, 18, 12), 0x51306b, M(x!, h! + 9, 0))])]);
    const windows = merge([[-19, 30], [19, 34], [0, 44], [0, 32], [-9, 18], [9, 18]].map(([x, y]) => tint(new THREE.BoxGeometry(2.4, 4, 20), 0xffc24a, M(x!, y!, 0))));
    const at = [{ m: M(cx + 60, 6, cz + far + 120, 1, 1, 1, Math.PI) }];
    out.push(moon, ...spread({ solid: castle, glow: windows }, at, false));
  }
  if (T.id === 'thu' || T.id === 'xuan') {
    // Cối xay gió.
    const mill = merge([tint(cyl(1.6, 2.6, 9, 10), 0xfff1d6, M(0, 4.5, 0)), tint(cone(2.1, 2.4, 10), 0xd9622b, M(0, 10.2, 0)), ...turn(4, (a) => tint(new THREE.BoxGeometry(1.2, 5.4, 0.15), 0xffffff, new THREE.Matrix4().makeRotationZ(a + 0.4).multiply(M(0, 3, 0)).premultiply(M(0, 8.8, 2.1))))]);
    const at: { m: THREE.Matrix4 }[] = [];
    for (let i = 0; i < 200 && at.length < 5; i++) {
      const x = land.x0 + rnd() * (land.x1 - land.x0);
      const z = land.z0 + rnd() * (land.z1 - land.z0);
      const g = land.at(x, z);
      if (g.d > 24 && g.d < 60 && !g.dig) at.push({ m: M(x, g.y - 0.5, z, 1.3, undefined, undefined, rnd() * 6) });
    }
    out.push(scatter(mill, toy, at));
  }
  return out;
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

function gantry(T: Track): THREE.Group {
  const g = new THREE.Group();
  const p = T.pointAt(1);
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = p.yaw;
  const W = HALF_WIDTH + 1.6;
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-W, W]) for (let i = 0; i < 6; i++) parts.push(tint(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16), i % 2 ? 0xffffff : 0xf2553f, M(x, 0.55 + i * 1.1, 0)));
  const m = new THREE.Mesh(merge(parts), toy);
  m.castShadow = true;
  g.add(m);
  const face = new THREE.MeshStandardMaterial({ map: board('TERRA-FLUX'), roughness: 0.6 });
  const side = new THREE.MeshStandardMaterial({ color: 0x17324a });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 1, 2.3, 0.4), [side, side, side, side, face, face]);
  sign.position.y = 6.4;
  sign.castShadow = true;
  g.add(sign);
  return g;
}

/** Cảnh của một bản đồ; đổi bản đồ thì bỏ đi dựng cái khác. */
export class Scenery {
  readonly T: Track;
  readonly root = new THREE.Group();
  /** Vòng móc của từng điểm neo. */
  readonly rings: THREE.Object3D[];
  readonly dark: boolean;
  private readonly scene: THREE.Scene;
  private readonly clouds = new THREE.Group();
  private readonly balloons: THREE.Group[];
  private readonly sky: Sky;
  private readonly air: Air;
  private readonly core: THREE.Object3D | undefined;

  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, id: MapId) {
    const T = trackOf(id);
    const look = THEMES[id];
    const land = new Land(T, look);
    seed = 7;
    this.T = T;
    this.scene = scene;
    this.dark = new THREE.Color(look.moods[0]!.top).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3;
    this.root.add(...(T.field ? [...arena(look, T.id as YardId), ...plants(land)] : [road(T, look), rails(T, look), boards(T), ...plants(land), ...landmarks(land), gantry(T)]));
    this.core = this.root.getObjectByName('core');
    if (look.land !== 'sky' && !T.field) this.root.add(terrain(land));
    if (look.land === 'hill') for (const g of T.gaps) this.root.add(...canyon(land, g));

    const puff = merge([[0, 0, 0, 5], [4.6, -0.6, 0.5, 3.7], [-4.8, -0.5, -0.4, 3.9], [2, 1.9, -1, 3.4], [-2.2, 1.6, 0.8, 3], [8, -1.4, 0, 2.3], [-8.2, -1.3, 0, 2.5]].map(([x, y, z, r]) => tint(blob, look.cloud, M(x!, y!, z!, r!, r! * 0.72, r!))));
    const bright = this.dark ? 0.12 : 0.35;
    const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: look.cloud, emissiveIntensity: bright, fog: false });
    const cl = Array.from({ length: 30 }, (_, i) => {
      const a = (i / 30) * 6.283 + rnd() * 0.2;
      const r = 230 + rnd() * 190;
      return { m: M(Math.cos(a) * r, 62 + rnd() * 60, Math.sin(a) * r, 1.4 + rnd() * 1.7, 1.3 + rnd(), 1.4 + rnd() * 1.3, rnd() * 6) };
    });
    this.clouds.add(scatter(puff, cm, cl, false));
    this.clouds.position.set((land.x0 + land.x1) / 2, 0, (land.z0 + land.z1) / 2);
    this.root.add(this.clouds);

    this.balloons = T.anchors.map((a) => {
      const g = balloon(a.kind, a.kind === 'corner' && look.land !== 'sky' ? a.y - land.at(a.x, a.z).y - 0.7 : 0);
      g.position.set(a.x, a.y, a.z);
      this.root.add(g);
      return g;
    });
    this.rings = this.balloons.map((b) => b.getObjectByName('ring')!);
    scene.add(this.root);
    this.sky = new Sky(scene, this.root, sun, look);
    this.air = new Air(this.root, look);
  }

  /** tick < 0: đang ở menu, chưa có trận. */
  update(t: number, dt: number, camera: THREE.Camera, tick: number, wind: [number, number]): void {
    const i = tick < 0 ? 0 : weatherAt(this.T, tick).i;
    this.sky.update(dt, camera, i);
    this.air.update(dt, camera, i, wind);
    this.clouds.rotation.y = t * 0.004;
    // Lõi quay chậm, mỗi vòng quay một hướng; pha rung thì phập phồng.
    this.core?.children.forEach((c, k) => {
      if (k) c.rotation.z += dt * (k % 2 ? 0.35 : -0.25);
      else {
        c.rotation.y = t * 0.3;
        c.scale.setScalar(1 + Math.sin(t * (i ? 9 : 2)) * (i ? 0.07 : 0.03));
      }
    });
    this.balloons.forEach((b, k) => {
      b.rotation.z = Math.sin(t * 0.8 + k * 2) * 0.03;
      this.rings[k]!.rotation.y = t * 1.6;
    });
  }

  dispose(): void {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      for (const m of [o.material].flat() as THREE.Material[]) {
        if (m === toy || m === glow || m === plain) continue;
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      }
    });
  }
}

/** Nước và hai vách đá của một cái vực. */
function canyon(land: Land, g: { from: number; to: number; mid: number }): THREE.Object3D[] {
  const { T, look } = land;
  const m = T.pointAt(g.mid);
  const level = land.water(g.to);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(200, g.to - g.from + 19).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.water, roughness: 0.12, metalness: 0.1 }));
  water.position.set(m.x, level, m.z);
  water.rotation.y = m.yaw;
  return [water, ...[g.from - 2.2, g.to + 2.2].map((s) => {
    const p = T.pointAt(s);
    const h = T.roadY(s) - level + 3;
    const cliff = new THREE.Mesh(new RoundedBoxGeometry(HALF_WIDTH * 2 + 3, h, 4.4, 3, 0.4), new THREE.MeshStandardMaterial({ color: look.rock, roughness: 0.95 }));
    cliff.position.set(p.x, T.roadY(g.to + 1) - 0.16 - h / 2 + (s < g.from ? 0.6 : 0), p.z);
    cliff.rotation.y = p.yaw;
    cliff.receiveShadow = true;
    return cliff;
  })];
}
