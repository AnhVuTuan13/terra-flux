import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { World } from '../../shared/sim.ts';
import { HALF_WIDTH, type Track } from '../../shared/track.ts';
import { merge, tint } from './bake.ts';
import { M, orb, toy } from './props.ts';

const FLUX = 0x4dfcd6;
const RED = 0xff3b30;
const GREEN = 0x3dff7a;
const OFF = 0x33404f;
/** Nửa bề ngang giữa hai cột, chỗ treo hộp đèn trên mỗi hàng xe, và độ cao hàng đèn. */
const WIDE = HALF_WIDTH + 1.6;
const LANE = 3.2;
const LAMP = 4.72;

function halo(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.35, '#ffffff66');
  g.addColorStop(1, '#fff0');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
/** Mặt bảng trên cổng xuất phát. */
export function board(text: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#17324a';
  c.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 64; i++) {
    c.fillStyle = i % 2 ? '#fff' : '#17324a';
    c.fillRect((i % 32) * 32, i < 32 ? 0 : 112, 32, 16);
  }
  c.fillStyle = '#ffd23f';
  c.font = '900 84px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 512, 68);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

interface Light {
  body: THREE.MeshBasicMaterial;
  glow: THREE.SpriteMaterial;
}

/** Phần sống của cổng xuất phát: ba đèn tín hiệu trên mỗi hàng xe và hai lõi Flux nạp dần rồi bung ra lúc GO. Cổng nằm trong scenery.ts. */
export class StartLights {
  readonly root = new THREE.Group();
  /** Che tên trên bảng lúc đếm, vì số đếm hiện ngay trước bảng; GO xong thì tên hiện lên. */
  private readonly cover: THREE.Mesh;
  private readonly lamps: Light[];
  private readonly cores: { at: THREE.Object3D; glow: THREE.Sprite }[];
  private readonly wave: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(scene: THREE.Scene) {
    const tex = halo();
    const body = new THREE.Mesh(merge([-LANE, LANE].map((x) => tint(new RoundedBoxGeometry(3.7, 1.1, 0.5, 2, 0.1), 0x17212e, M(x, LAMP, 0)))), toy);
    body.castShadow = true;
    this.cover = new THREE.Mesh(new THREE.PlaneGeometry(WIDE * 2 + 1, 2.3), new THREE.MeshStandardMaterial({ map: board(''), roughness: 0.6 }));
    this.cover.rotation.y = Math.PI;
    this.cover.position.set(0, 6.4, -0.22);
    const shine = (color: number, size: number): THREE.Sprite => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(size);
      return s;
    };
    this.lamps = [1.15, 0, -1.15].map((x) => {
      const mat = new THREE.MeshBasicMaterial({ color: OFF });
      const first = shine(RED, 2.4);
      for (const lane of [-LANE, LANE]) {
        const m = new THREE.Mesh(orb, mat);
        m.scale.setScalar(0.42);
        m.position.set(lane + x, LAMP, 0);
        const s = lane < 0 ? first : first.clone();
        s.position.copy(m.position);
        this.root.add(m, s);
      }
      return { body: mat, glow: first.material };
    });
    this.cores = [-WIDE, WIDE].map((x) => {
      const at = new THREE.Mesh(orb, new THREE.MeshBasicMaterial({ color: FLUX }));
      at.position.set(x, 7.95, 0);
      const s = shine(FLUX, 3);
      s.position.copy(at.position);
      this.root.add(at, s);
      return { at, glow: s };
    });
    this.wave = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 64), new THREE.MeshBasicMaterial({ color: FLUX, transparent: true, depthWrite: false }));
    this.wave.position.y = 2.4;
    this.root.add(body, this.cover, this.wave);
    this.root.visible = false;
    scene.add(this.root);
  }

  place(T: Track): void {
    const p = T.pointAt(1);
    this.root.position.set(p.x, p.y, p.z);
    this.root.rotation.y = p.yaw;
  }

  /** Trạng thái tính thẳng từ đồng hồ trận nên máy nào cũng thấy giống nhau. */
  update(w: World, k: number): void {
    const t = (w.tick - 1 + k - w.go) / 60;
    const lit = t < 0 ? Math.max(0, 4 - Math.ceil(-t)) : t < 4 ? 3 : 0;
    this.lamps.forEach((l, i) => {
      const color = i >= lit ? OFF : t < 0 ? RED : GREEN;
      l.body.color.set(color);
      l.glow.color.set(color);
      // Đèn vừa bật thì lóe mạnh rồi dịu lại.
      l.glow.opacity = i >= lit ? 0 : 0.55 + 0.45 * Math.max(0, 1 - ((t + 4) % 1) * 3);
    });
    const load = t < 0 ? Math.min(1, Math.max(0, (t + 3) / 3)) : Math.max(0.15, 1 - t);
    for (const c of this.cores) {
      c.at.scale.setScalar(0.42 + load * 0.3 + (t < 0 ? Math.sin(t * 22) * 0.05 * load : 0));
      c.glow.scale.setScalar(1.6 + load * 3 + (t >= 0 ? Math.max(0, 1 - t * 1.6) * 7 : 0));
    }
    this.cover.visible = t < 0.85;
    this.wave.visible = t >= 0 && t < 0.7;
    if (this.wave.visible) {
      const q = t / 0.7;
      this.wave.scale.setScalar(0.5 + 11 * (1 - (1 - q) ** 3));
      this.wave.material.opacity = 1 - q;
    }
  }
}
