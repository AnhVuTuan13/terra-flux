import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { boxNear, CARRIED, depotX, HAUL, loadOf, LYING, WAITING, type Box } from '../../shared/haul.ts';
import type { World } from '../../shared/sim.ts';
import type { Sound } from './audio.ts';
import { merge, tint } from './bake.ts';
import type { Fx } from './fx.ts';
import type { Pose } from './link.ts';
import { M } from './props.ts';
import { TEAM_COLORS } from './teams.ts';

const UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const tilt = new THREE.Quaternion();

/** Thùng gỗ, hoặc két sắt to có sọc đỏ cho hàng nặng. */
function crate(heavy: boolean): THREE.BufferGeometry {
  const s = heavy ? 1.75 : 1.25;
  const [body, edge, mark] = heavy ? [0x4a4f6a, 0xff5a36, 0xffd23f] : [0xd9964f, 0x9a6238, 0xfff0c8];
  const h = s / 2;
  const bar = 0.16 * s;
  const parts = [tint(new RoundedBoxGeometry(s * 0.92, s * 0.92, s * 0.92, 2, 0.08), body, M(0, h, 0))];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      parts.push(tint(new RoundedBoxGeometry(s, bar, bar, 2, 0.05), edge, M(0, h + y * (h - bar / 2), x * (h - bar / 2))));
      parts.push(tint(new RoundedBoxGeometry(bar, bar, s, 2, 0.05), edge, M(x * (h - bar / 2), h + y * (h - bar / 2), 0)));
      parts.push(tint(new RoundedBoxGeometry(bar, s, bar, 2, 0.05), edge, M(x * (h - bar / 2), h, y * (h - bar / 2))));
    }
    // Số chấm trên thùng là số điểm.
    for (let i = 0; i < HAUL.points[Number(heavy)]!; i++) {
      const at = (i - (HAUL.points[Number(heavy)]! - 1) / 2) * 0.4;
      const dot = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 14);
      parts.push(tint(dot, mark, M(at, h, x * s * 0.47, 1, 1, 1, 0, Math.PI / 2)), tint(dot, mark, M(x * s * 0.47, h, at, 1, 1, 1, 0, 0, Math.PI / 2)));
    }
  }
  return merge(parts);
}

interface Look {
  g: THREE.Group;
  /** Hai dáng thùng, chỉ hiện một. */
  kinds: THREE.Mesh[];
  rope: THREE.Mesh;
  /** Vòng báo trước chỗ hàng sắp ra. */
  spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  state: number;
  by: number;
  at: number;
  /** Của mình vừa bị đánh rơi, để báo khi đối phương nhặt mất. */
  lost: boolean;
  sway: number;
  yaw: number;
  /** Đang bật lên khi vừa ra hoặc vừa rơi, giây. */
  age: number;
}

/** Hàng, mũi tên chỉ đường, tiếng và hiệu ứng của Cargo Clash. */
export class CargoView {
  readonly root = new THREE.Group();
  /** Tin ngắn cho người đang chơi. */
  onNews: (text: string, bad: boolean) => void = () => {};
  private looks: Look[] = [];
  private readonly arrow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly shapes = [crate(false), crate(true)];
  private readonly solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  private readonly line = new THREE.MeshStandardMaterial({ color: 0x2b2430, roughness: 0.8 });
  private readonly fx: Fx;
  private readonly sound: Sound;
  private rushed = false;
  /** Hướng mũi tên đang chỉ. */
  private way = 0;

  constructor(fx: Fx, sound: Sound) {
    this.fx = fx;
    this.sound = sound;
    const head = new THREE.Shape([[0, 1.15], [0.85, 0], [0.36, 0], [0.36, -0.8], [-0.36, -0.8], [-0.36, 0], [-0.85, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(head, { depth: 0.22, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }).rotateX(Math.PI / 2);
    this.arrow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd23f, fog: false, transparent: true, opacity: 0.9 }));
    this.arrow.scale.setScalar(0.62);
    this.arrow.renderOrder = 4;
    this.arrow.visible = false;
    this.root.add(this.arrow);
  }

