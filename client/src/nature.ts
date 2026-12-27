import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spotAt, weatherAt, type Spot } from '../../shared/hazards.ts';
import type { Hazard, Look } from '../../shared/maps.ts';
import type { World } from '../../shared/sim.ts';
import { HALF_WIDTH, type Placed, type Track } from '../../shared/track.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import type { Fx } from './fx.ts';
import type { Pose } from './link.ts';
import { beast, bead, creature, cyl, gift, glow, M, toy, type Prop } from './props.ts';

const DUST: Record<Look, number> = { duck: 0xffffff, crab: 0xff6a50, rock: 0xb8a898, snow: 0xffffff, pumpkin: 0xff8a1f, leaf: 0xf0a52c, cloud: 0x8a84b8, ghost: 0xe8dcff, lion: 0xffd23f, cracker: 0xff5a36, wave: 0xd8f6ff, surge: 0xeafaff, draft: 0xc8f2ff, bolt: 0xfff3a0, fist: 0xc8b48a };
/** Lời báo khi vật ở ngay phía trước. */
export const WARN: Record<Look, string> = {
  duck: 'Đàn vịt qua đường',
  crab: 'Cua bò qua đường',
  rock: 'Đá lăn tới',
  snow: 'Cầu tuyết lăn tới',
  pumpkin: 'Bí ngô lăn tới',
  leaf: 'Lốc lá',
  cloud: 'Mây dông',
  ghost: 'Ma bay ngang',
  lion: 'Múa lân đi ngang',
  cracker: 'Pháo sắp nổ',
  wave: 'Sóng xô',
  surge: 'SÓNG LỚN xô',
  draft: 'Luồng khí',
  bolt: 'Sét sắp đánh',
  fist: 'Quái thú sắp đập',
};

function make(p: Prop, shadow = true): THREE.Group {
  const g = new THREE.Group();
  if (p.solid) {
    const m = new THREE.Mesh(p.solid, toy);
    m.castShadow = m.receiveShadow = shadow;
    g.add(m);
  }
  if (p.glow) g.add(new THREE.Mesh(p.glow, glow));
  return g;
}

/** Dải phẳng nằm sát mặt đường; trim bóp hai đầu cho tròn. */
function ribbon(T: Track, s: number, d: number, len: number, wide: number, y: number, round = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = Math.max(6, Math.round(len * 1.4));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const w = round ? wide * Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.12 * Math.sin(i * 1.9)) : wide;
    for (const q of [-1, 1]) {
      const p = T.pointAt(s + t * len, d + q * w);
      pos.push(p.x, p.y + y, p.z);
      uv.push((q + 1) / 2, (t * len) / 3);
    }
    if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const DECAL = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide } as const;

