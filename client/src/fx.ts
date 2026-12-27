import * as THREE from 'three';

interface Puff {
  p: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  grow: number;
}
const MAX_PUFFS = 260;
const MAX_SKIDS = 700;
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

const PAPERS = 150;
/** Pháo giấy rơi quanh xe thắng cuộc; vị trí tính thẳng từ thời gian nên không phải lưu từng mảnh. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private t = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly seeds = Array.from({ length: PAPERS }, () => [Math.random() * 6.283, 0.8 + Math.random() * 3.4, Math.random(), 1.5 + Math.random()] as const);

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.17, 0.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PAPERS);
    this.mesh.frustumCulled = this.mesh.visible = false;
    const colors = [0xff5a36, 0xffc414, 0x4dfcd6, 0x3e8bff, 0xff7ac0, 0x7ed04b];
    this.seeds.forEach((_, i) => this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length])));
    scene.add(this.mesh);
  }

  update(dt: number, at: THREE.Vector3 | null): void {
    this.mesh.visible = !!at;
    this.t = at ? this.t + dt : 0;
    if (!at) return;
    this.mesh.position.copy(at);
    const t = this.t;
    this.seeds.forEach(([a, r, k, v], i) => {
      // Mảnh nào chưa tới lượt rơi thì giấu đi, để pháo bắt đầu từ trên cao.
      const fall = t * v * 0.42 - k;
      const y = 5.2 * (1 - (fall % 1));
      this.p.set(Math.sin(a) * r + Math.sin(t * 2.2 + a * 3) * 0.3, y, Math.cos(a) * r);
      this.q.setFromEuler(this.e.set(t * 5 * v + a, t * 3 + k * 6, a));
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(fall < 0 ? 0 : Math.min(1, y / 0.6))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Khói bụi tròn kiểu hoạt hình và vết bánh xe. */
export class Fx {
  private readonly puffs: (Puff | null)[] = Array.from({ length: MAX_PUFFS }, () => null);
  private readonly mesh: THREE.InstancedMesh;
  private readonly skids: THREE.InstancedMesh;
  private next = 0;
  private skid = 0;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  /** Chỗ đang phun khói nằm trên mặt đường nghiêng. */
  private readonly tilt = new THREE.Matrix4();
  private tilted = false;

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.08 }), MAX_PUFFS);
    this.skids = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.26, 0.75).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x2b2d3c, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      MAX_SKIDS,
    );
    for (const [m, n] of [[this.mesh, MAX_PUFFS], [this.skids, MAX_SKIDS]] as const) {
      m.frustumCulled = false;
      for (let i = 0; i < n; i++) m.setMatrixAt(i, HIDE);
      scene.add(m);
    }
    for (let i = 0; i < MAX_PUFFS; i++) this.mesh.setColorAt(i, this.c.set(0xffffff));
  }

  /** Từ giờ mọi hiệu ứng tính theo mặt đường này; null là mặt đất thường. */
  stand(t: number[] | null): void {
    this.tilted = !!t;
    if (t) this.tilt.fromArray(t);
  }

  puff(at: THREE.Vector3, v: THREE.Vector3, color: number, size: number, life = 0.5, grow = 1.6): void {
    const i = this.next++ % MAX_PUFFS;
    const q = { p: at.clone(), v: v.clone(), age: 0, life, size, grow };
    if (this.tilted) {
      q.p.applyMatrix4(this.tilt);
      const fast = q.v.length();
      q.v.transformDirection(this.tilt).multiplyScalar(fast);
    }
    this.puffs[i] = q;
    this.mesh.setColorAt(i, this.c.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  burst(at: THREE.Vector3, color: number, n: number, speed: number, size: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const v = new THREE.Vector3(Math.cos(a) * speed * Math.random(), speed * (0.3 + Math.random() * 0.7), Math.sin(a) * speed * Math.random());
      this.puff(at, v, color, size * (0.6 + Math.random() * 0.7), 0.35 + Math.random() * 0.35, 0.8);
    }
  }

  mark(x: number, y: number, z: number, yaw: number): void {
    this.m.makeRotationY(yaw).setPosition(x, y + 0.03, z);
    if (this.tilted) this.m.premultiply(this.tilt);
    this.skids.setMatrixAt(this.skid++ % MAX_SKIDS, this.m);
    this.skids.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.puffs.fill(null);
    for (let i = 0; i < MAX_SKIDS; i++) this.skids.setMatrixAt(i, HIDE);
    this.skids.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    this.puffs.forEach((q, i) => {
      if (!q) return;
      q.age += dt;
      const k = q.age / q.life;
      if (k >= 1) {
        this.puffs[i] = null;
        this.mesh.setMatrixAt(i, HIDE);
        return;
      }
      q.p.addScaledVector(q.v, dt);
      q.v.multiplyScalar(Math.exp(-3 * dt));
      const r = q.size * (0.5 + q.grow * k) * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4);
      this.m.makeScale(r, r, r).setPosition(q.p);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
