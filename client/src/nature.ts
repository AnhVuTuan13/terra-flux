import * as THREE from 'three';
import { spotAt, weatherAt, type Spot } from '../../shared/hazards.ts';
import type { Hazard, Look } from '../../shared/maps.ts';
import type { World } from '../../shared/sim.ts';
import { HALF_WIDTH, type Placed, type Track } from '../../shared/track.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import type { Fx } from './fx.ts';
import type { Pose } from './link.ts';
import { beast, bead, creature, cyl, gift, glow, M, toy, type Prop } from './props.ts';

const DUST: Record<Look, number> = { duck: 0xffffff, crab: 0xff6a50, rock: 0xb8a898, snow: 0xffffff, pumpkin: 0xff8a1f, leaf: 0xf0a52c, cloud: 0x8a84b8, ghost: 0xe8dcff, lion: 0xffd23f, cracker: 0xff5a36, wave: 0xd8f6ff, bolt: 0xfff3a0, fist: 0xc8b48a };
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
  wave: 'Sóng xô ngang',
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
  private readonly zones: { g: THREE.Object3D; when?: number[]; map: THREE.Texture | null }[] = [];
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
      if (h.look === 'wave') g.children.forEach((c) => c.scale.set(1, 1, h.len! * 2));
      if (h.look === 'cracker') g.scale.z = h.len!;
      g.visible = false;
      root.add(g);
      let mark: THREE.Mesh | null = null;
      let arm: THREE.Mesh | null = null;
      if (h.kind === 'blast') {
        const color = h.look === 'wave' ? 0xc8f4ff : h.look === 'bolt' ? 0xffe25a : 0xff4a35;
        const map = paint(64, 64, (c) => {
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
    for (const z of T.zones) {
      const seaside = T.id === 'bien';
      let g: THREE.Object3D;
      let map: THREE.Texture | null = null;
      if (z.kind === 'pad') {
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
        g = new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.05), new THREE.MeshBasicMaterial({ map, ...DECAL }));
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
      if (z.map) z.map.offset.y = -(tick / 60) * 1.6;
    }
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
    const beat = 0.5 + 0.5 * Math.sin(q.warn * q.warn * 34);
    (m.material as THREE.MeshBasicMaterial).opacity = q.hot ? 0.25 : 0.25 + q.warn * 0.3 + beat * 0.25;
  }

  private blast(a: Actor, q: Spot, p: { x: number; y: number; z: number; yaw: number }, tick: number, near: number, loud: number, start: boolean, dt: number, now: number): void {
    const look = a.h.look;
    if (look !== 'fist') a.g.rotation.y = p.yaw;
    if (look === 'wave') {
      // Sóng tràn từ mép này sang mép kia.
      a.g.visible = q.warn > 0.55;
      const x = -q.side * 15 + q.side * 27 * q.k;
      const at = this.T.pointAt(q.s, x);
      const rise = q.hot ? Math.min(1, 0.55 + q.k * 3, (1 - q.k) * 4) : (q.warn - 0.55) * 1.2;
      a.g.position.set(at.x, at.y - 0.6, at.z);
      a.g.rotation.y = p.yaw + (q.side > 0 ? Math.PI : 0);
      a.g.scale.set(1, Math.max(0.01, rise), 1);
      if (start) this.sound.wave(loud);
      if (q.hot && near < 60 && Math.random() < dt * 60) {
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
    T.hazards.forEach((h, i) => {
      const q = spotAt(T, h, i, w.tick);
      if (!q) return;
      const far = T.along(q.s, c.s);
      const reach = h.kind === 'roll' ? 75 : 50;
      if (far <= 0 || far > reach || (best && far >= best.far)) return;
      best = { text: WARN[h.look], far };
    });
    return best;
  }
}