/** Mặt tròn nằm theo mặt đường, uv vuông để xoay được hoa văn. */
function disc(T: Track, s: number, d: number, r: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 32; j++) {
      const a = (j / 32) * 2 * Math.PI;
      const [b, c] = [(Math.sin(a) * i) / 4, (Math.cos(a) * i) / 4];
      const p = T.pointAt(s + c * r, d + b * r);
      pos.push(p.x, p.y + y, p.z);
      uv.push(0.5 + b / 2, 0.5 + c / 2);
      if (i < 4 && j < 32) idx.push(i * 33 + j, i * 33 + j + 1, i * 33 + j + 33, i * 33 + j + 1, i * 33 + j + 34, i * 33 + j + 33);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface Actor {
  h: Placed<Hazard>;
  g: THREE.Group;
  /** Vòng báo trước dưới đất. */
  mark: THREE.Mesh | null;
  arm: THREE.Mesh | null;
  hot: boolean;
  spinX: number;
  lastS: number;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Vẽ chướng ngại, vùng đặc biệt và quà riêng của bản đồ. */
export class Nature {
  private readonly T: Track;
  private readonly fx: Fx;
  private readonly sound: Sound;
  private readonly actors: Actor[];
  private readonly zones: { g: THREE.Object3D; when?: number[]; map: THREE.Texture | null; turn?: number }[] = [];
  /** Dòng nước vẽ trên phao phải nhấp nhô cùng ván. */
  private readonly afloat: { geo: THREE.BufferGeometry; s: number; len: number }[] = [];
  private readonly isles: THREE.Group[] = [];
  /** Đường phao: ván và thùng phao, nhấp nhô theo sóng. */
  private planks: { mesh: THREE.InstancedMesh; at: { s: number; d: number; y: number }[] }[] = [];
  private readonly gifts: THREE.InstancedMesh[] = [];
  private readonly giftIds: number[];
  private readonly pop: number[];
  /** Chớp sáng khi sét đánh gần, 0..1. */
  flash = 0;
  /** Độ rung do quái thú, sét. */
  shake = 0;

  constructor(T: Track, root: THREE.Group, fx: Fx, sound: Sound) {
    this.T = T;
    this.fx = fx;
    this.sound = sound;
    this.actors = T.hazards.map((h): Actor => {
      const g = make(creature(h.look));
      if (h.hit === 'push') g.children.forEach((c) => c.scale.set(1, 1, h.len! * 2));
      if (h.look === 'cracker') g.scale.z = h.len!;
      g.visible = false;
      root.add(g);
      let mark: THREE.Mesh | null = null;
      let arm: THREE.Mesh | null = null;
      if (h.kind === 'blast') {
        const push = h.hit === 'push';
        const color = push ? 0xffffff : h.look === 'draft' ? 0x1f9cf0 : h.look === 'bolt' ? 0xffe25a : 0xff4a35;
        // Sóng: nền cam, mũi tên chỉ hướng bị xô ngang. Dòng nước thì xanh và chỉ dọc đường.
        const map = push ? paint(64, 64, (c) => {
          c.fillStyle = '#ff4a1c';
          c.fillRect(0, 0, 64, 64);
          c.strokeStyle = '#ffffff';
          c.lineWidth = 9;
          c.beginPath();
          c.moveTo(6, 32);
          c.lineTo(50, 32);
          c.moveTo(34, 16);
          c.lineTo(52, 32);
          c.lineTo(34, 48);
          c.stroke();
        }) : paint(64, 64, (c) => {
          c.fillStyle = '#ffffff70';
          c.fillRect(0, 0, 64, 64);
          c.fillStyle = '#ffffff';
          for (const x of [-32, 32]) {
            c.beginPath();
            c.moveTo(x, 64);
            c.lineTo(x + 64, 0);
            c.lineTo(x + 90, 0);
            c.lineTo(x + 26, 64);
            c.fill();
          }
        });
        mark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color, map, opacity: 0.7, ...DECAL }));
        mark.visible = false;
        root.add(mark);
      }
      if (h.look === 'fist') {
        const body = make(beast());
        const p = T.pointAt(h.s, HALF_WIDTH + 8.5);
        body.position.set(p.x, p.y - 1.4, p.z);
        // Quay mặt vào giữa đường, hơi hướng về phía xe tới.
        const q = T.pointAt(h.s - 9, 0);
        body.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
        root.add(body);
        arm = new THREE.Mesh(tint(cyl(0.85, 1.15, 1, 12), 0xa3c266), toy);
        arm.castShadow = true;
        root.add(arm);
        g.visible = true;
      }
      return { h, g, mark, arm, hot: false, spinX: 0, lastS: 0 };
    });
    this.floats(root);
    for (const z of T.zones) {
      const seaside = T.id === 'bien';
      let g: THREE.Object3D;
      let map: THREE.Texture | null = null;
      if (z.kind === 'swirl') {
        map = paint(256, 256, (c) => {
          const g = c.createRadialGradient(128, 128, 8, 128, 128, 128);
          g.addColorStop(0, '#06364f');
          g.addColorStop(0.35, '#1583b5');
          g.addColorStop(0.85, '#35c3ea');
          g.addColorStop(1, '#35c3ea00');
          c.fillStyle = g;
          c.fillRect(0, 0, 256, 256);
          c.strokeStyle = '#ffffffd0';
          c.lineCap = 'round';
          for (let k = 0; k < 4; k++) {
            for (let i = 0; i < 30; i++) {
              const at = (j: number): [number, number] => [128 + Math.cos(k * 1.571 + j * 0.13) * (16 + j * 3.4), 128 + Math.sin(k * 1.571 + j * 0.13) * (16 + j * 3.4)];
              c.lineWidth = 2 + i * 0.2;
              c.beginPath();
              c.moveTo(...at(i));
              c.lineTo(...at(i + 1));
              c.stroke();
            }
          }
        });
        map.center.set(0.5, 0.5);
        g = new THREE.Mesh(disc(T, z.s, z.d, z.len + 0.5, 0.06), new THREE.MeshBasicMaterial({ map, ...DECAL }));
        // Bên trái và bên phải quay ngược nhau, luôn chảy xuôi ở phía tim đường.
        root.add(g);
        this.zones.push({ g, when: z.when, map, turn: z.d > 0 ? 1 : -1 });
        continue;
      }
      if (z.kind === 'pad' || z.kind === 'flow') {
        const [a, b] = seaside ? ['#35c3ea', '#e6fbff'] : T.id === 'troi' ? ['#ff7fc0', '#ffffff'] : ['#ff8a1f', '#fff0a0'];
        map = paint(64, 64, (c) => {
          if (T.id === 'troi') {
            ['#ff6b8b', '#ffb25a', '#ffe25a', '#6fe08a', '#5ab8ff', '#a98bff'].forEach((q, i) => {
              c.fillStyle = q;
              c.fillRect(i * 10.7, 0, 11, 64);
            });
          } else {
            c.fillStyle = a!;
            c.fillRect(0, 0, 64, 64);
          }
          c.strokeStyle = b!;
          c.lineWidth = 11;
          c.beginPath();
          // Trục v tăng theo chiều chạy nên mũi nhọn ở phía trên ảnh.
          c.moveTo(6, 50);
          c.lineTo(32, 18);
          c.lineTo(58, 50);
          c.stroke();
        });
        const geo = ribbon(T, z.s, z.d, z.len, z.wide, 0.05);
        if (T.def.float?.some(([a, b]) => z.u > a && z.u < b)) this.afloat.push({ geo, s: z.s, len: z.len });
        g = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, ...DECAL }));
        g.frustumCulled = false;
      } else if (z.kind === 'bloom') {
        g = new THREE.Group();
        g.add(new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.04, true), new THREE.MeshStandardMaterial({ color: T.id === 'thu' ? 0xe8a53a : 0x7fd36a, roughness: 1, ...DECAL, opacity: 0.85 })));
        const leafy = T.id === 'thu';
        const one = leafy ? tint(bead, 0xffffff, M(0, 0.08, 0, 0.3, 0.05, 0.2)) : merge([...[0, 1, 2, 3, 4].map((i) => tint(bead, 0xffffff, M(Math.sin(i * 1.257) * 0.17, 0.12, Math.cos(i * 1.257) * 0.17, 0.15, 0.06, 0.15))), tint(bead, 0xffd23f, M(0, 0.15, 0, 0.11, 0.08, 0.11))]);
        const n = Math.round(z.len * z.wide * 3.4);
        const flowers = new THREE.InstancedMesh(one, toy, n);
        const c = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const a = i * 2.399;
          const r = Math.sqrt((i + 0.5) / n) * 0.94;
          const p = T.pointAt(z.s + Math.sin(a) * r * z.len, z.d + Math.cos(a) * r * z.wide);
          flowers.setMatrixAt(i, M(p.x, p.y, p.z, 0.9 + (i % 4) * 0.18, undefined, undefined, i));
          flowers.setColorAt(i, c.set((leafy ? [0xd9482b, 0xf0a52c, 0xffd76a, 0xb5542a] : [0xff8fb8, 0xffffff, 0xffc4dc, 0xc79bff])[i % 4]!));
        }
        flowers.receiveShadow = true;
        flowers.frustumCulled = false;
        g.add(flowers);
      } else {
        const ice = z.kind === 'ice';
        g = new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.035, !ice), new THREE.MeshPhysicalMaterial({ color: ice ? 0xbdeeff : seaside ? 0x58d0ea : 0x7ea9c9, roughness: ice ? 0.06 : 0.3, metalness: 0.1, clearcoat: ice ? 1 : 0.3, ...DECAL, opacity: ice ? 0.82 : 0.75 }));
        g.receiveShadow = true;
      }
      root.add(g);
      this.zones.push({ g, when: z.when, map });
    }
    this.giftIds = T.crates.flatMap((c, i) => (c.treat ? [i] : []));
    this.pop = this.giftIds.map(() => 1);
    if (T.def.treats) {
      const p = gift(T.def.treats.look);
      for (const [geo, mat] of [[p.solid, toy], [p.glow, glow]] as const) {
        if (!geo) continue;
        const m = new THREE.InstancedMesh(geo, mat, this.giftIds.length);
        m.frustumCulled = false;
        m.castShadow = mat === toy;
        this.gifts.push(m);
        root.add(m);
      }
    }
  }

  /** Khi chưa vào trận: ẩn vật chuyển động, chỉ để lại cảnh. */
  rest(): void {
    for (const a of this.actors) {
      if (a.h.look !== 'fist') a.g.visible = false;
      if (a.mark) a.mark.visible = false;
      a.hot = false;
    }
    this.draw(0, null, 0, 0);
  }

  /** tick có thể lẻ, để vật chuyển động mượt hơn 60 hình/giây. */
  update(w: World, tick: number, me: Pose, dt: number): void {
    this.draw(tick, me, dt, w.tick);
    this.presents(w, me, dt);
  }

  private draw(tick: number, me: Pose | null, dt: number, now: number): void {
    const T = this.T;
    this.flash = Math.max(0, this.flash - dt * 3);
    this.shake = 0;
    const phase = weatherAt(T, Math.floor(tick)).i;
    for (const z of this.zones) {
      z.g.visible = !z.when || z.when.includes(phase);
      if (z.turn) z.map!.rotation = (z.turn * tick * 0.075) % (2 * Math.PI);
      else if (z.map) z.map.offset.y = -(tick / 60) * 1.6;
    }
    this.sway(tick);
    this.actors.forEach((a, i) => {
      const q = me ? spotAt(T, a.h, i, tick) : null;
      if (a.h.look === 'fist') this.fist(a, q, tick);
      else a.g.visible = !!q;
      if (!q) {
        if (a.mark) a.mark.visible = false;
        a.hot = false;
        return;
      }
      const p = T.pointAt(q.s, q.d);
      const near = me ? Math.hypot(p.x - me.x, p.z - me.z) : 999;
      const loud = Math.max(0, 1 - near / 70);
      const start = q.hot && !a.hot;
      a.hot = q.hot;
      const h = a.h;
      if (h.kind === 'cross') this.cross(a, q, p, tick);
      else if (h.kind === 'roll') {
        const size = Math.min(1, q.k * 12, (1 - q.k) * 12);
        const r = q.r;
        const ball = h.look !== 'leaf';
        a.g.position.set(p.x, p.y + (ball ? r * 0.95 : 0), p.z);
        a.g.scale.setScalar(Math.max(0.01, r * size));
        if (ball) {
          a.g.rotation.set(0, p.yaw, 0);
          for (const c of a.g.children) c.rotation.x = (Math.sign(h.run!) * q.k * Math.abs(h.run!)) / Math.max(1, h.r);
        } else a.g.rotation.y = tick * 0.16;
        if (near < 70 && dt && Math.random() < dt * 16) this.fx.puff(v1.set(p.x, p.y + 0.3, p.z), v2.set(0, 1.4, 0), DUST[h.look], 0.3 * r, 0.5);
      } else {
        this.warn(a, q);
        this.blast(a, q, p, tick, near, loud, start, dt, now);
      }
    });
  }

  private cross(a: Actor, q: Spot, p: { x: number; y: number; z: number; yaw: number }, tick: number): void {
    const look = a.h.look;
    const t = tick * 0.16;
    const float = look === 'ghost' || look === 'cloud';
    const step = Math.abs(Math.sin(t * (look === 'lion' ? 1 : 1.6)));
    a.g.position.set(p.x, p.y + (float ? 0.35 + Math.sin(t * 0.5) * 0.25 : step * (look === 'lion' ? 0.45 : 0.12)), p.z);
    // Cua đi ngang, mây và ma nhìn về phía xe; còn lại nhìn theo hướng đi.
    const face = look === 'crab' || look === 'cloud' || look === 'ghost' ? Math.PI : (-q.side * Math.PI) / 2;
    a.g.rotation.set(0, p.yaw + face, look === 'duck' ? Math.sin(t * 1.6) * 0.09 : 0);
    // Ra ngoài mép đường thì thu nhỏ rồi quay lại.
    const edge = Math.min(1, (HALF_WIDTH + 3.4 - Math.abs(q.d)) / 1.4 + 0.02);
    a.g.scale.setScalar(Math.max(0.01, edge) * (look === 'lion' ? 1.05 : look === 'duck' ? 1 : q.r * 0.95));
  }

  private floats(root: THREE.Group): void {
    const T = this.T;
    for (const [i] of (T.def.isles ?? []).entries()) {
      const q = T.isleAt(i, 0);
      const w = q.wide * 2 + 0.8;
      const g = make({
        solid: merge([
          tint(new RoundedBoxGeometry(w, 0.9, q.len * 2, 3, 0.4), 0x7ed04b, M(0, -0.45, 0)),
          tint(new THREE.ConeGeometry(1, 1, 9), 0xb98a63, M(0, -3.9, 0, w * 0.5, 6.2, q.len * 0.95, 0, Math.PI)),
          ...[-1, 1].flatMap((x) => [tint(bead, 0x4fb04a, M(x * (w / 2 - 0.3), 0.25, q.len - 1, 0.7)), tint(bead, 0x4fb04a, M(x * (w / 2 - 0.3), 0.25, 1 - q.len, 0.7))]),
          // Vạch vàng để thấy rõ chỗ đáp.
          ...[-1, 1].map((x) => tint(new THREE.BoxGeometry(0.3, 0.06, q.len * 1.7), 0xffd23f, M(x * (q.wide - 0.4), 0.02, 0))),
        ]),
      });
      root.add(g);
      this.isles.push(g);
    }
    const boards: { s: number; d: number; y: number }[] = [];
    const drums: { s: number; d: number; y: number }[] = [];
    for (const [a, b] of T.def.float ?? []) {
      const n = Math.round(((b - a) * T.length) / 1.6);
      for (let i = 0; i < n; i++) {
        const s = a * T.length + (i + 0.5) * 1.6;
        boards.push({ s, d: 0, y: -0.16 });
        if (i % 2 === 0) for (const d of [-7.4, -2.5, 2.5, 7.4]) drums.push({ s: s + 0.8, d, y: -1.05 });
      }
    }
    if (!boards.length) return;
    const W2 = HALF_WIDTH * 2;
    const plank = merge([tint(new RoundedBoxGeometry(W2 - 0.2, 0.3, 1.46, 2, 0.08), 0xffffff), ...[-1, 1].map((x) => tint(new RoundedBoxGeometry(0.7, 0.34, 1.48, 2, 0.08), 0xffd23f, M(x * (HALF_WIDTH - 0.5), 0.03, 0)))]);
    const drum = merge([tint(cyl(0.78, 0.78, 2.7, 14), 0xffffff, M(0, 0, 0, 1, 1, 1, 0, Math.PI / 2)), ...[-0.8, 0.8].map((z) => tint(cyl(0.82, 0.82, 0.24, 14), 0xffffff, M(0, 0, z, 1, 1, 1, 0, Math.PI / 2)))]);
    const c = new THREE.Color();
    for (const [geo, at, colors] of [[plank, boards, [0xd9a566, 0xc99355]], [drum, drums, [0xff7a3a, 0x2f8fd8]]] as const) {
      const mesh = new THREE.InstancedMesh(geo, toy, at.length);
      at.forEach((_, i) => mesh.setColorAt(i, c.set(colors[i % 2]!)));
      mesh.castShadow = geo === drum;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      root.add(mesh);
      this.planks.push({ mesh, at });
    }
  }

  /** Đảo trôi và phao nhấp nhô, khớp với chỗ xe thật sự chạm. */
  private sway(tick: number): void {
    const T = this.T;
    this.isles.forEach((g, i) => {
      const q = T.isleAt(i, tick);
      const p = T.pointAt(q.s, q.d);
      g.position.set(p.x, q.y, p.z);
      g.rotation.y = p.yaw;
    });
    for (const { geo, s, len } of this.afloat) {
      const pos = geo.getAttribute('position');
      const n = pos.count / 2 - 1;
      for (let i = 0; i <= n; i++) {
        const at = s + ((i / n) * 2 - 1) * len;
        const y = T.roadY(at) + T.bob(at, tick).y + 0.09;
        pos.setY(i * 2, y);
        pos.setY(i * 2 + 1, y);
      }
      pos.needsUpdate = true;
    }
    for (const { mesh, at } of this.planks) {
      at.forEach((q, i) => {
        const p = T.pointAt(q.s, q.d);
        const tilt = Math.atan(T.bob(q.s + 0.5, tick).y - T.bob(q.s - 0.5, tick).y);
        mesh.setMatrixAt(i, M(p.x, p.y + q.y + T.bob(q.s, tick).y, p.z, 1, 1, 1, p.yaw, -tilt));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Vùng nguy hiểm dưới đất, đậm và nháy nhanh dần. */
  private warn(a: Actor, q: Spot): void {
    const m = a.mark!;
    const key = `${q.s}|${q.d}`;
    if (m.name !== key) {
      m.name = key;
      m.geometry.dispose();
      m.geometry = ribbon(this.T, q.s, q.d, a.h.len!, q.r, 0.06);
    }
    m.visible = true;
    // Mũi tên chạy theo hướng sóng xô.
    if (a.h.hit === 'push') (m.material as THREE.MeshBasicMaterial).map!.repeat.set(q.side * 4, 1);
    const beat = 0.5 + 0.5 * Math.sin(q.warn * q.warn * 34);
    (m.material as THREE.MeshBasicMaterial).opacity = a.h.hit === 'push' ? 0.6 + beat * 0.3 : q.hot ? 0.25 : 0.25 + q.warn * 0.3 + beat * 0.25;
  }

  private blast(a: Actor, q: Spot, p: { x: number; y: number; z: number; yaw: number }, tick: number, near: number, loud: number, start: boolean, dt: number, now: number): void {
    const look = a.h.look;
    if (look !== 'fist') a.g.rotation.y = p.yaw;
    if (look === 'draft') {
      a.g.visible = q.warn > 0.4;
      const rise = q.hot ? 1 : (q.warn - 0.4) * 0.5;
      a.g.position.set(p.x, p.y + 0.3 + ((tick * (q.hot ? 0.16 : 0.03)) % 1.7), p.z);
      a.g.scale.set(q.r, Math.max(0.05, rise), Math.min(a.h.len!, q.r * 1.6));
      if (start) this.sound.wave(loud * 0.5);
      if (q.hot && near < 80 && dt && Math.random() < dt * 40) this.fx.puff(v1.set(p.x + (Math.random() - 0.5) * q.r * 2, p.y + Math.random() * 2, p.z + (Math.random() - 0.5) * q.r * 2), v2.set(0, 9, 0), DUST.draft, 0.35, 0.6);
      return;
    }
    if (a.h.hit === 'push') {
      // Sóng tràn từ mép này sang mép kia.
      a.g.visible = q.warn > 0.55;
      const x = -q.side * 15 + q.side * 27 * q.k;
      const at = this.T.pointAt(q.s, x);
      const rise = q.hot ? Math.min(1, 0.55 + q.k * 3, (1 - q.k) * 4) : (q.warn - 0.55) * 1.2;
      if (look === 'surge' && q.hot) this.shake = Math.max(this.shake, near < 45 ? 0.3 : 0);
      a.g.position.set(at.x, at.y - 0.6, at.z);
      a.g.rotation.y = p.yaw + (q.side > 0 ? Math.PI : 0);
      a.g.scale.set(1, Math.max(0.01, rise), 1);
      if (start) this.sound.wave(loud);
      if (q.hot && near < 60 && Math.random() < dt * (look === 'surge' ? 110 : 60)) {
        const s = this.T.pointAt(q.s + (Math.random() * 2 - 1) * a.h.len!, x);
        this.fx.puff(v1.set(s.x, s.y + 1.5, s.z), v2.set(0, 3, 0), DUST.wave, 0.4, 0.5);
      }
      return;
    }
    if (look !== 'fist') a.g.position.set(p.x, p.y, p.z);
    if (look === 'bolt') {
      a.g.visible = q.hot;
      a.g.scale.set(1, 1 + (Math.floor(tick) % 3) * 0.1, 1);
      if (start) {
        this.sound.zap(loud);
        this.fx.burst(v1.set(p.x, p.y + 0.4, p.z), DUST.bolt, 16, 9, 0.35);
        if (near < 70) this.flash = Math.max(this.flash, 0.5 * loud);
      }
    } else if (look === 'cracker') {
      a.g.visible = true;
      if (q.hot && near < 70 && dt && Math.random() < dt * 34) {
        const s = this.T.pointAt(q.s + (Math.random() * 2 - 1) * a.h.len!, q.d);
        this.fx.burst(v1.set(s.x, s.y + 0.5, s.z), Math.random() < 0.5 ? 0xffd23f : DUST.cracker, 5, 8, 0.28);
      }
      if (q.hot && now % 5 === 0) this.sound.pop(loud);
    }
    if (q.hot) this.shake = Math.max(this.shake, near < 22 ? (look === 'fist' ? 0.75 : 0.35) : 0);
    if (start && look === 'fist') {
      this.sound.rumble(loud * 1.2);
      this.fx.burst(v1.set(p.x, p.y + 0.3, p.z), DUST.fist, 26, 12, 0.6);
    }
  }

  /** Nắm tay quái thú: treo trên làn sắp đập rồi giáng xuống. */
  private fist(a: Actor, q: Spot | null, tick: number): void {
    const T = this.T;
    const body = T.pointAt(a.h.s, HALF_WIDTH + 6);
    let x = HALF_WIDTH + 3.6;
    let y = 3 + Math.sin(tick * 0.04) * 0.3;
    if (q) {
      const lift = Math.min(1, q.warn * 2.2);
      x += (q.d - x) * lift;
      y += (9.5 - y) * lift;
      if (q.hot) y = q.k < 0.3 ? 9.5 * (1 - q.k / 0.3) : 0;
    }
    const p = T.pointAt(a.h.s, x);
    a.g.visible = true;
    a.g.position.set(p.x, p.y + y, p.z);
    a.g.rotation.y = p.yaw + Math.PI;
    a.g.scale.setScalar(1.45);
    v1.set(body.x, body.y + 7.4, body.z);
    v2.set(p.x, p.y + y + 1.6, p.z);
    const arm = a.arm!;
    arm.position.copy(v1).add(v2).multiplyScalar(0.5);
    v2.sub(v1);
    arm.scale.y = v2.length();
    arm.quaternion.setFromUnitVectors(UP, v2.normalize());
  }

  private presents(w: World, me: Pose, dt: number): void {
    const T = this.T;
    if (!this.gifts.length) return;
    const def = T.def.treats!;
    const on = !def.when || def.when.includes(weatherAt(T, w.tick).i);
    this.giftIds.forEach((id, i) => {
      const c = T.crates[id]!;
      const p = T.pointAt(c.s, c.d);
      const ready = on && w.tick >= w.crates[id]!;
      if (!ready && this.pop[i]! > 0.6 && on) {
        const mine = w.cars.find((q) => Math.hypot(q.x - me.x, q.z - me.z) < 1.5);
        if (Math.hypot(p.x - me.x, p.z - me.z) < 5) this.sound.treat(!mine?.slow);
        this.fx.burst(v1.set(p.x, p.y + 1.2, p.z), def.look === 'candy' ? 0xff7fd0 : 0xffd23f, 8, 7, 0.22);
      }
      this.pop[i] = ready ? Math.min(1, this.pop[i]! + dt * 4) : Math.max(0, on ? 0 : this.pop[i]! - dt * 3);
      const m = M(p.x, p.y + 1.35 + Math.sin(w.tick * 0.06 + i) * 0.15, p.z, Math.max(0.001, this.pop[i]! * 0.82), undefined, undefined, w.tick * 0.04 + i);
      for (const g of this.gifts) g.setMatrixAt(i, m);
    });
    for (const g of this.gifts) g.instanceMatrix.needsUpdate = true;
  }

  /** Chướng ngại gần nhất phía trước, để hiện lời báo. */
  danger(w: World, me: number): { text: string; far: number } | null {
    const T = this.T;
    const c = w.cars[me]!;
    let best: { text: string; far: number } | null = null;
    if (c.cut) return null;
    T.hazards.forEach((h, i) => {
      const q = h.hit === 'lift' ? null : spotAt(T, h, i, w.tick);
      if (!q) return;
      const far = T.along(q.s, c.s);
      const reach = h.kind === 'roll' ? 75 : 50;
      if (far <= 0 || far > reach || (best && far >= best.far)) return;
      best = { text: h.hit === 'push' ? `${WARN[h.look]} sang ${q.side > 0 ? 'phải' : 'trái'}` : WARN[h.look], far };
    });
    return best;
  }

  /** Lời mách về thứ có lợi ngay chỗ này: luồng khí, dòng nước, đường mây. */
  tip(w: World, me: number): string {
    const T = this.T;
    const c = w.cars[me]!;
    if (c.cut > 0) return 'Đường mây không có rào, giữ xe ở giữa';
    let out = '';
    T.hazards.forEach((h, i) => {
      if (h.hit !== 'lift') return;
      const far = T.along(h.s, c.s);
      if (far < 0 || far > 75) return;
      const q = spotAt(T, h, i, w.tick);
      const to = T.inGap(h.s) ? 'bay qua vực' : 'lên đường mây';
      out = q?.hot ? `Lao vào luồng khí để ${to}` : 'Luồng khí đang nghỉ, chờ nó thổi';
    });
    if (out || !c.ground) return out;
    for (const z of T.zones) {
      if (Math.abs(T.along(c.s, z.s)) > z.len || Math.abs(c.d - z.d) > z.wide) continue;
      if (z.kind === 'flow') return 'Dòng nước đang đẩy xe đi tới';
      if (z.kind === 'swirl') return 'Dòng xoáy: thoát ra phía giữa đường';
    }
    return '';
  }
}
