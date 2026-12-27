import * as THREE from 'three';
import type { DriverId, Look } from '../../shared/net.ts';
import { bake, merge, tint } from './bake.ts';
import { buildFender, buildWheel, CARS, glass, lamp } from './cars.ts';
import { buildBeast, DRIVERS, type Beast } from './drivers.ts';
import { clothes, dressBeast, dressCar, KITS, type Clothes } from './gear.ts';
import { ball, Limb, mesh, pipe, plastic, soft } from './shapes.ts';

const HEAD = 1.28;
/** Chỗ ngồi chung của mọi xe, để nhân vật nào cũng ngồi vừa xe nào. */
const SEAT = [0, 0.92, -0.46] as const;

export interface KartInput {
  /** -1 trái, 1 phải. */
  steer: number;
  /** m/s */
  speed: number;
  /** -1..1, chiều đang drift; 0 là không. */
  drift: number;
  boost: boolean;
  /** Vừa bị va, 0..1. */
  bump?: number;
  /** Ăn mừng về đích. */
  cheer?: boolean;
  /** Tiếc nuối vì về sau: cúi và lắc đầu. */
  sad?: boolean;
  /** Tay phải giơ cúp. */
  cup?: boolean;
}

/** Gốc đuôi, độ ngả của khớp đầu, độ cong thêm ở mỗi khớp sau. */
const TAILS: Record<DriverId, { y: number; z: number; lean: number; curl: number }> = {
  ech: { y: 0, z: 0, lean: 0, curl: 0 },
  cao: { y: 0.2, z: -0.18, lean: -1.15, curl: 0.3 },
  tete: { y: 0.16, z: -0.24, lean: -1.4, curl: 0.2 },
  noc: { y: 0.2, z: -0.18, lean: -0.95, curl: 0.1 },
  tho: { y: 0.12, z: -0.22, lean: -1.2, curl: 0 },
  rua: { y: 0.02, z: -0.36, lean: -1.75, curl: 0 },
  canhcut: { y: 0.04, z: -0.27, lean: -1.25, curl: 0 },
  gaumeo: { y: 0.18, z: -0.2, lean: -1.15, curl: 0.26 },
  gautruc: { y: 0.1, z: -0.28, lean: -1.3, curl: 0 },
};

/** Màu mâm khác hẳn màu khung để bánh xe luôn nổi. */
function against(frame: number, picks: number[]): number {
  const a = new THREE.Color(frame);
  const far = (h: number): number => {
    const b = new THREE.Color(h);
    return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
  };
  return picks.reduce((x, y) => (far(y) > far(x) ? y : x));
}
/** Cúp vàng, gốc ở đáy. */
function buildCup(): THREE.Mesh {
  const gold = 0xffc21a;
  const turn = (p: [number, number][]): THREE.BufferGeometry => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 24);
  const ear = (x: number): THREE.BufferGeometry => tint(new THREE.TorusGeometry(0.085, 0.022, 8, 18), gold, new THREE.Matrix4().makeTranslation(x * 0.19, 0.4, 0));
  const parts = [
    tint(new THREE.CylinderGeometry(0.12, 0.14, 0.09, 20), 0x7a3b20, new THREE.Matrix4().makeTranslation(0, 0.045, 0)),
    tint(turn([[0, 0.09], [0.1, 0.09], [0.035, 0.14], [0.035, 0.22], [0.12, 0.27], [0.19, 0.38], [0.21, 0.54], [0.18, 0.54], [0.15, 0.38], [0, 0.31]]), gold),
    ear(-1),
    ear(1),
    tint(new THREE.SphereGeometry(0.06, 12, 8), 0xff5a36, new THREE.Matrix4().makeTranslation(0, 0.41, 0.17)),
  ];
  const m = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.35, side: THREE.DoubleSide }));
  m.castShadow = true;
  return m;
}
const ease = (dt: number, k: number): number => 1 - Math.exp(-dt * k);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();

