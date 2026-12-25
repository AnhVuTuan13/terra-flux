import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { DriverId } from '../../shared/net.ts';
import { bake } from './bake.ts';
import { buildHead, DRIVERS, type Head } from './drivers.ts';
import { ball, Limb, mesh, pipe, plastic, soft } from './shapes.ts';

export const WHEEL_R = 0.33;
const FRONT_Z = 0.92;
const REAR_Z = -0.86;
const HEAD = 1.28;

export interface KartInput {
  /** -1 trái, 1 phải. */
  steer: number;
  /** m/s */
  speed: number;
  /** -1..1, chiều đang drift; 0 là không. */
  drift: number;
  boost: boolean;
}

/** Xe khung ống bốn bánh cùng người lái. Đầu xe hướng +z, mặt đất y = 0. */
export class Kart {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly rider = new THREE.Group();
  private readonly wheels: { hub: THREE.Group; spin: THREE.Group; front: boolean }[] = [];
  private readonly rim = new THREE.Group();
  private readonly column = new THREE.Group();
  private readonly head: Head;
  private readonly arms: Limb[] = [];
  private readonly hands: THREE.Mesh[] = [];
  private readonly scarf: THREE.Mesh[] = [];
  private readonly glow: THREE.MeshStandardMaterial;
  private steer = 0;
  private roll = 0;
  private rollV = 0;
  private time = Math.random() * 9;

  constructor(id: DriverId, frameColor?: number) {
    const spec = DRIVERS[id];
    const tube = plastic(frameColor ?? spec.frame);
    const accent = plastic(spec.accent);
    const dark = soft(0x24242c);
    const metal = new THREE.MeshStandardMaterial({ color: 0xdfe5ec, metalness: 0.8, roughness: 0.3 });
    this.glow = new THREE.MeshStandardMaterial({ color: 0x4dfcd6, emissive: 0x22e8c0, emissiveIntensity: 1.2 });
    this.root.add(this.body);
    this.frame(tube, accent, dark, metal);
    for (const front of [true, false]) for (const x of [-1, 1]) this.wheel(x, front, accent, metal);

    this.head = buildHead(id);
    this.driver(spec.shirt, spec.hand, accent);
    const h = this.head;
    bake(this.root, [
      this.body, this.rider, this.rim, this.column, h.root, ...h.lids, ...h.flap, ...(h.tail ? [h.tail] : []),
      ...this.wheels.flatMap((w) => [w.hub, w.spin]), ...this.arms.map((a) => a.mesh), ...this.hands, ...this.scarf,
    ], [this.glow]);
  }

