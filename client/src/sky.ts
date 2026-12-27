import * as THREE from 'three';
import type { Falling, Mood, Theme } from './themes.ts';

/** Vòm trời hai màu đi theo camera; pha thời tiết đổi thì màu chuyển dần. */
export class Sky {
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly look: Theme;
  private readonly now = { top: new THREE.Color(), low: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(), near: 0, far: 0, power: 0, amb: 0 };
  private shown = -1;
  private moving = 0;

  constructor(scene: THREE.Scene, root: THREE.Group, sun: THREE.DirectionalLight, look: Theme) {
    this.scene = scene;
    this.sun = sun;
    this.look = look;
    const geo = new THREE.SphereGeometry(700, 24, 20);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3));
    this.dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    root.add(this.dome);
    this.blend(look.moods[0]!, 1);
  }

  private blend(m: Mood, k: number): void {
    const n = this.now;
    const c = new THREE.Color();
    n.top.lerp(c.set(m.top), k);
    n.low.lerp(c.set(m.low), k);
    n.fog.lerp(c.set(m.fog[0]), k);
    n.sun.lerp(c.set(m.sun[0]), k);
    n.near += (m.fog[1] - n.near) * k;
    n.far += (m.fog[2] - n.far) * k;
    n.power += (m.sun[1] - n.power) * k;
    n.amb += (m.amb - n.amb) * k;
    const pos = this.dome.geometry.getAttribute('position');
    const col = this.dome.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) c.lerpColors(n.low, n.top, Math.min(1, Math.max(0, pos.getY(i) / 420)) ** 0.7).toArray(col.array, i * 3);
    col.needsUpdate = true;
    this.scene.background = null;
    if (!(this.scene.fog instanceof THREE.Fog)) this.scene.fog = new THREE.Fog(0, 1, 2);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(n.fog);
    fog.near = n.near;
    fog.far = n.far;
    this.sun.color.copy(n.sun);
    this.sun.intensity = n.power;
    this.scene.environmentIntensity = n.amb;
  }

  update(dt: number, camera: THREE.Camera, phase: number): void {
    this.dome.position.copy(camera.position);
    const i = Math.min(phase, this.look.moods.length - 1);
    if (this.shown !== i) {
      this.moving = this.shown < 0 ? 0 : 3;
      this.shown = i;
    }
    if (this.moving <= 0) return;
    this.moving -= dt;
    this.blend(this.look.moods[i]!, this.moving <= 0 ? 1 : 1 - Math.exp(-dt * 2.2));
  }
}

const COLORS: Partial<Record<Falling, number[]>> = {
  storm: [0xffc4dc, 0xffe4ef, 0xff9ec4],
  sand: [0xe9bf84, 0xf6d9a8, 0xcf9a5c],
  petal: [0xffc4dc, 0xffe4ef, 0xff9ec4],
  leaf: [0xd9482b, 0xf0a52c, 0xffd76a],
  snow: [0xffffff],
  spark: [0xffffff, 0xffe9a0, 0xbfd0ff],
  mist: [0xb9a5d8, 0x8fe08a],
};
const COUNT = 420;
const BOX = 46;
const STREAKS = 70;

/** Cánh hoa, lá, tuyết, mưa: một khối hạt đi theo camera, ra khỏi khối thì vòng lại phía kia. */
export class Air {
  private readonly look: Theme;
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  /** Vệt gió: xanh là xuôi chiều xe, đỏ là ngược chiều. */
  private readonly gusts: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly from = Float32Array.from({ length: STREAKS * 3 }, () => Math.random() * BOX);
  private readonly at = Float32Array.from({ length: COUNT * 3 }, () => Math.random() * BOX);
  private kind: Falling = 'none';
  private time = 0;