/** Một xe cùng người lái. Đầu xe hướng +z, mặt đất y = 0. */
export class Kart {
  readonly root = new THREE.Group();
  private readonly id: DriverId;
  private readonly body = new THREE.Group();
  private readonly rider = new THREE.Group();
  private readonly legs = new THREE.Group();
  private readonly wheels: { hub: THREE.Group; spin: THREE.Group; front: boolean; r: number }[] = [];
  private readonly rim = new THREE.Group();
  private readonly column = new THREE.Group();
  private readonly beast: Beast;
  private readonly arms: Limb[] = [];
  private readonly hands: THREE.Mesh[] = [];
  private readonly scarf: THREE.Mesh[];
  private readonly cape: THREE.Group | null;
  private readonly glow: THREE.MeshStandardMaterial;
  private steer = 0;
  private roll = 0;
  private rollV = 0;
  private boost = 0;
  private drift = 0;
  private bump = 0;
  private cheer = 0;
  private sad = 0;
  private cup: THREE.Mesh | null = null;
  private time = Math.random() * 9;

  constructor(look: Look, frame: number, num = 1) {
    const { driver: id, kart, gear, kit } = look;
    const car = CARS[kart];
    this.id = id;
    this.glow = new THREE.MeshStandardMaterial({ color: 0x4dfcd6, emissive: 0x22e8c0, emissiveIntensity: 1.2 });
    const metal = plastic(0xdde4ec, 0.25);
    const dark = soft(0x24242c);
    const trim = plastic(KITS[kit].trim ?? against(frame, [0xff5a36, 0x1fa8c9, 0xffc414]));
    const hub = plastic(KITS[kit].hub ?? against(frame, [0xff5a36, 0xffc414, 0xffffff]), 0.3);
    this.root.add(this.body);
    car.build({ b: this.body, tube: plastic(frame), trim, cream: plastic(0xfff4de), dark, metal, glow: this.glow, num });
    this.wheel(plastic(frame), trim, dark, metal);
    dressCar(this.body, kit, car);
    for (const front of [true, false]) {
      for (const x of [-1, 1]) {
        const q = front ? car.front : car.rear;
        const g = new THREE.Group();
        const spin = new THREE.Group();
        g.position.set(x * q.x, q.r, q.z);
        buildWheel(spin, q, x, car.lugs, kit === 'winter' ? car.lug + 0.02 : car.lug, hub, metal, kit === 'winter');
        if (car.fender) buildFender(g, q, plastic(frame), plastic(0xfff4de));
        g.add(spin);
        this.root.add(g);
        this.wheels.push({ hub: g, spin, front, r: q.r });
      }
    }

    this.rider.position.set(...SEAT);
    this.body.add(this.rider);
    const h = (this.beast = buildBeast(id, this.rider));
    this.torso(clothes(id, gear));
    const worn = dressBeast(id, gear, h, this.rider);
    this.scarf = worn.scarf;
    this.cape = worn.cape;
    h.head.position.set(0, 0.52, 0.03);
    h.head.scale.setScalar(HEAD);
    this.rider.add(h.head);
    const t = TAILS[id];
    if (h.tail[0]) {
      h.tail[0].position.set(0, t.y, t.z);
      this.rider.add(h.tail[0]);
    }
    bake(this.root, [
      this.body, this.rider, this.legs, this.rim, this.column, h.head, ...h.lids, ...h.ears, ...h.tips, ...h.tail, ...h.puff, ...h.mail, ...(this.cape ? [this.cape] : []),
      ...this.wheels.flatMap((w) => [w.hub, w.spin]), ...this.arms.map((a) => a.mesh), ...this.hands, ...this.scarf,
    ], [this.glow, lamp, glass]);
  }