  private frame(tube: THREE.Material, accent: THREE.Material, dark: THREE.Material, metal: THREE.Material): void {
    const b = this.body;
    const y = 0.36;
    // Sàn: khung viền và các nan dọc.
    pipe(b, tube, [[-0.46, y, 1.1], [0.46, y, 1.1], [0.42, y, -1.02], [-0.42, y, -1.02]], 0.055, 0.2, true);
    for (let i = -2; i <= 2; i++) pipe(b, tube, [[i * 0.15, y + 0.01, 1.08], [i * 0.15, y + 0.01, -0.2]], 0.042);
    // Cản trước hai tầng và cản hông.
    pipe(b, tube, [[-0.4, y, 1.06], [-0.56, y, 1.42], [0.56, y, 1.42], [0.4, y, 1.06]], 0.055, 0.2);
    pipe(b, tube, [[-0.4, y, 1.4], [-0.4, 0.62, 1.36], [0.4, 0.62, 1.36], [0.4, y, 1.4]], 0.045, 0.14);
    for (const x of [-1, 1]) {
      pipe(b, tube, [[x * 0.44, y, 0.5], [x * 0.78, y, 0.42], [x * 0.78, y, -0.36], [x * 0.43, y, -0.44]], 0.05, 0.18);
      // Tay vịn: từ sàn vòng lên lưng ghế.
      pipe(b, tube, [[x * 0.45, y, -0.02], [x * 0.52, 0.98, -0.3], [x * 0.56, 1.28, -1.1]], 0.048, 0.22);
      pipe(b, tube, [[x * 0.42, y, -0.98], [x * 0.56, 1.28, -1.12]], 0.048);
    }
    pipe(b, tube, [[-0.55, 1.2, -1.11], [-0.5, 1.46, -1.14], [0.5, 1.46, -1.14], [0.55, 1.2, -1.11]], 0.052, 0.2);
    pipe(b, tube, [[-0.52, 1.02, -1.08], [0.52, 1.02, -1.08]], 0.036);
    // Hộp dưới ghế, đệm ghế.
    mesh(b, new RoundedBoxGeometry(0.76, 0.4, 0.72, 5, 0.07), tube, [0, 0.6, -0.55]);
    mesh(b, new RoundedBoxGeometry(0.88, 0.17, 0.82, 6, 0.08), dark, [0, 0.86, -0.55]);
    for (const x of [-1, 1]) ball(b, accent, [x * 0.385, 0.6, -0.55], [0.02, 0.1, 0.1]);
    // Trục bánh.
    pipe(b, metal, [[-0.8, WHEEL_R, FRONT_Z], [0.8, WHEEL_R, FRONT_Z]], 0.04);
    pipe(b, metal, [[-0.8, WHEEL_R, REAR_Z], [0.8, WHEEL_R, REAR_Z]], 0.05);
    // Bình Flux sau ghế.
    const tank = mesh(b, new THREE.CapsuleGeometry(0.13, 0.42, 8, 20), this.glow, [0, 0.66, -1.12]);
    tank.rotation.z = Math.PI / 2;
    for (const x of [-0.19, 0.19]) mesh(b, new THREE.TorusGeometry(0.135, 0.03, 10, 28), dark, [x, 0.66, -1.12]).rotation.y = Math.PI / 2;
    for (const x of [-1, 1]) {
      const pot = mesh(b, new THREE.CylinderGeometry(0.085, 0.06, 0.3, 16), metal, [x * 0.26, 0.46, -1.2]);
      pot.rotation.x = -Math.PI / 2 + 0.25;
    }
    // Trụ lái nghiêng về người lái.
    this.column.position.set(0, y, 0.78);
    this.column.rotation.x = -0.62;
    pipe(this.column, tube, [[0, 0, 0], [0, 0.9, 0]], 0.045);
    pipe(b, tube, [[-0.3, y, 0.92], [0, 0.68, 0.56], [0.3, y, 0.92]], 0.036, 0.08);
    this.rim.position.y = 0.92;
    mesh(this.rim, new THREE.TorusGeometry(0.25, 0.042, 12, 36), dark).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      pipe(this.rim, dark, [[0, 0, 0], [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24]], 0.024);
    }
    ball(this.rim, accent, [0, 0.01, 0], [0.075, 0.04, 0.075]);
    this.column.add(this.rim);
    b.add(this.column);
  }

  private wheel(x: number, front: boolean, accent: THREE.Material, metal: THREE.Material): void {
    const hub = new THREE.Group();
    const spin = new THREE.Group();
    const big = front ? 1 : 1.12;
    hub.position.set(x * (front ? 0.84 : 0.86), WHEEL_R * big, front ? FRONT_Z : REAR_Z);
    const rubber = soft(0x25252d);
    const w = front ? 0.15 : 0.19;
    const R = WHEEL_R * big;
    const tire = new THREE.LatheGeometry(
      [[0.17, -w], [R * 0.85, -w], [R * 0.97, -w * 0.72], [R, -w * 0.3], [R, w * 0.3], [R * 0.97, w * 0.72], [R * 0.85, w], [0.17, w]].map(([a, c]) => new THREE.Vector2(a, c)),
      40,
    );
    mesh(spin, tire, rubber).rotation.z = Math.PI / 2;
    const lug = new RoundedBoxGeometry(w * 1.5, 0.035, 0.07, 2, 0.014);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const m = mesh(spin, lug, rubber, [0, Math.cos(a) * R, Math.sin(a) * R]);
      m.rotation.x = a;
    }
    const disc = mesh(spin, new THREE.CylinderGeometry(0.19, 0.19, w * 1.7, 28), accent);
    disc.rotation.z = Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ball(spin, metal, [x * w * 0.87, Math.cos(a) * 0.115, Math.sin(a) * 0.115], [0.02, 0.028, 0.028]);
    }
    ball(spin, metal, [x * w * 0.87, 0, 0], [0.04, 0.06, 0.06]);
    hub.add(spin);
    this.root.add(hub);
    this.wheels.push({ hub, spin, front });
  }

  private driver(shirtColor: number, handColor: number, accent: THREE.Material): void {
    const r = this.rider;
    const shirt = plastic(shirtColor, 0.6);
    const hand = plastic(handColor, 0.5);
    const shoe = plastic(0xffffff, 0.4);
    r.position.set(0, 0.92, -0.46);
    ball(r, shirt, [0, 0.26, 0], [0.29, 0.34, 0.25]);
    for (const x of [-1, 1]) {
      // Chân co, bàn chân đặt trên nan sàn.
      pipe(r, shirt, [[x * 0.15, 0.06, 0.08], [x * 0.24, 0.1, 0.46], [x * 0.24, -0.42, 0.72]], 0.095, 0.2);
      ball(r, shoe, [x * 0.24, -0.42, 0.79], [0.11, 0.095, 0.18]);
      this.arms.push(new Limb(this.body, shirt, 0.07));
      this.hands.push(ball(this.body, hand, [0, 0, 0], 0.095));
      ball(r, shirt, [x * 0.25, 0.4, 0.02], 0.09);
    }
    const knot = mesh(r, new THREE.TorusGeometry(0.17, 0.065, 12, 28), accent, [0, 0.54, 0]);
    knot.rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) this.scarf.push(ball(r, accent, [0, 0, 0], [0.085 - i * 0.008, 0.035, 0.13]));
    this.head.root.position.set(0, 0.52, 0.03);
    this.head.root.scale.setScalar(HEAD);
    r.add(this.head.root);
    if (this.head.tail) {
      this.head.tail.position.set(0, 0.12, -0.2);
      r.add(this.head.tail);
    }
    this.body.add(r);
  }

  /** Chỗ dây móc phóng ra, tọa độ thế giới. */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    return this.head.root.localToWorld(out.set(0, 0.24, 0.45));
  }

  update(dt: number, inp: KartInput): void {
    this.time += dt;
    const t = this.time;
    const run = Math.min(1, inp.speed / 25);
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * 12);
    // Thân xe lắc như lò xo.
    const want = -this.steer * run * 0.1 - inp.drift * 0.07;
    this.rollV += ((want - this.roll) * 170 - this.rollV * 11) * dt;
    this.roll += this.rollV * dt;
    this.body.rotation.z = -this.roll;
    this.body.rotation.x = -(inp.boost ? 0.07 : 0);
    this.body.position.y = Math.sin(t * 34) * 0.007 + Math.sin(t * 13) * 0.012 * run;
    for (const w of this.wheels) {
      w.spin.rotation.x += (inp.speed / WHEEL_R) * dt;
      if (w.front) w.hub.rotation.y = -(this.steer - inp.drift * 0.8) * 0.45;
    }
    this.rim.rotation.y = -this.steer * 1.3;
    this.glow.emissiveIntensity = inp.boost ? 3 : 1 + Math.sin(t * 4) * 0.2;

    // Người ngả ngược chiều cua, đầu trễ hơn thân một chút.
    this.rider.rotation.z = -this.steer * 0.16 * (0.3 + run);
    this.rider.rotation.x = inp.boost ? -0.12 : 0;
    const h = this.head.root;
    h.rotation.z = this.steer * 0.1 + Math.sin(t * 2.1) * 0.03 - this.rollV * 0.06;
    h.rotation.y = -this.steer * 0.35;
    h.scale.y = HEAD * (1 + Math.sin(t * 13) * 0.012 * (0.4 + run) - this.rollV * this.rollV * 0.004);
    const blink = t % 3.4 < 0.12 ? 0.1 : 1;
    for (const l of this.head.lids) l.scale.y = blink;
    this.head.flap.forEach((f, i) => (f.rotation.x = -run * 0.35 + Math.sin(t * 11 + i) * 0.1 * (0.3 + run)));
    const tail = this.head.tail;
    if (tail) tail.rotation.set(-0.75 - run * 0.35 + Math.sin(t * 5) * 0.07, 0, this.steer * 0.5 + Math.sin(t * 3.2) * 0.16);
    this.scarf.forEach((s, i) => {
      const k = i + 1;
      s.position.set(0.16 + Math.sin(t * 9 - i) * 0.02 * k, 0.52 - (1 - run) * 0.09 * k + Math.sin(t * 12 - i * 0.9) * 0.02 * k * run, -0.1 - (0.05 + run * 0.07) * k);
      s.rotation.x = (1 - run) * -0.9;
    });
    this.reach();
  }

  /** Tay luôn nắm đúng vành lái dù vành và người đang xoay. */
  private reach(): void {
    this.body.updateMatrix();
    this.column.updateMatrix();
    this.rim.updateMatrix();
    this.rider.updateMatrix();
    [-1, 1].forEach((x, i) => {
      const grip = new THREE.Vector3(x * 0.25, 0.02, 0.04).applyMatrix4(this.rim.matrix).applyMatrix4(this.column.matrix);
      const shoulder = new THREE.Vector3(x * 0.25, 0.4, 0.02).applyMatrix4(this.rider.matrix);
      this.hands[i]!.position.copy(grip);
      this.arms[i]!.set(shoulder, grip);
    });
  }
}
