import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MOODS } from '../../shared/net.ts';
import type { Cup, Mode, RoomInfo } from '../../shared/net.ts';
import { boxNear, loadOf } from '../../shared/haul.ts';
import { angle, BALL, BEE, BOLT, hookTarget, LIFE, QUAKE, retired, SHIELD, speedOf, timeUp, TRAP, TUNE, TURBO, WALL, WALL_HALF, type Thing, type World } from '../../shared/sim.ts';
import type { Track } from '../../shared/track.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import { CargoView } from './cargo.ts';
import { DRIVERS } from './drivers.ts';
import { Confetti, Fx } from './fx.ts';
import { isSad, outcome } from './music.ts';
import { ITEMS } from './items.ts';
import { Kart } from './kart.ts';
import { StartLights } from './lights.ts';
import type { Pose } from './link.ts';
import { Nature } from './nature.ts';
import { bend, Hold } from './twist.ts';
import type { Scenery } from './scenery.ts';
import { TEAM_COLORS } from './teams.ts';

export const SOLO_COLORS = [0xffc414, 0x18b7a6, 0xf0433a, 0x3e8bff, 0xff7fb0, 0x8b5cf0, 0xff8a1f, 0x62c93a];
export const colorOf = (room: RoomInfo, i: number): number => (room.mode === 'solo' ? SOLO_COLORS[room.seats[i]!.slot]! : TEAM_COLORS[room.seats[i]!.team]!);

/** Mốc của màn xuất phát, giây tính từ đầu trận; đếm 3-2-1 bắt đầu ở giây 4,5. */
export const INTRO = { grid: 1.9, mine: 4.1, turn: 4.9, end: 6 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (v: number): number => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

interface Rig {
  kart: Kart;
  /** Giữ xe đúng mặt đường khi đường nghiêng. */
  hold: Hold;
  rope: THREE.Mesh;
  tip: THREE.Mesh;
  label: THREE.Sprite | null;
  color: number;
  bumpAt: number;
  hop: number;
  hopV: number;
  drift: number;
  dead: number;
  pitch: number;
  hook: number;
  bubble: THREE.Mesh;
  usedAt: number;
  item: number;
  spin: number;
  size: number;
  /** Lực va vừa nhận, tắt sau một khung hình. */
  hit: number;
  /** Biểu cảm đang hiện trên đầu và đã hiện bao nhiêu giây. */
  face: THREE.Sprite;
  mood: number;
  moodAge: number;
}
interface Block {
  g: THREE.Group;
  hold: Hold;
  kind: number;
  born: number;
  at: THREE.Vector3;
}
interface Ring {
  mesh: THREE.Mesh;
  age: number;
}

function label(text: string, color: number): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.font = '800 34px system-ui, sans-serif';
  const w = Math.min(248, c.measureText(text).width + 34);
  c.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  c.beginPath();
  c.roundRect(128 - w / 2, 6, w, 52, 26);
  c.fill();
  c.fillStyle = '#17212e';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 128, 33, 230);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: true, transparent: true }));
  s.scale.set(2.6, 0.65, 1);
  return s;
}

