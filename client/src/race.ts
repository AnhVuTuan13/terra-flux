import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DriverId, RoomInfo } from '../../shared/net.ts';
import { angle, hookTarget, speedOf, TUNE, WALL_HALF, type World } from '../../shared/sim.ts';
import { along, pointAt, roadY } from '../../shared/track.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import { Fx } from './fx.ts';
import { Kart } from './kart.ts';
import type { Pose } from './link.ts';
import type { Scenery } from './scenery.ts';

export const TEAM_COLORS = [0x3e8bff, 0xf0433a, 0xffc414, 0x35b85a];
export const SOLO_COLORS = [0xffc414, 0x18b7a6, 0xf0433a, 0x3e8bff, 0xff7fb0, 0x8b5cf0, 0xff8a1f, 0x62c93a];
export const colorOf = (room: RoomInfo, slot: number, team: number): number => (room.mode === 'solo' ? SOLO_COLORS[slot]! : TEAM_COLORS[team]!);
const ROPES: Record<DriverId, number> = { ech: 0xff6f91, cao: 0xffa24d, tete: 0xd9a066, noc: 0x7fd8ff };

interface Rig {
  kart: Kart;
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
  mini: number;
}
interface Block {
  g: THREE.Group;
  born: number;
  at: THREE.Vector3;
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

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c3 = new THREE.Vector3();

/** Vẽ một trận: xe, dây móc, gờ chắn, khói bụi, camera. */
export class RaceView {
  readonly fx: Fx;
  private rigs: Rig[] = [];
  private readonly blocks = new Map<number, Block>();
  private readonly scene: THREE.Scene;
  private readonly scenery: Scenery;
  private readonly sound: Sound;
  private readonly aim: THREE.Mesh;
  private camYaw = 0;
  private camY = 0;
  private shake = 0;
  private time = 0;
  private fov = 62;
  private fresh = true;
  private key = '';

