import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DRIVER_IDS, GEAR_IDS, KART_IDS, KIT_IDS, type DriverId, type GearId, type KartId, type KitId, type Look } from '../../shared/net.ts';
import { CARS } from './cars.ts';
import { DRIVERS } from './drivers.ts';
import { GEARS, KITS } from './gear.ts';
import { Kart, type KartInput } from './kart.ts';

const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#c')!, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fdcf5);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const sun = new THREE.DirectionalLight(0xfff0d0, 2.6);
sun.position.set(5, 9, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
sun.shadow.normalBias = 0.03;
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x7cc84a, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.1;
floor.receiveShadow = true;
scene.add(floor);
scene.fog = new THREE.Fog(0x9fdcf5, 18, 48);

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.maxPolarAngle = 1.5;
orbit.minDistance = 3;
orbit.maxDistance = 20;

/** Mỗi trang bày cả một bộ sưu tập cạnh nhau. */
type Page = 'driver' | 'kart' | 'gear' | 'kit';
const PAGES: Record<Page, { label: string; ids: readonly string[]; name: (id: string) => string }> = {
  driver: { label: 'Nhân vật', ids: DRIVER_IDS, name: (id) => DRIVERS[id as DriverId].name },
  kart: { label: 'Xe', ids: KART_IDS, name: (id) => CARS[id as KartId].name },
  gear: { label: 'Phụ kiện nhân vật', ids: GEAR_IDS, name: (id) => GEARS[id as GearId].name },
  kit: { label: 'Phụ kiện xe', ids: KIT_IDS, name: (id) => KITS[id as KitId].name },
};
const COLORS = [0xffc414, 0x18b7a6, 0xf0433a, 0x3e8bff, 0xff7fb0, 0x8b5cf0, 0xff8a1f, 0x62c93a, 0xffc414];
const base: Look = {
  driver: (query.get('driver') as DriverId | null) ?? 'cao',
  kart: (query.get('kart') as KartId | null) ?? 'classic',
  gear: (query.get('gear') as GearId | null) ?? 'none',
  kit: (query.get('kit') as KitId | null) ?? 'none',
};
let page = (query.get('page') as Page | null) ?? 'driver';
let karts: Kart[] = [];
let wide = 10;
const yaw = Number(query.get('yaw') ?? 0.5);
const STEP = 3;
function lay(): void {
  for (const k of karts) k.root.removeFromParent();
  const ids = query.get('only')?.split(',') ?? PAGES[page].ids;
  const cols = Number(query.get('cols') ?? (ids.length > 5 ? Math.ceil(ids.length / 2) : ids.length));
  karts = ids.map((id, i) => {
    const kart = new Kart({ ...base, [page]: id }, COLORS[i % 9]!, (i % 8) + 1);
    const row = Math.floor(i / cols);
    const n = Math.min(cols, ids.length - row * cols);
    kart.root.position.set(((n - 1) / 2 - (i % cols)) * -STEP, 0, -row * 4.4);
    kart.root.rotation.y = yaw;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.1, 48), new THREE.MeshStandardMaterial({ color: 0xfff6e2, roughness: 0.8 }));
    pad.position.y = -0.05;
    pad.receiveShadow = true;
    kart.root.add(pad);
    scene.add(kart.root);
    return kart;
  });
  wide = cols * STEP;
  frame();
}

const ACTS: Record<string, KartInput> = {
  'Đứng yên': { steer: 0, speed: 0, drift: 0, boost: false },
  'Chạy': { steer: 0, speed: 22, drift: 0, boost: false },
  'Drift': { steer: 1, speed: 22, drift: 1, boost: false },
  'Tăng tốc': { steer: 0, speed: 34, drift: 0, boost: true },
  'Bị va': { steer: 0, speed: 6, drift: 0, boost: false, bump: 1 },
  'Ăn mừng': { steer: 0, speed: 4, drift: 0, boost: false, cheer: true },
  'Thắng cuộc': { steer: 0, speed: 4, drift: 0, boost: false, cheer: true, cup: true },
  'Tiếc nuối': { steer: 0, speed: 4, drift: 0, boost: false, sad: true },
};
let act = query.get('act') ?? 'Chạy';

function frame(): void {
  orbit.target.set(0, 1, 0);
  const dist = Math.max(wide / camera.aspect, 3.4) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  camera.position.set(0, 1 + dist * Number(query.get('high') ?? 0.3), dist);
}

function buttons(host: string, items: [string, string][], current: () => string, pick: (k: string) => void): void {
  const el = document.querySelector(host)!;
  const all = items.map(([key, label]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = () => {
      pick(key);
      sync();
    };
    el.append(b);
    return [key, b] as const;
  });
  const sync = (): void => all.forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === current())));
  sync();
}
buttons('#who', (Object.keys(PAGES) as Page[]).map((k): [string, string] => [k, PAGES[k].label]), () => page, (k) => {
  page = k as Page;
  lay();
});
buttons('#act', Object.keys(ACTS).map((k): [string, string] => [k, k]), () => act, (k) => (act = k));

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  frame();
}
addEventListener('resize', resize);
resize();
lay();

const still = query.has('still');
const timer = new THREE.Timer();
timer.connect(document);
let frames = 0;
renderer.setAnimationLoop(() => {
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.05);
  const inp = ACTS[act] ?? ACTS['Chạy']!;
  for (const k of karts) {
    k.update(dt, inp.drift ? { ...inp, steer: 0.75 + Math.sin(performance.now() / 700) * 0.25 } : inp);
    if (!still) k.root.rotation.y += dt * 0.35;
  }
  orbit.update();
  renderer.render(scene, camera);
  if (++frames === 40) {
    document.body.dataset.ready = '1';
    document.body.dataset.info = JSON.stringify({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, karts: karts.length });
  }
});