  constructor(root: THREE.Group, look: Theme) {
    this.look = look;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(16, 16, 14, look.air.includes('snow') || look.air.includes('spark') ? 14 : 8, 0.6, 0, 7);
    c.fill();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.24, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, alphaTest: 0.3, opacity: 0.95 }));
    const r = new THREE.BufferGeometry();
    r.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
    this.rain = new THREE.LineSegments(r, new THREE.LineBasicMaterial({ color: 0xd4e8f7, transparent: true, opacity: 0.5 }));
    this.gusts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.06, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false }), STREAKS);
    this.gusts.visible = this.gusts.frustumCulled = false;
    root.add(this.gusts);
    this.points.frustumCulled = this.rain.frustumCulled = false;
    this.points.visible = this.rain.visible = false;
    root.add(this.points, this.rain);
  }

  private blow(dt: number, camera: THREE.Camera, wind: [number, number]): void {
    const power = Math.hypot(...wind);
    this.gusts.visible = power > 0.2;
    if (!this.gusts.visible) return;
    const [x, z] = [wind[0] / power, wind[1] / power];
    const look = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const along = look.x * x + look.z * z;
    this.gusts.material.color.set(along > 0.35 ? 0x3dff9a : along < -0.35 ? 0xff5a3d : 0xffffff);
    const p = camera.position;
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(x, z));
    const at = new THREE.Vector3();
    const size = new THREE.Vector3(1, 1, 1);
    const wrap = (v: number, c: number): number => ((((v - c + BOX / 2) % BOX) + BOX) % BOX) + c - BOX / 2;
    const f = this.from;
    for (let i = 0; i < STREAKS; i++) {
      const v = (26 + (i % 7) * 3) * Math.min(1.4, power);
      f[i * 3]! += x * v * dt;
      f[i * 3 + 2]! += z * v * dt;
      at.set(wrap(f[i * 3]!, p.x), p.y - 2.6 + (f[i * 3 + 1]! / BOX) * 9, wrap(f[i * 3 + 2]!, p.z));
      size.z = 2 + (i % 5) * 0.6;
      // Sát ống kính thì bỏ, kẻo che hết màn hình.
      size.x = size.y = at.distanceToSquared(p) < 30 ? 0.001 : 1;
      this.gusts.setMatrixAt(i, m.compose(at, turn, size));
    }
    this.gusts.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, camera: THREE.Camera, phase: number, wind: [number, number]): void {
    this.blow(dt, camera, wind);
    const kind = this.look.air[Math.min(phase, this.look.air.length - 1)]!;
    if (kind !== this.kind) {
      this.kind = kind;
      this.points.visible = kind !== 'none' && kind !== 'rain';
      this.rain.visible = kind === 'rain';
      const list = COLORS[kind];
      if (list) {
        const col = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
        const c = new THREE.Color();
        for (let i = 0; i < COUNT; i++) c.set(list[i % list.length]!).toArray(col.array, i * 3);
        col.needsUpdate = true;
        this.points.material.size = { storm: 0.62, sand: 0.42, petal: 0.24, leaf: 0.34, snow: 0.2, spark: 0.13, mist: 0.12, rain: 0, none: 0 }[kind];
      }
    }
    if (kind === 'none') return;
    this.time += dt;
    const fall = { storm: 2.2, sand: 0.5, petal: 1.4, leaf: 1.8, snow: 2.6, rain: 34, spark: -0.5, mist: -0.4, none: 0 }[kind];
    const p = camera.position;
    const wrap = (v: number, c: number): number => ((((v - c + BOX / 2) % BOX) + BOX) % BOX) + c - BOX / 2;
    const line = kind === 'rain';
    const attr = (line ? this.rain : this.points).geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = attr.array;
    // Gió trong game mạnh thì lá bay nhanh thấy rõ hướng.
    const gust = kind === 'leaf' ? 4 : kind === 'sand' ? 11 : 1;
    const drift = kind === 'storm' ? 5 : 0.5;
    for (let i = 0; i < COUNT; i++) {
      const sway = line ? 0 : Math.sin(this.time * 1.3 + i) * 0.9;
      this.at[i * 3]! += (sway + drift + wind[0] * gust) * dt;
      this.at[i * 3 + 1]! -= (fall + (i % 5) * fall * 0.08) * dt;
      this.at[i * 3 + 2]! += (sway * 0.6 + wind[1] * gust) * dt;
      const x = wrap(this.at[i * 3]!, p.x);
      const y = wrap(this.at[i * 3 + 1]!, p.y + 6);
      const z = wrap(this.at[i * 3 + 2]!, p.z);
      if (line) out.set([x, y, z, x + 0.03, y + 0.9, z], i * 6);
      else out.set([x, y, z], i * 3);
    }
    attr.needsUpdate = true;
  }
}
