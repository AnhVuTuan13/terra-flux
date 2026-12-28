import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BLOCKS, depotX, HAUL, SPOTS } from '../../shared/haul.ts';
import { merge, tint } from './bake.ts';
import { blob, cyl, M, toy, turn } from './props.ts';
import { TEAM_COLORS } from './teams.ts';
import type { Theme } from './themes.ts';

const { halfX, halfZ, depotR, blockR } = HAUL;
const css = (n: number, a = 1): string => `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;

/** Mặt sân vẽ sẵn một tấm: hai nửa màu hai đội, dải hàng ở giữa, vạch chỉ đường về kho. */
function paint(look: Theme): THREE.CanvasTexture {
  const k = 9;
  const cv = document.createElement('canvas');
  cv.width = halfX * 2 * k;
  cv.height = halfZ * 2 * k;
  const c = cv.getContext('2d')!;
  c.scale(k, k);
  c.translate(halfX, halfZ);
  c.fillStyle = css(look.road[0]);
  c.fillRect(-halfX, -halfZ, halfX * 2, halfZ * 2);
  // Ô sáng tối xen kẽ để thấy được tốc độ khi chạy.
  c.fillStyle = 'rgba(255,255,255,.045)';
  for (let x = 0; x < 22; x++) for (let z = 0; z < 13; z++) if ((x + z) % 2) c.fillRect(x * 10 - halfX, z * 10 - halfZ, 10, 10);
  for (const t of [0, 1]) {
    const x = depotX(t);
    const g = c.createLinearGradient(x, 0, x * 0.25, 0);
    g.addColorStop(0, css(TEAM_COLORS[t]!, 0.34));
    g.addColorStop(1, css(TEAM_COLORS[t]!, 0));
    c.fillStyle = g;
    c.fillRect(t ? 0 : -halfX, -halfZ, halfX, halfZ * 2);
    c.beginPath();
    c.arc(x, 0, depotR, 0, 7);
    c.fillStyle = css(TEAM_COLORS[t]!, 0.75);
    c.fill();
    c.lineWidth = 1.1;
    c.strokeStyle = '#fff';
    c.stroke();
    // Mũi tên về kho.
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 1.5;
    c.lineCap = c.lineJoin = 'round';
    const way = t ? 1 : -1;
    for (const at of [34, 46, 58]) {
      c.beginPath();
      c.moveTo(way * at, -4);
      c.lineTo(way * (at + 4), 0);
      c.lineTo(way * at, 4);
      c.stroke();
    }
  }
  c.strokeStyle = 'rgba(255,255,255,.8)';
  c.lineWidth = 0.7;
  c.setLineDash([4, 3]);
  c.beginPath();
  c.moveTo(0, -halfZ);
  c.lineTo(0, halfZ);
  c.stroke();
  c.setLineDash([]);
  for (const [x, z] of SPOTS) {
    c.beginPath();
    c.arc(x, z, 2.2, 0, 7);
    c.fillStyle = 'rgba(255,210,63,.28)';
    c.fill();
    c.strokeStyle = 'rgba(255,210,63,.8)';
    c.lineWidth = 0.35;
    c.stroke();
  }
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Cột sáng mờ dần lên cao. */
function beam(color: number): THREE.Mesh {
  const cv = document.createElement('canvas');
  cv.width = 4;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,.62)');
  c.fillStyle = g;
  c.fillRect(0, 0, 4, 128);
  const map = new THREE.CanvasTexture(cv);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(depotR, depotR, 34, 40, 1, true).translate(0, 17, 0), new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.renderOrder = 3;
  return m;
}

/** Sân của Cargo Clash: mặt sân, rào, khối cản, hai kho. */
export function arena(look: Theme): THREE.Object3D[] {
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat);
    m.position.y = y;
    m.receiveShadow = true;
    return m;
  };
  const grass = flat(new THREE.CircleGeometry(620, 48), new THREE.MeshStandardMaterial({ color: look.grass, roughness: 1 }), -0.12);
  const floor = flat(new THREE.PlaneGeometry(halfX * 2, halfZ * 2), new THREE.MeshStandardMaterial({ map: paint(look), roughness: 0.85 }), 0);

  // Rào: nửa sân của đội nào thì mang màu đội đó.
  const parts: THREE.BufferGeometry[] = [];
  const post = new RoundedBoxGeometry(4.7, 1.1, 0.7, 2, 0.2);
  const fence = (x: number, z: number, yaw: number, i: number): void => void parts.push(tint(post, i % 2 ? 0xffffff : TEAM_COLORS[x > 0 ? 1 : 0]!, M(x, 0.55, z, 1, 1, 1, yaw)));
  for (let i = 0; i < 44; i++) for (const s of [-1, 1]) fence(-halfX + 2.5 + i * 5, s * (halfZ + 0.3), 0, i);
  for (let i = 0; i < 26; i++) for (const s of [-1, 1]) fence(s * (halfX + 0.3), -halfZ + 2.5 + i * 5, Math.PI / 2, i);
  // Khối cản thấp hơn camera để không che xe.
  for (const [x, z] of BLOCKS) {
    parts.push(tint(cyl(blockR, blockR, 1.5, 36), 0x2b3a55, M(x, 0.75, z)), tint(cyl(blockR - 0.5, blockR - 0.1, 0.5, 36), 0x7ed04b, M(x, 1.7, z)));
    parts.push(...turn(16, (a, i) => tint(new RoundedBoxGeometry(2.1, 0.8, 0.35, 2, 0.12), i % 2 ? 0xffc414 : 0xffffff, M(x + Math.sin(a) * blockR, 0.8, z + Math.cos(a) * blockR, 1, 1, 1, a))));
    parts.push(...turn(5, (a, i) => tint(blob, i % 2 ? 0x57b84c : 0x3f9f45, M(x + Math.sin(a) * 2.6, 1.9, z + Math.cos(a) * 2.6, 1.3, 0.75, 1.3))));
  }
  const solid = new THREE.Mesh(merge(parts), toy);
  solid.castShadow = solid.receiveShadow = true;

  return [grass, floor, solid, ...[0, 1].map((t) => {
    const b = beam(TEAM_COLORS[t]!);
    b.position.x = depotX(t);
    return b;
  })];
}
/** Chỗ này có nằm ngoài sân đủ xa để trồng cây không. */
export const outside = (x: number, z: number): boolean => Math.abs(x) > halfX + 6 || Math.abs(z) > halfZ + 6;