/** Biểu cảm hiện chừng này giây. */
const MOOD_S = 2.6;
function faceMap(face: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fff';
  c.strokeStyle = '#17324a';
  c.lineWidth = 6;
  c.beginPath();
  c.arc(64, 64, 58, 0, 7);
  c.fill();
  c.stroke();
  c.font = '76px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(face, 64, 70);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const move = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);

function questionMark(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, '#ffd23f');
  g.addColorStop(1, '#ff8a3d');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  c.strokeStyle = '#fff6dc';
  c.lineWidth = 14;
  c.strokeRect(7, 7, 114, 114);
  c.fillStyle = '#fff';
  c.strokeStyle = '#17324a';
  c.lineWidth = 10;
  c.lineJoin = 'round';
  c.font = '900 92px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.strokeText('?', 64, 69);
  c.fillText('?', 64, 69);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c3 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const turn = new THREE.Quaternion();

/** Vẽ một trận: xe, dây móc, gờ chắn, khói bụi, camera. */
export class RaceView {
  readonly fx: Fx;
  private rigs: Rig[] = [];
  private readonly blocks = new Map<number, Block>();
  private readonly scene: THREE.Scene;
  private scenery!: Scenery;
  private T!: Track;
  nature!: Nature;
  readonly cargo: CargoView;
  /** Các hộp đồ, bỏ quà riêng của bản đồ. */
  private spots: { s: number; d: number; id: number }[] = [];
  private readonly sound: Sound;
  private readonly aim: THREE.Mesh;
  private boxes!: THREE.InstancedMesh;
  private readonly boxLook: THREE.MeshStandardMaterial;
  private popped: number[] = [];
  private readonly rings: Ring[];
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  private readonly glass = new THREE.MeshPhysicalMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.34, roughness: 0.08, clearcoat: 1, emissive: 0x3ac4ff, emissiveIntensity: 0.35, depthWrite: false });
  private readonly ball = new THREE.SphereGeometry(1.75, 24, 16);
  private readonly faces = MOODS.map((m) => faceMap(m.face));
  private warned = -99;
  /** Chớp sáng của sấm, 0..1. */
  flash = 0;
  private camYaw = 0;
  private camY = 0;
  private shake = 0;
  private time = 0;
  /** Mặt đường dưới từng xe; null là nằm ngang. */
  private lean: (number[] | null)[] = [];
  private fov = 62;
  /** Camera lùi thêm chừng này mét khi đang chở hàng, để thùng hàng không che đường. */
  private back = 0;
  private fresh = true;
  private key = '';
  private mode: Mode = 'solo';
  private cup: Cup | null = null;
  /** 0: camera sau xe; 1: đã vòng ra trước mặt để xem ăn mừng. */
  private front = 0;
  private readonly papers: Confetti;
  private readonly lights: StartLights;
  /** Đã qua lúc GO chưa, để bung hiệu ứng đúng một lần. */
  private went = true;

  constructor(scene: THREE.Scene, sound: Sound) {
    this.scene = scene;
    this.sound = sound;
    this.fx = new Fx(scene);
    this.cargo = new CargoView(this.fx, sound);
    scene.add(this.cargo.root);
    this.papers = new Confetti(scene);
    this.lights = new StartLights(scene);
    this.aim = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 10, 36), new THREE.MeshBasicMaterial({ color: 0x4dfcd6, depthTest: false, transparent: true }));
    this.aim.renderOrder = 5;
    this.aim.visible = false;
    const face = questionMark();
    this.boxLook = new THREE.MeshStandardMaterial({ map: face, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.5, roughness: 0.4 });
    this.rings = Array.from({ length: 6 }, () => {
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, age: 9 };
    });
    scene.add(this.aim);
  }

  /** Đổi sang bản đồ khác. */
  place(scenery: Scenery): void {
    const T = scenery.T;
    this.scenery = scenery;
    this.T = T;
    this.nature = new Nature(T, scenery.root, this.fx, this.sound);
    this.nature.rest();
    this.lights.place(T);
    this.spots = T.crates.flatMap((c, id) => (c.treat ? [] : [{ s: c.s, d: c.d, id }]));
    this.popped = this.spots.map(() => 1);
    this.boxes = new THREE.InstancedMesh(new RoundedBoxGeometry(1.8, 1.8, 1.8, 3, 0.22), this.boxLook, this.spots.length);
    this.boxes.castShadow = true;
    this.boxes.frustumCulled = false;
    this.boxes.visible = false;
    scenery.root.add(this.boxes);
    this.fx.clear();
  }

  /** Dựng lại xe khi danh sách người đua đổi. */
  setup(room: RoomInfo, world: World): void {
    const key = JSON.stringify([room.mode, room.you, room.seats.map((s) => [s.name, s.driver, s.kart, s.gear, s.kit])]);
    this.fresh = true;
    this.mode = room.mode;
    this.cup = room.cup;
    this.front = 0;
    this.went = world.tick >= world.go;
    this.fx.clear();
    this.cargo.reset();
    for (const q of this.blocks.values()) this.scene.remove(q.hold);
    this.blocks.clear();
    if (key === this.key) {
      for (const r of this.rigs) Object.assign(r, { bumpAt: world.tick, hop: 0, hopV: 0, drift: 0, dead: 0, hook: 0, usedAt: world.tick, item: 0, spin: 0, moodAge: 9 });
      this.show(true);
      return;
    }
    this.clear();
    this.key = key;
    this.rigs = room.seats.map((seat, i) => {
      const color = colorOf(room, i);
      const kart = new Kart(seat, color, seat.slot + 1);
      const mat = new THREE.MeshPhysicalMaterial({ color: DRIVERS[seat.driver].rope, roughness: 0.35, clearcoat: 0.6 });
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 8), mat);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat);
      rope.visible = tip.visible = false;
      const tag = i === room.you ? null : label(seat.name, color);
      if (tag) {
        tag.position.y = 3.2;
        kart.root.add(tag);
      }
      const bubble = new THREE.Mesh(this.ball, this.glass);
      bubble.position.y = 0.95;
      bubble.visible = false;
      kart.root.add(bubble);
      const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.faces[0]!, transparent: true }));
      face.visible = false;
      kart.root.add(face);
      const hold = new Hold();
      hold.add(kart.root);
      this.scene.add(hold, rope, tip);
      return { kart, hold, rope, tip, label: tag, color, bumpAt: world.tick, hop: 0, hopV: 0, drift: 0, dead: 0, pitch: 0, hook: 0, bubble, usedAt: world.tick, item: 0, spin: 0, size: 1, hit: 0, face, mood: 0, moodAge: 9 };
    });
    this.show(true);
  }

  /** Hiện biểu cảm trên đầu một xe. */
  mood(i: number, n: number): void {
    const r = this.rigs[i];
    const map = this.faces[n];
    if (!r || !map) return;
    r.face.material.map = map;
    r.mood = n;
    r.moodAge = 0;
  }

  /** Chuyển camera sang xe khác: nhảy thẳng tới, không lướt qua. */
  cut(): void {
    this.fresh = true;
    this.front = 0;
  }

  show(on: boolean): void {
    for (const r of this.rigs) {
      r.kart.root.visible = on;
      if (!on) r.rope.visible = r.tip.visible = false;
    }
    for (const q of this.blocks.values()) q.g.visible = on;
    this.boxes.visible = on;
    this.lights.root.visible = on && !this.T.field;
    this.cargo.root.visible = on;
    if (!on) this.nature.rest();
    if (!on) this.papers.update(0, null);
    if (!on) for (const q of this.rings) q.mesh.visible = false;
    if (!on) this.aim.visible = false;
    if (!on) this.scene.environmentRotation.set(0, 0, 0);
  }

  private clear(): void {
    for (const r of this.rigs) {
      this.scene.remove(r.hold, r.rope, r.tip);
      r.bubble.removeFromParent();
      r.kart.dispose();
      r.label?.material.map?.dispose();
      r.face.material.dispose();
    }
    this.rigs = [];
  }

  /** k: 0..1, đã đi được bao nhiêu phần từ tick trước tới tick này. */
  update(w: World, k: number, poses: Pose[], me: number, dt: number, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight): void {
    const late = timeUp(w);
    const clock = (w.tick - 1 + k) / 60;
    const wait = w.tick < w.go;
    const go = !wait && !this.went;
    this.went = !wait;
    this.lights.update(w, k);
    this.lean = poses.map((p, i) => (p && w.cars[i]!.cut <= 0 ? this.T.twist(this.T.locate(p.x, p.z, w.cars[i]!.s).s) : null));
    w.cars.forEach((c, i) => {
      const r = this.rigs[i];
      const p = poses[i];
      if (!r || !p) return;
      r.hold.follow(this.lean[i]!);
      this.fx.stand(this.lean[i]!);
      const speed = speedOf(c);
      const near = Math.hypot(p.x - poses[me]!.x, p.z - poses[me]!.z);
      const root = r.kart.root;
      root.visible = !c.dead;
      if (r.label) r.label.visible = near > 7;
      if (c.dead && !r.dead) {
        this.fx.burst(a.set(p.x, p.y, p.z), 0x8fe0ff, 16, 9, 0.5);
        // Bị loại: nổ bụp một đám khói vàng đỏ.
        if (c.out) for (const q of [0xffc414, 0xff5a36, 0xffffff]) this.fx.burst(a.set(p.x, p.y + 1, p.z), q, 14, 12, 0.6);
        if (near < 40) this.sound.splash();
      }
      r.dead = c.dead;

      // Nhảy nhẹ khi vào drift, nảy khi va.
      if (c.drift && !r.drift) r.hopV = 2.6;
      if (r.drift && !c.drift && c.mini > 0.3 && i === me) this.sound.whoosh();
      r.drift = c.drift;
      if (c.bumpAt > r.bumpAt) {
        const late = w.tick - c.bumpAt < 12;
        r.bumpAt = c.bumpAt + 10;
        if (late) {
          r.hit = Math.min(1, c.bump / 9);
          r.hopV = Math.min(4, 1 + c.bump * 0.2);
          if (c.bump > 3) this.fx.burst(a.set(p.x, p.y + 0.7, p.z), c.bump > 12 ? 0xc98a55 : 0xffe07a, c.bump > 12 ? 14 : 6, 6, 0.28);
          if (i === me) this.shake = Math.min(1, this.shake + c.bump * 0.05);
          if (near < 30) this.sound.bump(Math.min(1, c.bump / 12) * (1 - near / 34));
        }
      }
      r.hopV -= 22 * dt;
      r.hop = Math.max(0, r.hop + r.hopV * dt);
      if (!r.hop) r.hopV = Math.max(0, r.hopV);

      root.position.set(p.x, p.y + r.hop, p.z);
      const q = c.cut > 0 ? this.T.cuts[c.cut - 1]! : null;
      const at = q ? (c.s - q.from) / (q.to - q.from) : 0;
      const slope = c.ground && q ? Math.atan((q.at(Math.min(1, at + 1 / q.len)).y - q.at(Math.max(0, at - 1 / q.len)).y) / 2) : c.ground ? Math.atan((this.T.roadY(c.s + 1) - this.T.roadY(c.s - 1)) / 2) : Math.atan2(c.vy, 34);
      r.pitch += (slope - r.pitch) * Math.min(1, dt * 14);
      // Trúng đòn: xe quay hai vòng rồi dừng đúng hướng cũ.
      if (c.spin && !r.spin && near < 60) this.sound.spin(i === me ? 1 : 0.5 * (1 - near / 60));
      r.spin = c.spin;
      const left = c.spin / TUNE.spin;
      root.rotation.set(-r.pitch, p.yaw + left * left * Math.PI * 4, 0, 'YXZ');
      r.size += ((c.slow ? 0.68 : 1) - r.size) * Math.min(1, dt * 9);
      root.scale.setScalar(r.size);
      this.items(w, r, i, me, p, near);
      const push = c.boosting > 0 || c.mini > 0;
      const end = c.done || (late && !retired(c)) ? outcome(w, this.mode, i, this.cup) : null;
      r.moodAge += dt;
      const mood = r.moodAge < MOOD_S ? r.mood : -1;
      r.face.visible = mood >= 0;
      if (mood >= 0) {
        // Bật ra, đứng yên rồi thu lại; xe ở xa thì to hơn để vẫn đọc được.
        const pop = Math.min(1, r.moodAge * 7) * Math.min(1, (MOOD_S - r.moodAge) * 6);
        r.face.scale.setScalar((i === me ? 0.9 : 1.5 + Math.min(near, 40) * 0.05) * pop);
        // Của mình thì nằm cạnh đầu, khỏi che đường phía trước.
        if (i === me) r.face.position.set(1.45, 1.9, 0);
        else r.face.position.set(0, 4.5 + Math.min(near, 40) * 0.02, 0);
      }
      const sad = end ? isSad(end) : mood === 1;
      r.kart.update(dt, { steer: c.st, speed, drift: c.drift, boost: push, bump: Math.max(r.hit, c.spin ? 1 : 0, mood === 2 ? 0.6 : 0), cheer: end ? !sad : mood === 0 || mood === 3 || (wait && clock < INTRO.turn + 0.4 && (i === me || (i + Math.floor(clock * 1.4)) % 3 === 0)), sad, cup: end === 'win' });
      if (i === me) {
        this.papers.update(dt, end === 'win' ? root.position : null);
        this.tip(this.papers.mesh, i);
      }
      r.hit = 0;

      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const back = (side: number, up: number, len: number): THREE.Vector3 => a.set(p.x - fx * len - fz * side, p.y + up, p.z - fz * len + fx * side);
      if (near < 90 && !c.dead) {
        if (push) {
          for (const s of [-0.26, 0.26]) {
            if (Math.random() > dt * 55 || c.spin) continue;
            // Lửa ngắn bám theo xe, thu nhỏ dần.
            const q = 0.82 + Math.random() * 0.1;
            this.fx.puff(back(s, 0.5, 1.35), b.set(c.vx * q, 0.3 + Math.random(), c.vz * q), [0xffd23f, 0xff8a1f, 0xfff3c0][Math.floor(Math.random() * 3)]!, 0.27, 0.2 + Math.random() * 0.1, -0.35);
          }
        }
        // Nổ máy theo nhịp đếm; GO thì phụt hơi Flux.
        if (wait && clock > INTRO.mine && Math.random() < dt * 14) this.fx.puff(back(0.26 * Math.sign(Math.random() - 0.5), 0.5, 1.35), b.set(-fx * 1.5, 0.9, -fz * 1.5), 0xffffff, 0.16, 0.45);
        if (go) for (let n = 0; n < 12; n++) this.fx.puff(back((Math.random() - 0.5) * 1.2, 0.35, 1.3), b.set(-fx * 7 * Math.random() + Math.random() * 3 - 1.5, 1 + Math.random() * 2, -fz * 7 * Math.random() + Math.random() * 3 - 1.5), n % 3 ? 0x4dfcd6 : 0xffffff, 0.32, 0.45);
        if (c.drift && c.ground) {
          const hot = c.driftT > 1.5 ? 0xff7f3a : c.driftT > 0.7 ? 0x4dfcd6 : 0xffffff;
          for (const s of [-0.85, 0.85]) {
            if (Math.random() < dt * 45) this.fx.puff(back(s, 0.2, 1), b.set(c.vx * 0.2, 1.2, c.vz * 0.2), hot, 0.26, 0.45);
            const q = back(s, 0, 0.85);
            this.fx.mark(q.x, p.y, q.z, Math.atan2(c.vx, c.vz));
          }
        } else if (c.ground && speed > 8 && Math.random() < dt * 9) this.fx.puff(back(0.8 * Math.sign(Math.random() - 0.5), 0.15, 1), b.set(0, 0.8, 0), 0xf4e6c4, 0.16, 0.4);
      }
      this.rope(w, r, i, poses, near);
    });
    this.fx.stand(null);
    this.nature.update(w, w.tick - 1 + k, poses[me]!, dt);
    this.flash = Math.max(this.flash, this.nature.flash);
    this.shake = Math.max(this.shake, this.nature.shake);
    this.things(w, me, poses, dt);
    this.crates(w);
    this.cargo.update(w, poses, me, dt);
    this.pulse(dt);
    this.target(w, me, poses, dt);
    this.fx.update(dt);
    // Về đích rồi thì hộp quà chỉ còn chắn camera.
    const over = late || w.cars[me]!.done > 0;
    this.boxes.visible = !over;
    this.front = over ? Math.min(1, this.front + dt / 1.5) : 0;
    if (go) {
      this.shake = Math.max(this.shake, 0.55);
      this.fov += 13;
    }
    this.camera(w, poses[me]!, me, dt, camera);
    const p = this.intro(w, clock, poses[me]!, me, camera);
    sun.target.position.set(p.x, p.y, p.z);
    a.set(22, 42, 16);
    const lean = this.lean[me];
    if (lean) {
      // Cả camera lẫn nắng cùng nghiêng theo mặt đường, nên trái phải và ánh sáng quanh xe vẫn như trên đất bằng.
      m4.fromArray(lean);
      turn.setFromRotationMatrix(m4);
      camera.position.applyMatrix4(m4);
      camera.quaternion.premultiply(turn);
      sun.target.position.applyMatrix4(m4);
      a.applyQuaternion(turn);
      this.scene.environmentRotation.setFromQuaternion(turn);
    } else this.scene.environmentRotation.set(0, 0, 0);
    sun.position.copy(sun.target.position).add(a);
    sun.target.updateMatrixWorld();
    this.fresh = false;
  }

  /** Đặt nghiêng theo mặt đường dưới xe i một vật vừa được đặt như trên đường phẳng. */
  private tip(o: THREE.Object3D, i: number): void {
    o.quaternion.identity();
    const t = this.lean[i];
    if (!t) return;
    m4.fromArray(t);
    o.position.applyMatrix4(m4);
    o.quaternion.setFromRotationMatrix(m4);
  }

  private rope(w: World, r: Rig, i: number, poses: Pose[], near: number): void {
    const c = w.cars[i]!;
    r.rope.visible = r.tip.visible = c.hook > 0 && !c.dead;
    if (c.hook && !r.hook && near < 45) this.sound.hook(1 - near / 50);
    r.hook = c.hook;
    if (!r.rope.visible) return;
    r.kart.root.updateMatrixWorld(true);
    r.kart.muzzle(a);
    if (c.hook === 1) this.scenery.rings[c.hookId]!.getWorldPosition(b);
    else {
      const o = poses[c.hookId]!;
      b.set(o.x - Math.sin(o.yaw) * 1.1, o.y + 0.8, o.z - Math.cos(o.yaw) * 1.1);
      const t = this.lean[c.hookId];
      if (t) b.applyMatrix4(m4.fromArray(t));
    }
    // Dây phóng ra trong 0,1 giây đầu.
    b.lerpVectors(a, b, Math.min(1, 0.15 + c.hookT / 0.1));
    r.tip.position.copy(b);
    const len = c3.copy(b).sub(a).length();
    r.rope.position.copy(a).addScaledVector(c3, 0.5);
    r.rope.scale.y = len;
    r.rope.quaternion.setFromUnitVectors(UP, c3.normalize());
  }

  /** Khiên, và hiệu ứng lúc vừa nhặt hay vừa dùng đồ. */
  private items(w: World, r: Rig, i: number, me: number, p: Pose, near: number): void {
    const c = w.cars[i]!;
    const loud = i === me ? 1 : Math.max(0, 0.6 - near / 60);
    if (r.bubble.visible && !c.shield && c.safe) {
      this.fx.burst(a.set(p.x, p.y + 1, p.z), 0x8fe6ff, 14, 7, 0.3);
      this.sound.drop();
    }
    r.bubble.visible = c.shield > 0 && (c.shield > 60 || c.shield % 12 > 5);
    r.bubble.scale.setScalar(1 + Math.sin(w.tick * 0.12) * 0.03);
    if (c.item && !r.item && i === me) this.sound.pickup();
    r.item = c.item;
    if (c.usedAt <= r.usedAt) return;
    r.usedAt = c.usedAt;
    if (w.tick - c.usedAt > 20 || !ITEMS[c.used]) return;
    switch (c.used) {
      case TURBO:
        if (loud) this.sound.whoosh();
        break;
      case SHIELD:
        if (loud) this.sound.shield();
        break;
      case QUAKE: {
        const q = this.rings.reduce((x, y) => (y.age > x.age ? y : x));
        q.age = 0;
        q.mesh.position.set(p.x, p.y + 0.25, p.z);
        this.tip(q.mesh, i);
        this.fx.burst(a.set(p.x, p.y + 0.2, p.z), 0xe2c08a, 18, 9, 0.5);
        this.sound.rumble(loud);
        r.hopV = 5;
        if (near < 25) this.shake = Math.min(1, this.shake + 0.6);
        break;
      }
      case BOLT:
        this.flash = 1;
        this.sound.thunder();
        w.cars.forEach((o, n) => {
          this.fx.stand(this.lean[n]!);
          if (o.slow) this.fx.burst(a.set(o.x, o.y + 1, o.z), 0xffe03a, 10, 7, 0.3);
        });
        this.fx.stand(this.lean[i]!);
        break;
      default:
        this.sound.shot(loud);
    }
  }

  private crates(w: World): void {
    this.spots.forEach((q, i) => {
      const ready = w.tick >= w.crates[q.id]!;
      const p = this.T.pointAt(q.s, q.d);
      this.fx.stand(this.T.twist(q.s));
      if (!ready && this.popped[i]! > 0.5) this.fx.burst(a.set(p.x, p.y + 1.2, p.z), 0xffd23f, 9, 7, 0.26);
      // Hộp hiện lại thì phồng dần lên.
      this.popped[i] = ready ? Math.min(1, this.popped[i]! + 0.06) : 0;
      m4.compose(a.set(p.x, p.y + 1.4 + Math.sin(w.tick * 0.06 + i) * 0.14, p.z), turn.setFromAxisAngle(UP, w.tick * 0.025 + i), b.setScalar(Math.max(0.001, this.popped[i]!)));
      bend(this.T, q.s, m4);
      this.boxes.setMatrixAt(i, m4);
    });
    this.fx.stand(null);
    this.boxes.instanceMatrix.needsUpdate = true;
  }

  private pulse(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 2.2);
    for (const q of this.rings) {
      q.age += dt;
      const k = q.age / 0.45;
      q.mesh.visible = k < 1;
      q.mesh.scale.setScalar(1 + TUNE.quakeRange * Math.min(1, k) ** 0.6);
      (q.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
  }

  private build(q: Thing): THREE.Group {
    const g = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    if (q.kind === WALL) {
      for (let i = 0; i < 5; i++) {
        const h = 1.35 + ((i * 7) % 5) * 0.13;
        const x = (i - 2) * (WALL_HALF * 0.4);
        const m = new THREE.Matrix4().makeRotationY((((i * 13) % 7) - 3) * 0.05).setPosition(x, h / 2, 0);
        parts.push(tint(new RoundedBoxGeometry(1.12, h, 1.5, 3, 0.16), i % 2 ? 0xb97a48 : 0xc98a55, m));
        parts.push(tint(new RoundedBoxGeometry(1.2, 0.3, 1.58, 3, 0.12), this.rigs[q.slot]?.color ?? 0x7ed04b, m.clone().setPosition(x, h, 0)));
      }
    } else if (q.kind === TRAP) {
      for (const [x, z, s] of [[0, 0, 1.15], [0.85, 0.35, 0.7], [-0.8, 0.3, 0.75], [0.25, -0.75, 0.65], [-0.45, -0.65, 0.5]] as const) {
        parts.push(tint(new THREE.SphereGeometry(s, 20, 10), 0x8b5cf0, new THREE.Matrix4().makeScale(1, 0.16, 1).setPosition(x, 0.05, z)));
      }
      parts.push(tint(new THREE.SphereGeometry(0.2, 10, 8), 0xd9c8ff, move(0.3, 0.24, 0.2)), tint(new THREE.SphereGeometry(0.13, 10, 8), 0xd9c8ff, move(-0.4, 0.2, -0.1)));
    } else if (q.kind === BALL) {
      parts.push(tint(new THREE.SphereGeometry(0.85, 24, 16), 0xff5a5a), tint(new THREE.CylinderGeometry(0.87, 0.87, 0.42, 24, 1, true), 0xffffff));
    } else {
      parts.push(tint(new THREE.SphereGeometry(0.62, 20, 14), 0xffc414, new THREE.Matrix4().makeScale(1, 0.95, 1.35)));
      for (const z of [-0.35, 0.12]) parts.push(tint(new THREE.TorusGeometry(0.6, 0.09, 8, 24), 0x2b2430, move(0, 0, z)));
      for (const x of [-0.24, 0.24]) {
        parts.push(tint(new THREE.SphereGeometry(0.2, 12, 10), 0xffffff, move(x, 0.18, 0.66)), tint(new THREE.SphereGeometry(0.1, 10, 8), 0x17212e, move(x, 0.2, 0.83)));
        parts.push(tint(new THREE.SphereGeometry(0.42, 14, 10), 0xdff6ff, new THREE.Matrix4().makeRotationZ(x * 3).multiply(new THREE.Matrix4().makeScale(1.3, 0.12, 0.7)).setPosition(x * 3, 0.62, -0.1)));
      }
    }
    const mesh = new THREE.Mesh(merge(parts), this.solid);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return g;
  }

  private things(w: World, me: number, poses: Pose[], dt: number): void {
    const live = new Set<number>();
    for (const q of w.things) {
      live.add(q.id);
      const flies = q.kind === BALL || q.kind === BEE;
      const p = this.T.pointAt(q.s, q.d);
      const t = this.T.twist(q.s);
      this.fx.stand(t);
      let e = this.blocks.get(q.id);
      if (!e) {
        e = { g: this.build(q), hold: new Hold(), kind: q.kind, born: q.born, at: new THREE.Vector3(p.x, p.y, p.z) };
        e.g.position.copy(e.at);
        e.g.rotation.y = p.yaw;
        e.hold.add(e.g);
        this.scene.add(e.hold);
        this.blocks.set(q.id, e);
        if (q.kind === WALL) {
          this.fx.burst(e.at, 0xe2c08a, 14, 6, 0.5);
          this.sound.rumble(Math.max(0, 1 - Math.hypot(p.x - poses[me]!.x, p.z - poses[me]!.z) / 60));
        }
      }
      e.born = q.born;
      e.hold.follow(t);
      const age = w.tick - q.born;
      const end = Math.min(1, (LIFE[q.kind]! - age) / 25);
      if (flies) {
        const y = p.y + 0.95 + (q.kind === BALL ? Math.abs(Math.sin(age * 0.16)) * 0.7 : Math.sin(age * 0.2) * 0.2);
        // Vị trí tính theo tick; kéo mượt theo khung hình.
        const k = 1 - Math.exp(-dt * 60);
        e.at.set(p.x, y, p.z);
        if (e.g.position.distanceToSquared(e.at) > 60) e.g.position.copy(e.at);
        else e.g.position.lerp(e.at, k);
        e.g.rotation.y = p.yaw;
        if (q.kind === BALL) e.g.children[0]!.rotation.x += dt * 16;
        else e.g.children[0]!.rotation.z = Math.sin(age * 0.5) * 0.12;
        e.g.scale.setScalar(Math.max(0.01, Math.min(1, age / 6, end)));
        if (Math.random() < dt * 30) this.fx.puff(b.copy(e.g.position), c3.set(0, 0.6, 0), q.kind === BALL ? 0xffc9c9 : 0xffe07a, 0.18, 0.3);
      } else if (q.kind === TRAP) e.g.scale.setScalar(Math.max(0.01, Math.min(1, age / 10, end)));
      else {
        const up = Math.min(1, age / 11);
        const k = Math.max(0.01, Math.min(1 - (1 - up) ** 2 + Math.sin(up * Math.PI) * 0.25, end));
        e.g.position.y = e.at.y - (1 - k) * 1.9;
      }
      if (q.kind === BEE && q.aim === me && q.team !== w.cars[me]!.team && w.tick - this.warned > 28) {
        this.warned = w.tick;
        this.sound.alarm();
      }
    }
    if (this.warned > w.tick) this.warned = -99;
    for (const [id, e] of this.blocks) {
      if (live.has(id)) continue;
      this.fx.stand(e.hold.matrix.toArray());
      const color = { [WALL]: 0xc98a55, [TRAP]: 0x8b5cf0, [BALL]: 0xff5a5a, [BEE]: 0xffc414 }[e.kind]!;
      if (w.tick - e.born < LIFE[e.kind]! - 3) this.fx.burst(b.copy(e.g.position).setY(e.at.y + 0.8), color, e.kind === WALL ? 18 : 10, 8, e.kind === WALL ? 0.45 : 0.3);
      this.scene.remove(e.hold);
      (e.g.children[0] as THREE.Mesh).geometry.dispose();
      this.blocks.delete(id);
    }
    this.fx.stand(null);
  }

  /** Vòng ngắm quanh thứ sắp móc được. */
  private target(w: World, me: number, poses: Pose[], dt: number): void {
    const c = w.cars[me]!;
    // Kiện hàng sẽ móc được thì khoanh vòng to quanh nó.
    const id = c.hook ? -1 : boxNear(w, me);
    const box = id < 0 || w.tick < w.go ? undefined : w.haul?.boxes[id];
    if (box) {
      this.aim.visible = true;
      this.aim.position.set(box.x, box.kind ? 1.3 : 1, box.z);
      this.aim.scale.setScalar((box.kind ? 1.5 : 1.2) * (1 + Math.sin(w.tick * 0.2) * 0.08));
      return;
    }
    const t = c.hook || w.tick < w.go ? null : hookTarget(w, me);
    this.aim.visible = !!t;
    if (!t) return;
    if (t.hook === 1) this.scenery.rings[t.id]!.getWorldPosition(this.aim.position);
    else {
      const o = poses[t.id]!;
      this.aim.position.set(o.x, o.y + 1, o.z);
      this.tip(this.aim, t.id);
    }
    this.aim.scale.setScalar((t.hook === 1 ? 1 : 1.1) * (1 + Math.sin(w.tick * 0.2) * 0.08));
    void dt;
  }

  private camera(w: World, p: Pose, me: number, dt: number, camera: THREE.PerspectiveCamera): void {
    const c = w.cars[me]!;
    const v = Math.hypot(c.vx, c.vz);
    let want = p.yaw;
    if (v > 6 && speedOf(c) > 0) want += angle(Math.atan2(c.vx, c.vz) - p.yaw) * 0.55;
    if (this.fresh) {
      this.camYaw = want;
      this.camY = p.y;
    }
    this.camYaw += angle(want - this.camYaw) * (1 - Math.exp(-dt * 13));
    if (!c.dead) this.camY += (p.y - this.camY) * (1 - Math.exp(-dt * 9));
    const push = c.boosting || c.mini > 0;
    this.fov += (60 + Math.min(1, v / 40) * 12 + (push ? 9 : 0) - this.fov) * (1 - Math.exp(-dt * 5));
    // Màn dọc hẹp ngang nên nới góc nhìn.
    const fov = this.fov * (camera.aspect < 1 ? 1.22 : 1);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    this.shake = Math.max(0, this.shake - dt * 2.4);
    // Rung bằng sóng chứ không ngẫu nhiên từng khung, để màn 144 Hz không bị nhiễu.
    this.time += dt;
    const j = this.shake * this.shake * 0.22;
    const q = this.time;
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    this.back += ((loadOf(w, me) ? 2 : 0) - this.back) * (1 - Math.exp(-dt * 4));
    const away = 6.6 + this.back;
    camera.position.set(p.x - fx * away + Math.sin(q * 61) * j, this.camY + 3.5 + this.back * 0.5 + Math.sin(q * 73 + 1) * j, p.z - fz * away + Math.sin(q * 67 + 2) * j);
    camera.lookAt(p.x + fx * 4, this.camY + 1.25, p.z + fz * 4);
    if (!this.front) return;
    // Về đích: vòng ra trước mặt nhân vật, chừa chỗ cho bảng kết quả (bên trái, màn dọc thì bên dưới).
    const e = this.front * this.front * (3 - 2 * this.front);
    const tall = camera.aspect < 1;
    const yaw = this.camYaw - 2.75 * e;
    const [sx, sz] = [Math.sin(yaw), Math.cos(yaw)];
    const far = 6.6 + ((tall ? 9 : 5.8) - 6.6) * e;
    const side = tall ? 0 : 1.9 * e;
    // Bên trái của hướng nhìn là (cos, -sin).
    const [ox, oz] = [p.x + sz * side, p.z - sx * side];
    const ahead = 4 * (1 - e);
    camera.position.set(ox - sx * far, this.camY + 3.5 - 1.4 * e, oz - sz * far);
    camera.lookAt(ox + sx * ahead, this.camY + 1.25 - (tall ? 2.2 : 0) * e, oz + sz * ahead);
  }

  /** Màn xuất phát: lướt qua chỗ đáng xem nhất, đi dọc dàn xe, xem mặt nhân vật mình rồi vòng ra sau xe. Trả về chỗ cần nắng và bóng đổ. */
  private intro(w: World, t: number, p: Pose, me: number, camera: THREE.PerspectiveCamera): { x: number; y: number; z: number } {
    if (t >= INTRO.end || calm.matches) return p;
    const T = this.T;
    if (T.field && t < INTRO.mine) {
      // Sân mở: bay từ trên cao xuống dải hàng ở giữa, rồi lướt về phía xe mình.
      const e = ease(t / INTRO.mine);
      const side = Math.sign(p.x) || -1;
      camera.position.set(-side * (62 - 74 * e), 34 - 26 * e, 46 - 34 * e);
      camera.lookAt(p.x * e * 0.9, 1.5, 0);
      return { x: p.x * e * 0.9, y: 0, z: 0 };
    }
    if (t < INTRO.grid) {
      const mark = T.shifts[0]?.s ?? T.gaps[0]?.from ?? T.hazards[0]?.s ?? T.length * 0.4;
      const s = mark - 88 + 56 * (t / INTRO.grid);
      const at = T.pointAt(T.wrap(s));
      const to = T.pointAt(T.wrap(s + 34));
      // Bản đồ có cổng hoa thì bay thấp để chui qua cổng.
      camera.position.set(at.x, at.y + (T.def.gates ? 4 : 10 - 3 * (t / INTRO.grid)), at.z);
      camera.lookAt(to.x, to.y + 1.5, to.z);
      return to;
    }
    if (t < INTRO.mine) {
      // Lùi giữa hai hàng xe, từ xe cuối lên vạch xuất phát.
      const from = -3 - (w.cars.length - 1) * 4.2;
      const s = from + (2.6 - from) * ease((t - INTRO.grid) / (INTRO.mine - INTRO.grid));
      const at = T.pointAt(T.wrap(s));
      const to = T.pointAt(T.wrap(s - 8));
      camera.position.set(at.x, at.y + 2.2, at.z);
      camera.lookAt(to.x, to.y + 1.1, to.z);
      return to;
    }
    const e = 1 - ease((t - INTRO.turn) / (INTRO.end - INTRO.turn));
    const mid = T.pointAt(w.cars[me]!.s);
    const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    // Vòng ở phía giữa đường để không chạm rào.
    const side = (mid.z - p.z) * sin - (mid.x - p.x) * cos < 0 ? -1 : 1;
    const yaw = p.yaw + side * 2.7 * e;
    const far = 6.6 - (camera.aspect < 1 ? 0.6 : 1.9) * e;
    const ahead = 4 * (1 - e);
    camera.position.set(p.x - Math.sin(yaw) * far, p.y + 3.5 - 1.6 * e, p.z - Math.cos(yaw) * far);
    camera.lookAt(p.x + Math.sin(yaw) * ahead, p.y + 1.25 + 0.25 * e, p.z + Math.cos(yaw) * ahead);
    return p;
  }

  /** Thứ nguy hiểm gần nhất trên đường mình chạy: gờ chắn hay vũng nhớt phía trước. */
  danger(w: World, me: number): { kind: number; far: number } | null {
    const c = w.cars[me]!;
    let best: { kind: number; far: number } | null = null;
    for (const q of w.things) {
      const far = this.T.along(q.s, c.s);
      if (q.team === c.team || (q.kind !== WALL && q.kind !== TRAP) || far <= 0 || far >= 55 || Math.abs(q.d - c.d) > (q.kind === WALL ? 4.5 : 2.4)) continue;
      if (!best || far < best.far) best = { kind: q.kind, far };
    }
    return best;
  }
}