  constructor(scene: THREE.Scene, scenery: Scenery, sound: Sound) {
    this.scene = scene;
    this.scenery = scenery;
    this.sound = sound;
    this.fx = new Fx(scene);
    this.aim = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.1, 10, 36), new THREE.MeshBasicMaterial({ color: 0x4dfcd6, depthTest: false, transparent: true }));
    this.aim.renderOrder = 5;
    this.aim.visible = false;
    scene.add(this.aim);
  }

  /** Dựng lại xe khi danh sách người đua đổi. */
  setup(room: RoomInfo, world: World): void {
    const key = JSON.stringify([room.mode, room.you, room.seats.map((s) => [s.name, s.driver])]);
    this.fresh = true;
    this.fx.clear();
    for (const q of this.blocks.values()) this.scene.remove(q.g);
    this.blocks.clear();
    if (key === this.key) {
      for (const r of this.rigs) Object.assign(r, { bumpAt: world.tick, hop: 0, hopV: 0, drift: 0, dead: 0, hook: 0 });
      this.show(true);
      return;
    }
    this.clear();
    this.key = key;
    this.rigs = room.seats.map((seat, i) => {
      const color = colorOf(room, i, world.cars[i]!.team);
      const kart = new Kart(seat.driver, color);
      const mat = new THREE.MeshPhysicalMaterial({ color: ROPES[seat.driver], roughness: 0.35, clearcoat: 0.6 });
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 8), mat);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat);
      rope.visible = tip.visible = false;
      const tag = i === room.you ? null : label(seat.name, color);
      if (tag) {
        tag.position.y = 3.2;
        kart.root.add(tag);
      }
      this.scene.add(kart.root, rope, tip);
      return { kart, rope, tip, label: tag, color, bumpAt: world.tick, hop: 0, hopV: 0, drift: 0, dead: 0, pitch: 0, hook: 0, mini: 0 };
    });
  }

  show(on: boolean): void {
    for (const r of this.rigs) {
      r.kart.root.visible = on;
      if (!on) r.rope.visible = r.tip.visible = false;
    }
    for (const q of this.blocks.values()) q.g.visible = on;
    if (!on) this.aim.visible = false;
  }

  private clear(): void {
    for (const r of this.rigs) {
      this.scene.remove(r.kart.root, r.rope, r.tip);
      r.kart.root.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      r.label?.material.map?.dispose();
    }
    this.rigs = [];
  }

  update(w: World, poses: Pose[], me: number, dt: number, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight): void {
    w.cars.forEach((c, i) => {
      const r = this.rigs[i];
      const p = poses[i];
      if (!r || !p) return;
      const speed = speedOf(c);
      const near = Math.hypot(p.x - poses[me]!.x, p.z - poses[me]!.z);
      const root = r.kart.root;
      root.visible = !c.dead;
      if (r.label) r.label.visible = near > 7;
      if (c.dead && !r.dead) {
        this.fx.burst(a.set(p.x, p.y, p.z), 0x8fe0ff, 16, 9, 0.5);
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
      const slope = c.ground ? Math.atan((roadY(c.s + 1) - roadY(c.s - 1)) / 2) : Math.atan2(c.vy, 34);
      r.pitch += (slope - r.pitch) * Math.min(1, dt * 14);
      root.rotation.set(-r.pitch, p.yaw, 0, 'YXZ');
      const push = c.boosting > 0 || c.mini > 0;
      r.kart.update(dt, { steer: c.st, speed, drift: c.drift, boost: push });

      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const back = (side: number, up: number, len: number): THREE.Vector3 => a.set(p.x - fx * len - fz * side, p.y + up, p.z - fz * len + fx * side);
      if (near < 90 && !c.dead) {
        if (push) {
          for (const s of [-0.26, 0.26]) {
            if (Math.random() > dt * 55) continue;
            // Lửa ngắn bám theo xe, thu nhỏ dần.
            const q = 0.82 + Math.random() * 0.1;
            this.fx.puff(back(s, 0.5, 1.35), b.set(c.vx * q, 0.3 + Math.random(), c.vz * q), [0xffd23f, 0xff8a1f, 0xfff3c0][Math.floor(Math.random() * 3)]!, 0.27, 0.2 + Math.random() * 0.1, -0.35);
          }
        }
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
    this.walls(w, dt);
    this.target(w, me, poses, dt);
    this.fx.update(dt);
    this.camera(w, poses[me]!, me, dt, camera);
    const p = poses[me]!;
    sun.position.set(p.x + 22, p.y + 42, p.z + 16);
    sun.target.position.set(p.x, p.y, p.z);
    sun.target.updateMatrixWorld();
    this.fresh = false;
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
    }
    // Dây phóng ra trong 0,1 giây đầu.
    b.lerpVectors(a, b, Math.min(1, 0.15 + c.hookT / 0.1));
    r.tip.position.copy(b);
    const len = c3.copy(b).sub(a).length();
    r.rope.position.copy(a).addScaledVector(c3, 0.5);
    r.rope.scale.y = len;
    r.rope.quaternion.setFromUnitVectors(UP, c3.normalize());
  }

  private walls(w: World, dt: number): void {
    const live = new Set<number>();
    for (const q of w.walls) {
      live.add(q.id);
      let e = this.blocks.get(q.id);
      if (!e) {
        const p = pointAt(q.s, q.d);
        const g = new THREE.Group();
        const parts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 5; i++) {
          const h = 1.35 + ((i * 7) % 5) * 0.13;
          const x = (i - 2) * (WALL_HALF * 0.4);
          const m = new THREE.Matrix4().makeRotationY((((i * 13) % 7) - 3) * 0.05).setPosition(x, h / 2, 0);
          parts.push(tint(new RoundedBoxGeometry(1.12, h, 1.5, 3, 0.16), i % 2 ? 0xb97a48 : 0xc98a55, m));
          parts.push(tint(new RoundedBoxGeometry(1.2, 0.3, 1.58, 3, 0.12), this.rigs[q.slot]?.color ?? 0x7ed04b, m.clone().setPosition(x, h, 0)));
        }
        const mesh = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = p.yaw;
        this.scene.add(g);
        e = { g, born: q.born, at: new THREE.Vector3(p.x, p.y, p.z) };
        this.blocks.set(q.id, e);
        this.fx.burst(e.at, 0xe2c08a, 14, 6, 0.5);
        this.sound.rumble(Math.max(0, 1 - Math.hypot(p.x - (w.cars[0]?.x ?? 0), 0) / 400));
      }
      const age = w.tick - q.born;
      const up = Math.min(1, age / 11);
      const end = Math.min(1, (TUNE.wallLife - age) / 25);
      const k = Math.max(0.01, Math.min(1 - (1 - up) ** 2 + Math.sin(up * Math.PI) * 0.25, end));
      e.g.position.y = e.at.y - (1 - k) * 1.9;
      e.born = q.born;
    }
    for (const [id, e] of this.blocks) {
      if (live.has(id)) continue;
      if (w.tick - e.born < TUNE.wallLife - 3) this.fx.burst(e.at.setY(e.at.y + 0.8), 0xc98a55, 18, 9, 0.45);
      this.scene.remove(e.g);
      (e.g.children[0] as THREE.Mesh).geometry.dispose();
      this.blocks.delete(id);
    }
    void dt;
  }

  /** Vòng ngắm quanh thứ sắp móc được. */
  private target(w: World, me: number, poses: Pose[], dt: number): void {
    const c = w.cars[me]!;
    const t = c.hook || w.tick < w.go ? null : hookTarget(w, me);
    this.aim.visible = !!t;
    if (!t) return;
    if (t.hook === 1) this.scenery.rings[t.id]!.getWorldPosition(this.aim.position);
    else {
      const o = poses[t.id]!;
      this.aim.position.set(o.x, o.y + 1, o.z);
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
    camera.position.set(p.x - fx * 6.6 + Math.sin(q * 61) * j, this.camY + 3.5 + Math.sin(q * 73 + 1) * j, p.z - fz * 6.6 + Math.sin(q * 67 + 2) * j);
    camera.lookAt(p.x + fx * 4, this.camY + 1.25, p.z + fz * 4);
  }

  /** Gờ của đối thủ gần nhất phía trước, mét; không có thì null. */
  static danger(w: World, me: number): number | null {
    const c = w.cars[me]!;
    let best: number | null = null;
    for (const q of w.walls) {
      const d = along(q.s, c.s);
      if (q.team !== c.team && d > 0 && d < 55 && (best === null || d < best)) best = d;
    }
    return best;
  }
}