  reset(): void {
    for (const q of this.looks) {
      this.root.remove(q.g, q.rope, q.spot);
      q.spot.geometry.dispose();
      q.spot.material.dispose();
      q.rope.geometry.dispose();
    }
    this.looks = [];
    this.rushed = false;
    this.arrow.visible = false;
  }

  private make(q: Box): Look {
    const g = new THREE.Group();
    const kinds = this.shapes.map((s) => {
      const m = new THREE.Mesh(s, this.solid);
      m.castShadow = m.receiveShadow = true;
      return m;
    });
    g.add(...kinds);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6), this.line);
    const spot = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.3, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, depthWrite: false }));
    this.root.add(g, rope, spot);
    return { g, kinds, rope, spot, state: q.state, by: q.by, at: q.at, lost: false, sway: 0, yaw: 0, age: 1 };
  }

  update(w: World, poses: Pose[], me: number, dt: number): void {
    const h = w.haul;
    if (!h) return;
    if (this.looks.length !== h.boxes.length) {
      this.reset();
      this.looks = h.boxes.map((q) => this.make(q));
    }
    const eye = poses[me]!;
    const team = w.cars[me]!.team;
    h.boxes.forEach((q, i) => {
      const e = this.looks[i]!;
      if (q.state !== e.state || q.by !== e.by) this.changed(w, q, e, me, team, eye);
      e.age += dt;
      const car = q.state === CARRIED ? poses[q.by] : null;
      e.g.visible = q.state !== WAITING;
      e.kinds.forEach((m, k) => (m.visible = k === q.kind));
      e.rope.visible = !!car;
      e.spot.visible = q.state === WAITING && q.spot >= 0;
      if (e.spot.visible) {
        const left = Math.max(0, (q.at - w.tick) / HAUL.warn);
        e.spot.position.set(q.x, 0.06, q.z);
        e.spot.scale.setScalar(1 + left * 1.4);
        e.spot.material.color.set(q.kind ? 0xff5a36 : 0xffd23f);
        e.spot.material.opacity = 0.35 + (1 - left) * 0.6;
      }
      if (car) {
        // Hàng bám cứng theo luật chơi; phần lắc chỉ để nhìn.
        e.sway += (Math.max(-0.5, Math.min(0.5, -w.cars[q.by]!.yawV * 0.3)) - e.sway) * (1 - Math.exp(-dt * 6));
        const back = q.kind ? 3 : 2.5;
        const yaw = car.yaw + e.sway;
        b.set(car.x - Math.sin(yaw) * back, car.y + 0.12 + Math.abs(Math.sin(w.tick * 0.3)) * 0.05, car.z - Math.cos(yaw) * back);
        e.g.position.lerp(b, e.age < 0.15 ? 1 - Math.exp(-dt * 30) : 1);
        e.yaw = yaw;
        a.set(car.x - Math.sin(car.yaw) * 1.1, car.y + 0.6, car.z - Math.cos(car.yaw) * 1.1);
        b.copy(e.g.position).setY(e.g.position.y + 0.6).sub(a);
        const len = b.length();
        e.rope.position.copy(a).addScaledVector(b, 0.5);
        e.rope.scale.y = len;
        e.rope.quaternion.setFromUnitVectors(UP, b.divideScalar(len || 1));
      } else if (q.state === LYING) {
        const hop = Math.max(0, Math.sin(Math.min(1, e.age / 0.35) * Math.PI)) * 1.6;
        b.set(q.x, hop, q.z);
        e.g.position.lerp(b, 1 - Math.exp(-dt * 16));
      }
      e.g.rotation.y = e.yaw;
      e.g.scale.setScalar(q.state === LYING ? 0.6 + 0.4 * Math.min(1, e.age / 0.2) : 1);
    });
    this.point(w, eye, me, dt);
    const late = w.tick - w.go - HAUL.time + HAUL.rush;
    if (late >= 0 && !this.rushed && !h.over) {
      this.rushed = true;
      if (late < 120) {
        this.sound.rush();
        this.onNews('Còn 30 giây!', false);
      }
    }
  }

  /** Một kiện vừa đổi tay. */
  private changed(w: World, q: Box, e: Look, me: number, team: number, eye: Pose): void {
    const loud = Math.max(0, 0.7 - Math.hypot(q.x - eye.x, q.z - eye.z) / 60);
    const was = e.by;
    if (q.state === CARRIED) {
      this.sound.grab(q.by === me ? 1 : loud);
      if (e.lost && w.cars[q.by]!.team !== team) {
        this.sound.alarm();
        this.onNews('Đối phương nhặt mất hàng của bạn!', true);
      }
      e.lost = false;
    } else if (q.state === LYING && e.state === CARRIED) {
      const hit = w.tick - w.cars[was]!.bumpAt < 20;
      e.lost = was === me && hit;
      if (hit) this.sound.fall(was === me ? 1 : loud);
      else this.sound.drop(was === me ? 1 : loud);
      if (e.lost) this.onNews('Rơi hàng rồi!', true);
      this.fx.burst(a.set(q.x, 0.8, q.z), q.kind ? 0xff5a36 : 0xe2c08a, hit ? 14 : 5, 7, 0.32);
    } else if (q.state === LYING) {
      this.fx.burst(a.set(q.x, 0.4, q.z), 0xffd23f, 8, 6, 0.28);
      e.g.position.set(q.x, 0, q.z);
      e.yaw = (q.at * 0.7) % 1.5;
    } else if (e.state === CARRIED) {
      const c = w.cars[was]!;
      // Loại của kiện này đã bốc lại rồi, nên nhìn thùng đang vẽ.
      const heavy = e.kinds[1]!.visible;
      const points = HAUL.points[Number(heavy)]!;
      for (const color of [TEAM_COLORS[c.team]!, 0xffffff, 0xffd23f]) this.fx.burst(a.set(depotX(c.team), 1.2, 0), color, heavy ? 16 : 8, heavy ? 15 : 11, 0.5);
      if (c.team === team) this.sound.deliver(heavy, was === me ? 1 : 0.45);
      if (was === me) this.onNews(`Giao được! +${points}`, false);
      e.lost = false;
    } else e.lost = false;
    e.state = q.state;
    e.by = q.by;
    e.at = q.at;
    e.age = 0;
  }

  /** Mũi tên trên xe: chỉ kiện gần nhất, đang chở thì chỉ về kho. */
  private point(w: World, p: Pose, me: number, dt: number): void {
    const c = w.cars[me]!;
    const load = loadOf(w, me);
    let to: { x: number; z: number } | null = load ? { x: depotX(c.team), z: 0 } : null;
    if (!load) {
      let best = Infinity;
      for (const q of w.haul!.boxes) {
        if (q.state !== LYING && !(q.state === WAITING && q.spot >= 0)) continue;
        const far = Math.hypot(q.x - p.x, q.z - p.z) + (q.state === WAITING ? 25 : 0);
        if (far < best) [best, to] = [far, q];
      }
    }
    this.arrow.visible = !!to && !w.haul!.over && w.tick > w.go - 90 && boxNear(w, me) < 0;
    if (!to || !this.arrow.visible) return;
    this.arrow.material.color.set(load ? 0x4dfcd6 : 0xffd23f);
    this.arrow.position.set(p.x, p.y + 3.3 + Math.sin(w.tick * 0.12) * 0.08, p.z);
    const want = Math.atan2(to.x - p.x, to.z - p.z);
    const off = want - this.way;
    this.way += (off - Math.round(off / (2 * Math.PI)) * 2 * Math.PI) * (1 - Math.exp(-dt * 12));
    // Dựng nghiêng về phía camera sau xe, không thì chỉ thấy cạnh mỏng.
    tilt.setFromAxisAngle(a.set(-Math.cos(p.yaw), 0, Math.sin(p.yaw)), 0.95);
    this.arrow.quaternion.setFromAxisAngle(UP, this.way).premultiply(tilt);
  }
}
