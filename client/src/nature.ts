import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spotAt, weatherAt, windAt, type Spot } from '../../shared/hazards.ts';
import type { Hazard, Look } from '../../shared/maps.ts';
import type { World } from '../../shared/sim.ts';
import { HALF_WIDTH, type Placed, type Track } from '../../shared/track.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import type { Fx } from './fx.ts';
import type { Pose } from './link.ts';
import { bend, Hold, lay } from './twist.ts';
import { beast, bead, bouncer, box, cone, creature, crossing, cyl, frame, gift, glow, M, toy, type Prop } from './props.ts';

const DUST: Record<Look, number> = { duck: 0xffffff, crab: 0xff6a50, rock: 0xb8a898, snow: 0xffffff, pumpkin: 0xff8a1f, leaf: 0xf0a52c, cloud: 0x8a84b8, ghost: 0xe8dcff, lion: 0xffd23f, cracker: 0xff5a36, wave: 0xd8f6ff, surge: 0xeafaff, draft: 0xc8f2ff, bolt: 0xfff3a0, fist: 0xc8b48a, crack: 0xd8f4ff, sink: 0xe9bf84, laser: 0xff5f7f, gate: 0xffc44a, vine: 0x74cf58, log: 0x8fc45a, cactus: 0x4bab5e, meteor: 0x8ff0ff, pylon: 0xff7fd0, pulse: 0xffb3e6 };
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
  crack: 'Cầu băng vỡ',
  sink: 'Cồn cát sụt',
  laser: 'Laser quét ngang',
  gate: 'Cửa chắn tự động',
  vine: 'Dây leo quật ngang',
  log: 'Cây đổ chắn đường',
  cactus: 'Xương rồng ngay làn này',
  meteor: 'Đá bay ngang',
  pylon: 'Cột năng lượng sắp bật',
  pulse: 'Xung trọng lực xô',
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
function ribbon(T: Track, s: number, d: number, len: number, wide: number, y: number, round = false, fit = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = fit ? 22 : Math.max(6, Math.round(len * (round ? 2.6 : 1.4)));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const w = round ? wide * Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.1 * Math.sin(t * 9 + len)) : wide;
    for (const q of [-1, 1]) {
      pos.push(...lay(T, s + t * len, d + q * w, y));
      uv.push((q + 1) / 2, fit ? (t + 1) / 2 : (t * len) / 3);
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
      pos.push(...lay(T, s + c * r, d + b * r, y));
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

/** Vết nứt lan từ giữa ra, và cái hố lộ ra khi mặt đường sụp. */
function cracks(ice: boolean): THREE.CanvasTexture {
  return paint(256, 256, (c) => {
    c.fillStyle = ice ? '#8fdcf5b0' : '#b9793fb0';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = ice ? '#0f5f8f' : '#5a3216';
    c.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      let a = i * 0.571;
      let [x, y] = [128, 128];
      for (let j = 0; j < 6; j++) {
        c.lineWidth = 9 - j * 1.3;
        c.beginPath();
        c.moveTo(x, y);
        a += Math.sin(i * 7 + j * 5) * 0.5;
        x += Math.cos(a) * 24;
        y += Math.sin(a) * 24;
        c.lineTo(x, y);
        c.stroke();
      }
    }
  });
}
function pit(ice: boolean): THREE.CanvasTexture {
  return paint(256, 256, (c) => {
    const g = c.createRadialGradient(128, 150, 20, 128, 128, 128);
    g.addColorStop(0, ice ? '#06283f' : '#2a1608');
    g.addColorStop(0.78, ice ? '#0c4466' : '#5a3216');
    g.addColorStop(0.86, ice ? '#bff0ff' : '#e9bf84');
    g.addColorStop(1, ice ? '#e6fbff' : '#f7dda0');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
}

interface Actor {
  h: Placed<Hazard>;
  g: THREE.Group;
  /** Giữ g đúng mặt đường khi đường nghiêng. */
  hold: Hold;
  /** Vòng báo trước dưới đất. */
  mark: THREE.Mesh | null;
  arm: THREE.Mesh | null;
  /** Đèn nháy của biển báo hai bên lề. */
  lamp: THREE.Object3D | null;
  /** Mặt đường nứt, rồi thành hố. */
  holes: [THREE.Texture, THREE.Texture] | null;
  hot: boolean;
  spinX: number;
  lastS: number;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

interface Plank {
  s: number;
  d: number;
  y: number;
  /** Tỉ lệ bề ngang, theo chỗ cầu hẹp. */
  w: number;
}

/** Vẽ chướng ngại, vùng đặc biệt và quà riêng của bản đồ. */
export class Nature {
  private readonly T: Track;
  private readonly fx: Fx;
  private readonly sound: Sound;
  private readonly actors: Actor[];
  private readonly zones: { g: THREE.Object3D; when?: number[]; map: THREE.Texture | null; turn?: number; flow: number; bounce: boolean }[] = [];
  /** Xe nào đang trên mặt đất, để biết lúc nấm bật xe lên. */
  private stood: boolean[] = [];
  /** Dòng nước vẽ trên phao phải nhấp nhô cùng ván. */
  private readonly afloat: { geo: THREE.BufferGeometry; s: number; len: number }[] = [];
  private readonly isles: THREE.Group[] = [];
  /** Ván cầu, thùng phao, dây vịn: nhấp nhô cùng mặt cầu. */
  private planks: { mesh: THREE.InstancedMesh; at: Plank[]; moves: boolean; drawn: boolean }[] = [];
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
      const hold = new Hold();
      hold.add(g);
      root.add(hold);
      let mark: THREE.Mesh | null = null;
      let arm: THREE.Mesh | null = null;
      let lamp: THREE.Object3D | null = null;
      let holes: Actor['holes'] = null;
      const still = frame(h.look);
      if (still) {
        const f = make(still);
        const p = T.pointAt(h.s);
        f.position.set(p.x, p.y, p.z);
        f.rotation.y = p.yaw;
        root.add(f);
      }
      if (h.wait) lamp = this.crossing(root, h.s);
      if (h.hit === 'fall') {
        const ice = h.look === 'crack';
        holes = [cracks(ice), pit(ice)];
        mark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: holes[0], ...DECAL }));
        mark.visible = false;
        root.add(mark);
      } else if (h.kind === 'blast') {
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
      return { h, g, hold, mark, arm, lamp, holes, hot: false, spinX: 0, lastS: 0 };
    });
    this.floats(root);
    for (const z of T.zones) {
      const seaside = T.id === 'bien';
      let g: THREE.Object3D;
      let map: THREE.Texture | null = null;
      if (z.kind === 'swirl') {
        map = paint(256, 256, (c) => {
          const g = c.createRadialGradient(128, 128, 8, 128, 128, 128);
          const [a, b, e] = T.id === 'dao' ? ['#2a0a5c', '#7a2fd0', '#c77dff'] : ['#06364f', '#1583b5', '#35c3ea'];
          g.addColorStop(0, a!);
          g.addColorStop(0.35, b!);
          g.addColorStop(0.85, e!);
          g.addColorStop(1, `${e}00`);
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
        this.zones.push({ g, when: z.when, map, turn: z.d > 0 ? 1 : -1, flow: 0, bounce: false });
        continue;
      }
      if (z.kind === 'pad' || z.kind === 'flow') {
        const [a, b] = z.way ? ['#ff2f5f', '#ffd3dc'] : z.look === 'neon' ? (z.kind === 'pad' ? ['#ff5fc8', '#ffffff'] : ['#12b98f', '#d3fff2']) : z.look === 'sand' ? ['#e39a4a', '#fff3d0'] : seaside ? ['#35c3ea', '#e6fbff'] : T.id === 'troi' ? ['#ff7fc0', '#ffffff'] : ['#ff8a1f', '#fff0a0'];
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
        // Băng chuyền chạy ngược: lật mũi tên quay về phía xe đang tới.
        if (z.way) map.repeat.y = -1;
        const geo = ribbon(T, z.s, z.d, z.len, z.wide, 0.05);
        if (T.bridgeAt(z.s)?.bob) this.afloat.push({ geo, s: z.s, len: z.len });
        g = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, ...DECAL }));
        g.frustumCulled = false;
      } else if (z.kind === 'bloom' && z.look === 'neon') {
        map = paint(64, 64, (c) => {
          c.fillStyle = '#1fd8ffc0';
          c.fillRect(0, 0, 64, 64);
          c.fillStyle = '#ffffff';
          c.fillRect(0, 0, 6, 64);
          c.fillRect(58, 0, 6, 64);
          c.beginPath();
          c.arc(32, 32, 13, 0, 7);
          c.fill();
        });
        g = new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.05), new THREE.MeshBasicMaterial({ map, ...DECAL }));
      } else if (z.kind === 'haunt') {
        map = paint(128, 128, (c) => {
          c.fillStyle = '#5a2a9a80';
          c.fillRect(0, 0, 128, 128);
          c.strokeStyle = '#b98cffb0';
          c.lineWidth = 5;
          for (let i = 0; i < 4; i++) {
            c.beginPath();
            for (let y = 0; y <= 128; y += 8) c.lineTo(16 + i * 32 + Math.sin((y / 128) * 2 * Math.PI + i) * 11, y);
            c.stroke();
          }
        });
        map.repeat.set(1, 0.3);
        g = new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide - 0.9, 0.05), new THREE.MeshBasicMaterial({ map, ...DECAL }));
      } else if (z.kind === 'bounce') {
        g = make(bouncer());
        const p = T.pointAt(z.s, z.d);
        g.position.set(p.x, p.y, p.z);
      } else if (z.look === 'web') {
        const web = paint(256, 256, (c) => {
          c.strokeStyle = '#f4f0ff';
          c.lineWidth = 5;
          const at = (i: number, r: number): [number, number] => [128 + Math.cos(i * 0.6283) * r, 128 + Math.sin(i * 0.6283) * r];
          for (let i = 0; i < 10; i++) {
            c.beginPath();
            c.moveTo(128, 128);
            c.lineTo(...at(i, 126));
            for (let r = 24; r < 126; r += 20) {
              c.moveTo(...at(i, r));
              c.quadraticCurveTo(...at(i + 0.5, r * 0.84), ...at(i + 1, r));
            }
            c.stroke();
          }
        });
        g = new THREE.Mesh(disc(T, z.s, z.d, z.len, 0.06), new THREE.MeshBasicMaterial({ map: web, ...DECAL, opacity: 0.9 }));
      } else if (z.kind === 'bloom' || z.kind === 'slick') {
        const slick = z.kind === 'slick';
        const oasis = z.look === 'oasis';
        g = new THREE.Group();
        g.add(new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.04, true), new THREE.MeshStandardMaterial({ color: slick ? 0xa85a24 : oasis ? 0x35c9d8 : T.id === 'thu' ? 0xe8a53a : 0x7fd36a, roughness: 1, ...DECAL, opacity: 0.85 })));
        const leafy = T.id === 'thu';
        const one = leafy ? tint(bead, 0xffffff, M(0, 0.08, 0, 0.3, 0.05, 0.2)) : merge([...[0, 1, 2, 3, 4].map((i) => tint(bead, 0xffffff, M(Math.sin(i * 1.257) * 0.17, 0.12, Math.cos(i * 1.257) * 0.17, 0.15, 0.06, 0.15))), tint(bead, 0xffd23f, M(0, 0.15, 0, 0.11, 0.08, 0.11))]);
        const n = Math.round(z.len * z.wide * (slick ? 4.6 : 3.4));
        const flowers = new THREE.InstancedMesh(one, toy, n);
        const c = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const a = i * 2.399;
          const r = Math.sqrt((i + 0.5) / n) * 0.94;
          const p = T.pointAt(z.s + Math.sin(a) * r * z.len, z.d + Math.cos(a) * r * z.wide);
          flowers.setMatrixAt(i, M(p.x, p.y, p.z, 0.9 + (i % 4) * 0.18, undefined, undefined, i));
          flowers.setColorAt(i, c.set((slick ? [0xb5542a, 0x8a4320, 0xd9762b, 0xc98a3a] : leafy ? [0xd9482b, 0xf0a52c, 0xffd76a, 0xb5542a] : oasis ? [0x5fd06a, 0xffffff, 0x3fae58, 0x9ff0ff] : [0xff8fb8, 0xffffff, 0xffc4dc, 0xc79bff])[i % 4]!));
        }
        flowers.receiveShadow = true;
        flowers.frustumCulled = false;
        g.add(flowers);
      } else {
        const ice = z.kind === 'ice';
        g = new THREE.Mesh(ribbon(T, z.s, z.d, z.len, z.wide, 0.035, !ice), new THREE.MeshPhysicalMaterial({ color: ice ? 0xbdeeff : seaside ? 0x58d0ea : T.id === 'rung' ? 0x5a3a20 : z.kind === 'pool' ? 0x3f94d0 : 0x7ea9c9, roughness: ice || z.kind === 'pool' ? 0.06 : 0.3, metalness: 0.1, clearcoat: ice ? 1 : 0.3, ...DECAL, opacity: ice ? 0.82 : 0.75 }));
        g.receiveShadow = true;
      }
      root.add(g);
      this.zones.push({ g, when: z.when, map, flow: z.way ? -1 : z.kind === 'haunt' ? 0.12 : 1, bounce: z.kind === 'bounce' });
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
    w.cars.forEach((c, i) => {
      if (this.stood[i] && !c.ground && c.vy > 4 && this.T.zones.some((z) => z.kind === 'bounce' && Math.abs(this.T.along(c.s, z.s)) < 6)) {
        this.sound.boing(1 - Math.hypot(c.x - me.x, c.z - me.z) / 50);
        this.fx.burst(v1.set(c.x, c.y + 0.3, c.z), 0xff8fc0, 10, 6, 0.3);
      }
      this.stood[i] = !!c.ground;
    });
  }

  /** Vạch sang đường và biển báo hai bên lề; trả về đèn nháy. */
  private crossing(root: THREE.Group, s: number): THREE.Object3D {
    const T = this.T;
    const map = paint(256, 8, (c) => {
      c.fillStyle = '#fff';
      for (let i = 0; i < 9; i++) c.fillRect(i * 28 + 8, 0, 16, 8);
    });
    root.add(new THREE.Mesh(ribbon(T, s, 0, 2.1, HALF_WIDTH - 0.9, 0.03), new THREE.MeshBasicMaterial({ map, ...DECAL, opacity: 0.85 })));
    const look = crossing();
    const lamps = new THREE.Group();
    for (const q of [-1, 1]) {
      const p = T.pointAt(s - 3.6, q * (HALF_WIDTH + 1.5));
      const post = make({ solid: look.post });
      const lamp = make({ glow: look.lamp });
      for (const o of [post, lamp]) {
        o.position.set(p.x, p.y, p.z);
        o.rotation.y = p.yaw + Math.PI;
      }
      root.add(post);
      lamps.add(lamp);
    }
    root.add(lamps);
    lamps.visible = false;
    return lamps;
  }

  private draw(tick: number, me: Pose | null, dt: number, now: number): void {
    const T = this.T;
    this.flash = Math.max(0, this.flash - dt * 3);
    this.shake = 0;
    const phase = weatherAt(T, Math.floor(tick)).i;
    for (const z of this.zones) {
      z.g.visible = !z.when || z.when.includes(phase);
      if (z.turn) z.map!.rotation = (z.turn * tick * 0.075) % (2 * Math.PI);
      else if (z.map) z.map.offset.y = -(tick / 60) * 1.6 * z.flow;
      if (z.bounce) z.g.scale.y = 1 + Math.sin(tick * 0.09) * 0.07;
    }
    this.sway(tick);
    this.actors.forEach((a, i) => {
      const q = me ? spotAt(T, a.h, i, tick) : null;
      const t = q && T.twist(q.s);
      a.hold.follow(t);
      this.fx.stand(t);
      if (a.h.look === 'fist') this.fist(a, q, tick);
      else a.g.visible = !!q;
      if (a.lamp) a.lamp.visible = !!q && q.warn > 0 && q.k < 0.75 && Math.floor(tick / 14) % 2 === 0;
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
      if (h.kind === 'stand') {
        a.g.position.set(p.x, p.y, p.z);
        a.g.rotation.y = i * 1.7;
      } else if (h.look === 'vine') {
        // Gốc dây treo giữa giàn, kéo giãn để ngọn luôn quét sát tầm xe.
        const m = T.pointAt(q.s);
        const low = 1.1 + (q.d / HALF_WIDTH) ** 2 * 0.7;
        const high = 10.5 - low;
        a.g.position.set(m.x, m.y + 10.5, m.z);
        a.g.rotation.set(0, m.yaw, -Math.atan2(q.d, high), 'YXZ');
        a.g.scale.set(1, Math.hypot(q.d, high), 1);
      } else if (h.kind === 'cross') this.cross(a, q, p, tick, loud);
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
        if (a.holes) return this.sink(a, q, p, near, loud, start);
        this.warn(a, q);
        this.blast(a, q, p, tick, near, loud, start, dt, now);
      }
    });
    this.fx.stand(null);
  }

  private cross(a: Actor, q: Spot, p: { x: number; y: number; z: number; yaw: number }, tick: number, loud: number): void {
    const look = a.h.look;
    if (look === 'laser') {
      a.g.position.set(p.x, p.y, p.z);
      a.g.rotation.y = p.yaw;
      a.g.visible = Math.abs(q.d) < HALF_WIDTH + 2.4;
      return;
    }
    const t = tick * 0.16;
    const beat = (a.h.beat ?? 0) * q.k;
    const on = q.k > 0 || !a.h.wait;
    if (a.h.beat && on && Math.floor(beat) !== a.lastS) {
      a.lastS = Math.floor(beat);
      this.sound.drum(loud);
    }
    const jump = Math.sin(Math.min(1, (beat % 1) / 0.45) * Math.PI);
    const float = look === 'ghost' || look === 'meteor' || look === 'cloud';
    const step = on ? Math.abs(Math.sin(t * 1.6)) : 0;
    a.g.position.set(p.x, p.y + (float ? 0.35 + Math.sin(t * 0.5) * 0.25 : look === 'lion' ? jump * 1.1 : step * 0.12), p.z);
    // Cua đi ngang, mây và ma nhìn về phía xe; còn lại nhìn theo hướng đi.
    const face = look === 'crab' || look === 'meteor' || look === 'cloud' || look === 'ghost' ? Math.PI : (-q.side * Math.PI) / 2;
    a.g.rotation.set(0, p.yaw + face, look === 'duck' ? Math.sin(t * 1.6) * (on ? 0.09 : 0.03) : look === 'lion' ? Math.sin(t * 2) * 0.05 : 0);
    // Ra ngoài mép đường thì thu nhỏ rồi quay lại.
    const far = HALF_WIDTH + 3.4 + (q.d * q.side > 0 ? (a.h.trail ?? 0) : 0) - Math.abs(q.d);
    const edge = a.h.wait && q.d * q.side < 0 ? Math.min(1, q.warn * 5) : Math.min(1, far / 1.4 + 0.02);
    if (look === 'meteor') a.g.children.forEach((c) => c.rotation.set(0, tick * 0.03, 0));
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
    for (const q of T.def.bridges ?? []) this.bridge(root, q);
  }

  private bridge(root: THREE.Group, q: NonNullable<Track['def']['bridges']>[number]): void {
    const T = this.T;
    const from = q.at[0] * T.length;
    const step = q.look === 'pontoon' || q.look === 'ice' ? 1.6 : 1.1;
    const n = Math.round((q.at[1] * T.length - from) / step);
    const boards: Plank[] = [];
    const under: Plank[] = [];
    const posts: Plank[] = [];
    const ropes: Plank[] = [];
    for (let i = 0; i < n; i++) {
      const s = from + (i + 0.5) * step;
      const half = T.half(s);
      const w = half / HALF_WIDTH;
      boards.push({ s, d: 0, y: -0.16, w });
      if (q.look === 'pontoon' && i % 2 === 0) for (const d of [-7.4, -2.5, 2.5, 7.4]) under.push({ s: s + 0.8, d, y: -1.05, w: 1 });
      if (q.look === 'ice') for (const d of [-0.8, -0.2, 0.5]) under.push({ s: s + d, d: d * half, y: -1.1 - ((i * 7) % 5) * 0.12, w: 1 });
      if (q.look === 'wood' && i % 5 === 2) for (const d of [-1, 1]) under.push({ s, d: d * (half - 0.7), y: -3.4, w: 1 });
      if (q.look === 'rope') {
        for (const d of [-1, 1]) {
          if (i % 4 === 0) posts.push({ s, d: d * (half + 0.4), y: 0.6, w: 1 });
          for (const y of [0.62, 1.12]) ropes.push({ s, d: d * (half + 0.4), y: y + Math.cos((i / 4) * 2 * Math.PI) * 0.06, w: 1 });
        }
      }
    }
    const W2 = HALF_WIDTH * 2;
    const deck = (thick: number, long: number, edge: number): THREE.BufferGeometry =>
      merge([tint(new RoundedBoxGeometry(W2 - 0.2, thick, long, 2, 0.08), 0xffffff), ...[-1, 1].map((x) => tint(new RoundedBoxGeometry(0.7, thick + 0.04, long + 0.02, 2, 0.08), edge, M(x * (HALF_WIDTH - 0.5), 0.03, 0)))]);
    const drum = merge([tint(cyl(0.78, 0.78, 2.7, 14), 0xffffff, M(0, 0, 0, 1, 1, 1, 0, Math.PI / 2)), ...[-0.8, 0.8].map((z) => tint(cyl(0.82, 0.82, 0.24, 14), 0xffffff, M(0, 0, z, 1, 1, 1, 0, Math.PI / 2)))]);
    const c = new THREE.Color();
    type Row = [THREE.BufferGeometry, Plank[], number[]];
    const rows: Record<typeof q.look, () => Row[]> = {
      pontoon: () => [[deck(0.3, 1.46, 0xffd23f), boards, [0xd9a566, 0xc99355]], [drum, under, [0xff7a3a, 0x2f8fd8]]],
      wood: () => [[deck(0.3, 1.02, 0xffffff), boards, [0xc98a55, 0xb97a48, 0xd39a63]], [tint(cyl(0.3, 0.34, 6.6, 8), 0xffffff), under, [0x8a5a34]]],
      rope: () => [[deck(0.2, 0.86, 0x9a6238), boards, [0xc99355, 0xb5803f, 0xd9a566]], [tint(cyl(0.13, 0.15, 1.6, 8), 0xffffff), posts, [0x8a5a34]], [tint(box(0.12, 0.12, 1.16, 0.05), 0xffffff), ropes, [0xf0dcae]]],
      ice: () => [[deck(0.5, 1.54, 0xffffff), boards, [0xaee6f8, 0xc9f1fc, 0x9adcf3]], [tint(cone(0.32, 2, 6), 0xffffff, M(0, 0, 0, 1, 1, 1, 0, Math.PI)), under, [0xc9f1fc, 0x9adcf3]]],
    };
    for (const [geo, at, colors] of rows[q.look]()) {
      const mesh = new THREE.InstancedMesh(geo, toy, at.length);
      at.forEach((_, i) => mesh.setColorAt(i, c.set(colors[i % colors.length]!)));
      mesh.castShadow = at !== boards;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      root.add(mesh);
      this.planks.push({ mesh, at, moves: q.bob > 0, drawn: false });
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
    for (const row of this.planks) {
      const { mesh, at } = row;
      if (row.drawn && !row.moves) continue;
      row.drawn = true;
      at.forEach((q, i) => {
        const p = T.pointAt(q.s, q.d);
        const tilt = Math.atan(T.bob(q.s + 0.5, tick).y - T.bob(q.s - 0.5, tick).y);
        mesh.setMatrixAt(i, M(p.x, p.y + q.y + T.bob(q.s, tick).y, p.z, q.w, 1, 1, p.yaw, -tilt - (row.moves ? 0 : Math.atan(T.roadY(q.s + 0.5) - T.roadY(q.s - 0.5)))));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Mặt đường nứt dần rồi sụp thành hố, sau đó lành lại. */
  private sink(a: Actor, q: Spot, p: { x: number; y: number; z: number }, near: number, loud: number, start: boolean): void {
    const m = a.mark!;
    if (m.name !== String(q.d)) {
      m.name = String(q.d);
      m.geometry.dispose();
      m.geometry = ribbon(this.T, q.s, q.d, a.h.len!, q.r, 0.05, true, true);
    }
    const mat = m.material as THREE.MeshBasicMaterial;
    m.visible = true;
    mat.map = a.holes![q.hot ? 1 : 0];
    mat.opacity = q.hot ? 1 : Math.min(1, q.warn * 1.6) * (0.75 + 0.25 * Math.sin(q.warn * q.warn * 40));
    if (!start) return;
    this.sound.rumble(loud * 0.8);
    this.fx.burst(v1.set(p.x, p.y + 0.3, p.z), DUST[a.h.look], 20, 8, 0.45);
    if (near < 25) this.shake = Math.max(this.shake, 0.3);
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
    if (look === 'gate') {
      const up = q.hot ? Math.min(1, q.k * 9, (1 - q.k) * 7) : 0;
      a.g.visible = up > 0;
      a.g.position.y = p.y - 2.7 * (1 - up);
      if (start) this.sound.shot(loud * 0.7);
      return;
    }
    if (look === 'log') {
      // Cây ở lề, nghiêng dần rồi đổ ngang nửa đường.
      const at = this.T.pointAt(q.s, q.side * (HALF_WIDTH + 2.6));
      const down = q.hot ? Math.min(1, q.k / 0.07) ** 2 : 0;
      const lean = q.hot ? 0.16 + down * (Math.PI / 2 - 0.18) : q.warn * q.warn * 0.16 + Math.sin(tick * 0.9) * 0.02 * q.warn;
      a.g.position.set(at.x, at.y + 0.35, at.z);
      a.g.rotation.set(0, p.yaw, -q.side * lean, 'YXZ');
      a.g.scale.setScalar(Math.max(0.01, Math.min(1, q.hot ? (1 - q.k) * 8 : q.warn * 5)));
      if (start) this.sound.rumble(loud);
      if (q.hot && q.k < 0.12) this.shake = Math.max(this.shake, near < 25 ? 0.4 : 0);
      return;
    }
    if (look === 'pylon') {
      a.g.visible = true;
      // Đế luôn thấy khi báo trước, cột chỉ phóng lên lúc bật.
      a.g.children[1]!.scale.y = q.hot ? Math.min(1, q.k * 12, (1 - q.k) * 8) : 0.02 + q.warn * 0.06;
      if (start) {
        this.sound.zap(loud * 0.7);
        this.fx.burst(v1.set(p.x, p.y + 0.6, p.z), DUST.pylon, 12, 8, 0.3);
      }
      return;
    }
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
      const t = T.twist(c.s);
      if (!ready && this.pop[i]! > 0.6 && on) {
        const mine = w.cars.find((q) => Math.hypot(q.x - me.x, q.z - me.z) < 1.5);
        if (Math.hypot(p.x - me.x, p.z - me.z) < 5) this.sound.treat(!mine?.slow);
        this.fx.stand(t);
        this.fx.burst(v1.set(p.x, p.y + 1.2, p.z), def.look === 'candy' ? 0xff7fd0 : def.look === 'crystal' ? 0x4de3f5 : 0xffd23f, 8, 7, 0.22);
        this.fx.stand(null);
      }
      this.pop[i] = ready ? Math.min(1, this.pop[i]! + dt * 4) : Math.max(0, on ? 0 : this.pop[i]! - dt * 3);
      const m = M(p.x, p.y + 1.35 + Math.sin(w.tick * 0.06 + i) * 0.15, p.z, Math.max(0.001, this.pop[i]! * 0.82), undefined, undefined, w.tick * 0.04 + i);
      if (t) bend(T, c.s, m);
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
      if (h.kind === 'stand' && Math.abs(c.d - q.d) > 2.4) return;
      if (h.wait && !q.warn) return;
      best = { text: h.hit === 'push' ? `${WARN[h.look]} sang ${q.side > 0 ? 'phải' : 'trái'}` : WARN[h.look], far };
    });
    return best;
  }

  /** Lời mách về thứ có lợi ngay chỗ này: luồng khí, dòng nước, đường mây. */
  tip(w: World, me: number): string {
    const T = this.T;
    const c = w.cars[me]!;
    if (c.cut > 0) return T.cuts[c.cut - 1]!.side ? T.id === 'dao' ? 'Đường đá nổi: hẹp nhưng ngắn hơn' : 'Đường đất: hẹp, chậm hơn nhưng ngắn hơn' : 'Đường mây không có rào, giữ xe ở giữa';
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
      const on = !z.when || z.when.includes(weatherAt(T, w.tick).i);
      if (!on) continue;
      if (z.way) return T.id === 'dao' ? 'Sàn đang đẩy ngược: đổi sang làn xanh' : 'Băng chuyền ngược: đổi sang làn xanh';
      if (z.kind === 'flow') return T.id === 'dao' ? 'Luồng trọng lực đang đẩy xe đi tới' : z.look === 'neon' ? 'Băng chuyền đang đẩy xe đi tới' : z.look === 'sand' ? 'Trượt cát: xe lao nhanh hơn' : 'Dòng nước đang đẩy xe đi tới';
      if (z.kind === 'pool') return 'Vũng nước: tay lái nhẹ, đừng bẻ gấp';
      if (z.kind === 'slick') return 'Lá khô trơn: giữ tay lái thẳng';
      if (z.kind === 'haunt') return 'Đường ma ám đang kéo xe, lái ngược lại';
      if (z.kind === 'ice') return 'Trên băng: giữ Shift để drift thì mới ôm được cua';
      if (z.look === 'web') return 'Mạng nhện dính bánh';
      if (z.kind === 'swirl') return T.id === 'dao' ? 'Xoáy trọng lực: thoát ra phía giữa đường' : 'Dòng xoáy: thoát ra phía giữa đường';
    }
    const fork = T.cuts.find((q) => q.side && T.along(q.from, c.s) > -8 && T.along(q.from, c.s) < 60);
    if (fork) return `Bám sát mép ${fork.side > 0 ? 'phải' : 'trái'} để vào đường tắt`;
    const [x, z] = windAt(T, weatherAt(T, w.tick));
    const push = x * Math.sin(c.yaw) + z * Math.cos(c.yaw);
    if (Math.hypot(x, z) > 0.4) return push > 0.35 ? 'Xuôi gió: xe chạy nhanh hơn' : push < -0.35 ? 'Ngược gió: xe chạy chậm hơn' : 'Gió ngang: lái bù về phía gió thổi tới';
    if (T.def.slope) {
      const rise = T.roadY(c.s + 6) - T.roadY(c.s - 2);
      if (rise > 0.75) return 'Dốc lên: giữ W để khỏi tụt tốc';
      if (rise < -0.75) return 'Đổ dốc: xe tự nhanh hơn';
    }
    return '';
  }
}
