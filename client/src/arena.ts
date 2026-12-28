import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { depotX, HAUL, YARDS, type Yard } from '../../shared/haul.ts';
import type { MapId, YardId } from '../../shared/maps.ts';
import { merge, tint } from './bake.ts';
import { blob, box, cyl, M, toy, turn } from './props.ts';
import { TEAM_COLORS } from './teams.ts';
import type { Theme } from './themes.ts';

const { halfX, halfZ, depotR } = HAUL;
const css = (n: number, a = 1): string => `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;

/** Mặt sân vẽ sẵn một tấm: hai nửa màu hai đội, dải hàng ở giữa, vạch chỉ đường về kho. */
function paint(look: Theme, yard: Yard): THREE.CanvasTexture {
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
  // Vạch vàng quanh chân dãy container để thấy mép từ xa.
  c.strokeStyle = 'rgba(255,196,20,.85)';
  c.lineWidth = 0.6;
  for (const [x, z, hx, hz] of yard.stacks) c.strokeRect(x - hx - 0.9, z - hz - 0.9, hx * 2 + 1.8, hz * 2 + 1.8);
  c.strokeStyle = 'rgba(255,255,255,.8)';
  c.lineWidth = 0.7;
  c.setLineDash([4, 3]);
  c.beginPath();
  c.moveTo(0, -halfZ);
  c.lineTo(0, halfZ);
  c.stroke();
  c.setLineDash([]);
  for (const [x, z] of yard.spots) {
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

const PAINTS = [0xff9d3c, 0x2fb7a3, 0xffd23f, 0x9a6be0, 0xf4f1e6];
/** Một container dọc trục x, tâm đáy ở (x, y, z). */
function crate(x: number, y: number, z: number, long: number, high: number, wide: number, color: number): THREE.BufferGeometry[] {
  const dark = new THREE.Color(color).multiplyScalar(0.72);
  return [
    tint(box(long, high, wide, 0.12), color, M(x, y + high / 2, z)),
    // Gân tôn hai bên và khung hai đầu.
    ...Array.from({ length: 9 }, (_, i) => tint(new THREE.BoxGeometry(0.28, high * 0.72, wide + 0.12), dark, M(x + ((i - 4) * long) / 10, y + high / 2, z))),
    ...[-1, 1].map((q) => tint(new THREE.BoxGeometry(0.35, high + 0.06, wide + 0.16), dark, M(x + q * (long / 2 - 0.2), y + high / 2, z))),
  ];
}
/** Bến cảng quanh sân: bãi container một bên, biển, cần cẩu và tàu một bên. Chỉ để nhìn. */
function harbor(look: Theme): THREE.Object3D[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) for (const row of [0, 1]) for (let up = 0; up < 1 + ((i * 5 + row * 3) % 4); up++) parts.push(...crate((i - 4) * 27, up * 5, -(halfZ + 16 + row * 9), 24, 5, 7, PAINTS[(i * 2 + row + up * 3) % PAINTS.length]!));
  // Tàu hàng.
  const deep = halfZ + 42;
  parts.push(tint(box(150, 12, 24, 3), 0x27405e, M(0, 3, deep)), tint(box(151, 1.4, 24.6, 0.6), 0xffffff, M(0, 8.6, deep)), tint(box(14, 20, 18, 1), 0xf4f1e6, M(-62, 18, deep)), tint(cyl(2.4, 2.8, 8, 16), 0xff9d3c, M(-64, 31, deep)));
  for (let i = 0; i < 4; i++) for (const row of [-1, 0, 1]) for (let up = 0; up < 1 + ((i + row + 4) % 3); up++) parts.push(...crate(-36 + i * 27, 9 + up * 5, deep + row * 7.4, 24, 5, 7, PAINTS[(i + row + up * 2 + 6) % PAINTS.length]!));
  // Cần cẩu: bốn chân, dầm vươn ra tàu.
  for (const x of [-70, 0, 70]) {
    for (const a of [-8, 8]) for (const b of [0, 16]) parts.push(tint(box(1.6, 34, 1.6, 0.3), 0xffc414, M(x + a, 17, halfZ + 8 + b)));
    parts.push(
      tint(box(18, 2, 2, 0.4), 0xffc414, M(x, 24, halfZ + 8)),
      tint(box(18, 2, 2, 0.4), 0xffc414, M(x, 24, halfZ + 24)),
      ...[-3, 3].map((a) => tint(box(1.8, 2, 66, 0.4), 0xffc414, M(x + a, 35, halfZ + 32))),
      tint(box(7, 4.5, 7, 0.6), 0xf4f1e6, M(x, 38, halfZ + 14)),
      tint(box(8, 1.2, 4, 0.3), 0x2b3a55, M(x, 31, halfZ + 44)),
    );
  }
  const solid = new THREE.Mesh(merge(parts), toy);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1200, 560).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.water, roughness: 0.35 }));
  sea.position.set(0, -0.06, halfZ + 28 + 280);
  return [solid, sea];
}

/** Sân của Tranh hàng: mặt sân, rào, vật cản, hai kho. */
export function arena(look: Theme, id: YardId): THREE.Object3D[] {
  const yard = YARDS[id];
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), mat);
    m.position.y = y;
    m.receiveShadow = true;
    return m;
  };
  const grass = flat(new THREE.CircleGeometry(620, 48), new THREE.MeshStandardMaterial({ color: look.grass, roughness: 1 }), -0.12);
  const floor = flat(new THREE.PlaneGeometry(halfX * 2, halfZ * 2), new THREE.MeshStandardMaterial({ map: paint(look, yard), roughness: 0.85 }), 0);

  // Rào: nửa sân của đội nào thì mang màu đội đó.
  const parts: THREE.BufferGeometry[] = [];
  const post = new RoundedBoxGeometry(4.7, 1.1, 0.7, 2, 0.2);
  const fence = (x: number, z: number, yaw: number, i: number): void => void parts.push(tint(post, i % 2 ? 0xffffff : TEAM_COLORS[x > 0 ? 1 : 0]!, M(x, 0.55, z, 1, 1, 1, yaw)));
  for (let i = 0; i < 44; i++) for (const s of [-1, 1]) fence(-halfX + 2.5 + i * 5, s * (halfZ + 0.3), 0, i);
  for (let i = 0; i < 26; i++) for (const s of [-1, 1]) fence(s * (halfX + 0.3), -halfZ + 2.5 + i * 5, Math.PI / 2, i);
  // Vật cản thấp hơn camera để không che xe và hàng.
  yard.stacks.forEach(([x, z, hx, hz], i) => {
    for (const a of [0, 1]) for (const b of [0, 1]) parts.push(...crate(x + (a - 0.5) * hx, 0, z + (b - 0.5) * hz, hx - 0.15, 1.7, hz - 0.15, PAINTS[(i * 3 + a * 2 + b) % PAINTS.length]!));
  });
  for (const [x, z, blockR] of yard.posts) {
    parts.push(tint(cyl(blockR, blockR, 1.5, 36), 0x2b3a55, M(x, 0.75, z)), tint(cyl(blockR - 0.5, blockR - 0.1, 0.5, 36), 0x7ed04b, M(x, 1.7, z)));
    parts.push(...turn(16, (a, i) => tint(new RoundedBoxGeometry(2.1, 0.8, 0.35, 2, 0.12), i % 2 ? 0xffc414 : 0xffffff, M(x + Math.sin(a) * blockR, 0.8, z + Math.cos(a) * blockR, 1, 1, 1, a))));
    parts.push(...turn(5, (a, i) => tint(blob, i % 2 ? 0x57b84c : 0x3f9f45, M(x + Math.sin(a) * 2.6, 1.9, z + Math.cos(a) * 2.6, 1.3, 0.75, 1.3))));
  }
  const solid = new THREE.Mesh(merge(parts), toy);
  solid.castShadow = solid.receiveShadow = true;

  return [grass, floor, solid, ...(id === 'cang' ? harbor(look) : []), ...[0, 1].map((t) => {
    const b = beam(TEAM_COLORS[t]!);
    b.position.x = depotX(t);
    return b;
  })];
}
/** Chỗ này có nằm ngoài sân đủ xa để trồng cây không; cảng thì chừa bãi container và biển. */
export const outside = (id: MapId, x: number, z: number): boolean => (id !== 'cang' || (z < halfZ + 6 && (z > -halfZ - 6 || z < -halfZ - 40))) && (Math.abs(x) > halfX + 6 || Math.abs(z) > halfZ + 6);