  /** Vô lăng tròn trên trụ nghiêng về người lái. */
  private wheel(tube: THREE.Material, trim: THREE.Material, dark: THREE.Material, metal: THREE.Material): void {
    const c = this.column;
    c.position.set(0, 0.36, 0.78);
    c.rotation.x = -0.62;
    pipe(c, metal, [[0, 0, 0], [0, 0.9, 0]], 0.034);
    pipe(c, tube, [[0, 0.16, 0], [0, 0.62, 0]], 0.052);
    this.rim.position.y = 0.92;
    mesh(this.rim, new THREE.TorusGeometry(0.25, 0.042, 10, 30), dark).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      pipe(this.rim, metal, [[0, 0, 0], [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24]], 0.024);
    }
    ball(this.rim, trim, [0, 0.015, 0], [0.08, 0.045, 0.08]);
    c.add(this.rim);
    this.body.add(c);
  }

  private torso(w: Clothes): void {
    const s = DRIVERS[this.id];
    const r = this.rider;
    const [tx, ty, tz] = s.torso;
    ball(r, w.torso, [0, 0.26, 0], s.torso);
    if (!w.covered) {
      ball(r, plastic(s.belly, 0.55), [0, 0.22, tz * 0.26], [tx * 0.86, ty * 0.92, tz * 0.95]);
      if (this.id === 'gautruc') ball(r, w.limb, [0, 0.45, 0], [tx * 0.86, 0.13, tz * 0.88]);
    }
    r.add(this.legs);
    for (const x of [-1, 1]) {
      // Chân co, bàn chân đặt lên thanh gác.
      pipe(this.legs, w.limb, [[x * 0.15, 0.04, 0.08], [x * 0.24, 0.08, 0.46], [x * 0.24, -0.4, 0.72]], 0.095, 0.2);
      this.foot(x, w);
      const wing = this.id === 'canhcut';
      const arm = new Limb(this.body, w.limb, wing ? 0.06 : 0.07);
      // Cánh cụt: tay là cánh dẹt.
      if (wing) arm.mesh.scale.set(1.75, 1, 0.8);
      this.arms.push(arm);
      this.hands.push(ball(this.body, w.hand, [0, 0, 0], wing ? [0.09, 0.09, 0.09] : 0.095));
      ball(r, w.limb, [x * 0.25, 0.4, 0.02], 0.095);
    }
  }

  private foot(x: number, w: Clothes): void {
    const s = DRIVERS[this.id];
    const g = this.legs;
    const at = (dx: number, y: number, z: number): [number, number, number] => [x * 0.24 + dx, -0.41 + y, 0.77 + z];
    if (w.shoe) {
      ball(g, w.shoe, at(0, 0, 0.02), [0.112, 0.092, 0.185]);
      ball(g, soft(0x2b2b34), at(0, -0.06, 0.02), [0.115, 0.04, 0.19]);
      return;
    }
    const skin = plastic(this.id === 'canhcut' ? 0xff9a1f : s.hand, 0.5);
    if (s.foot === 'web') {
      // Chân màng: ba ngón xòe nối bằng màng mỏng.
      ball(g, skin, at(0, -0.03, 0.05), [0.12, 0.03, 0.15]);
      for (const a of [-0.55, 0, 0.55]) {
        ball(g, skin, at(Math.sin(a) * 0.12, -0.025, 0.05 + Math.cos(a) * 0.12), [0.034, 0.032, 0.1]).rotation.y = a;
        ball(g, skin, at(Math.sin(a) * 0.2, -0.02, 0.05 + Math.cos(a) * 0.2), 0.042);
      }
      return;
    }
    ball(g, skin, at(0, 0, 0), [0.105, 0.085, 0.16]);
    for (const a of [-0.07, 0, 0.07]) {
      if (s.foot === 'claw') ball(g, plastic(0xfff4de, 0.3), at(a, -0.02, 0.16), [0.024, 0.024, 0.055]);
      else ball(g, skin, at(a, -0.01, 0.13), [0.042, 0.045, 0.05]);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.glow.dispose();
    this.root.traverse((o) => o instanceof THREE.Mesh && (o.geometry as THREE.BufferGeometry).dispose());
  }

  /** Chỗ dây móc phóng ra, tọa độ thế giới. */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    return this.beast.head.localToWorld(out.set(0, 0.24, 0.45));
  }

  update(dt: number, inp: KartInput): void {
    this.time += dt;
    const t = this.time;
    const id = this.id;
    const b = this.beast;
    const run = Math.min(1, Math.abs(inp.speed) / 25);
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * 12);
    this.boost += ((inp.boost ? 1 : 0) - this.boost) * ease(dt, 9);
    this.drift += (inp.drift - this.drift) * ease(dt, 10);
    this.bump = Math.max(inp.bump ?? 0, this.bump - dt * 1.8);
    this.cheer += ((inp.cheer ? 1 : 0) - this.cheer) * ease(dt, 6);
    this.sad += ((inp.sad ? 1 : 0) - this.sad) * ease(dt, 3);
    if (inp.cup && !this.cup) this.body.add((this.cup = buildCup()));
    if (this.cup) this.cup.visible = !!inp.cup;
    const { steer, boost, drift, bump, cheer, sad } = this;
    // Thân xe lắc như lò xo.
    const want = -steer * run * 0.1 - inp.drift * 0.07;
    this.rollV += ((want - this.roll) * 170 - this.rollV * 11) * dt;
    this.roll += this.rollV * dt;
    this.body.rotation.z = -this.roll;
    this.body.rotation.x = -boost * 0.07;
    this.body.position.y = Math.sin(t * 34) * 0.007 + Math.sin(t * 13) * 0.012 * run;
    for (const w of this.wheels) {
      w.spin.rotation.x += (inp.speed / w.r) * dt;
      if (w.front) w.hub.rotation.y = -(steer - inp.drift * 0.8) * 0.45;
    }
    this.rim.rotation.y = -steer * 1.3;
    this.glow.emissiveIntensity = 1 + Math.sin(t * 4) * 0.2 + boost * 2.2;

    // Người ngả ngược chiều cua, đầu trễ hơn thân một chút. Cánh cụt ngả mạnh nhất.
    const lean = id === 'canhcut' ? 0.34 : 0.16;
    this.rider.rotation.z = -steer * 0.16 * (0.3 + run) - drift * (lean - 0.1) + cheer * Math.sin(t * 7) * 0.09;
    this.rider.rotation.x = -boost * 0.12 + sad * 0.1;
    this.rider.position.y = SEAT[1] + cheer * Math.abs(Math.sin(t * 7)) * 0.05;
    const h = b.head;
    const nod = id === 'gautruc' ? cheer * Math.sin(t * 9) * 0.4 : cheer * Math.sin(t * 7) * 0.12;
    h.rotation.set(sad * 0.34, -steer * 0.35 + nod + sad * Math.sin(t * 3.4) * 0.3, steer * 0.1 + Math.sin(t * 2.1) * 0.03 - this.rollV * 0.06);
    // Cá nóc phồng to khi tăng tốc.
    const swell = HEAD * (id === 'noc' ? 1 + boost * 0.17 + boost * Math.sin(t * 20) * 0.012 : 1);
    h.scale.set(swell, swell * (1 + Math.sin(t * 13) * 0.012 * (0.4 + run) - this.rollV * this.rollV * 0.004), swell);
    // Rùa rụt đầu và chân khi bị va.
    const hide = id === 'rua' ? bump : 0;
    h.position.set(0, 0.52 - hide * 0.17, 0.03 - hide * 0.1);
    this.legs.position.set(0, hide * 0.1, -hide * 0.2);

    // Ếch chớp mắt nhiều hơn các con khác.
    const wink = id === 'ech' ? t % 1.9 < 0.13 || (t + 0.32) % 5.7 < 0.13 : t % 3.4 < 0.12;
    const lid = wink ? 0.1 : 1 - Math.max(bump * 0.45, sad * 0.4);
    for (const l of b.lids) l.scale.y = lid;
    const puff = Math.max(0, Math.sin(t * 2.3)) ** 2;
    for (const p of b.puff) p.scale.setScalar(0.72 + puff * 0.6);
    this.ears(t, run);
    this.tail(t, run);
    // Tê tê khép vảy khi va hoặc phanh đứng, bung nhẹ khi chạy nhanh.
    b.mail.forEach((m) => m.scale.setScalar(1 + (run * 0.02 + boost * 0.025) * (1 + Math.sin(t * 17) * 0.4) - bump * 0.035));
    if (this.cape) this.cape.rotation.x = run * 0.42 + boost * 0.22 + Math.sin(t * 12) * 0.05 * run;
    this.scarf.forEach((s, i) => {
      const k = i + 1;
      s.position.set(0.16 + Math.sin(t * 9 - i) * 0.02 * k, 0.55 - (1 - run) * 0.09 * k + Math.sin(t * 12 - i * 0.9) * 0.02 * k * run, -0.14 - (0.06 + run * 0.12) * k);
      s.rotation.x = (1 - run) * -0.9;
    });
    this.reach(t);
  }

  private ears(t: number, run: number): void {
    const b = this.beast;
    const { boost, drift, steer } = this;
    const shake = Math.sin(t * 11) * 0.1 * (0.3 + run);
    if (this.id === 'tho') {
      // Tai ngả hẳn ra sau khi tăng tốc, lắc khi drift.
      const back = -run * 0.28 * (1 - this.sad) - boost * 0.8 + this.sad * 0.5;
      const sway = drift * (0.28 + Math.sin(t * 15) * 0.16) + steer * 0.1;
      b.ears.forEach((e, i) => e.rotation.set(back + Math.sin(t * 9 + i) * 0.05, 0, (i ? -0.16 : 0.16) * (1 - boost * 0.5) + sway));
      b.tips.forEach((e, i) => e.rotation.set(back * 0.7 + Math.sin(t * 9 + i - 0.9) * 0.1 * (0.4 + run), 0, sway * 1.3));
      return;
    }
    const lay = (this.id === 'cao' ? -run * 0.2 - boost * 0.45 : -run * 0.22 - boost * 0.15) - this.sad * 0.35;
    b.ears.forEach((e, i) => (e.rotation.x = lay + shake * (i % 2 ? 1 : 0.8)));
  }

  private tail(t: number, run: number): void {
    const q = TAILS[this.id];
    const { boost, drift, steer, bump } = this;
    const curl = q.curl + (this.id === 'tete' ? bump * 0.75 + this.cheer * 0.3 - boost * 0.12 : -boost * 0.1);
    // Cáo và gấu mèo vẫy đuôi mạnh khi vào cua; sóng truyền dần ra chóp.
    const wag = this.id === 'cao' || this.id === 'gaumeo' ? 0.26 : 0.13;
    this.beast.tail.forEach((g, i) => {
      const side = (steer * 0.24 + drift * 0.2) * (i ? 0.8 : 1.3) + Math.sin(t * (4 + this.cheer * 6) - i * 0.75) * wag * (0.45 + Math.abs(steer) * 0.6 + this.cheer * 0.5);
      g.rotation.set((i ? curl : q.lean) + Math.sin(t * 5 - i * 0.6) * 0.05 * (0.4 + run), 0, side);
    });
  }

  /** Tay nắm đúng vành lái dù vành và người đang xoay; ăn mừng thì vẫy, cánh cụt tăng tốc thì đập cánh. */
  private reach(t: number): void {
    this.body.updateMatrix();
    this.column.updateMatrix();
    this.rim.updateMatrix();
    this.rider.updateMatrix();
    [-1, 1].forEach((x, i) => {
      const grip = v1.set(x * 0.25, 0.02, 0.04).applyMatrix4(this.rim.matrix).applyMatrix4(this.column.matrix);
      const shoulder = v2.set(x * 0.25, 0.4, 0.02).applyMatrix4(this.rider.matrix);
      if (this.id === 'canhcut' && this.boost > 0.02) {
        const f = Math.sin(t * 26) * 0.2;
        grip.lerp(new THREE.Vector3(x * 0.66, 0.42 + f, -0.14).applyMatrix4(this.rider.matrix), this.boost);
      }
      if (this.cheer > 0.01) {
        const beat = Math.sin(t * 9);
        // Gấu trúc xoa bụng tay trái, vẫy tay phải; con khác giơ cả hai tay.
        const pat = this.id === 'gautruc' && x < 0;
        const up = pat ? new THREE.Vector3(-0.06 + Math.cos(t * 9) * 0.05, 0.24 + beat * 0.06, 0.37) : new THREE.Vector3(x * (0.6 + beat * 0.08 + (this.cup?.visible && x > 0 ? 0.12 : 0)), 0.78 + (x > 0 ? beat : -beat) * 0.07, 0.12);
        grip.lerp(up.applyMatrix4(this.rider.matrix), this.cheer);
      }
      if (this.cup && x > 0) {
        this.cup.position.copy(grip);
        this.cup.rotation.set(0, 0, -0.12 + Math.sin(t * 9) * 0.08);
      }
      this.hands[i]!.position.copy(grip);
      this.arms[i]!.set(shoulder, grip);
    });
  }
}
