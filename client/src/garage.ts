import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DriverId } from '../../shared/net.ts';
import { DRIVERS } from './drivers.ts';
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

const ids = Object.keys(DRIVERS) as DriverId[];
const karts = ids.map((id, i) => {
  const kart = new Kart(id);
  kart.root.position.x = (1.5 - i) * 2.7;
  kart.root.rotation.y = Number(query.get('yaw') ?? 0.5);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.1, 48), new THREE.MeshStandardMaterial({ color: 0xfff6e2, roughness: 0.8 }));
  pad.position.y = -0.05;
  pad.receiveShadow = true;
  kart.root.add(pad);
  scene.add(kart.root);
  return kart;
});

const ACTS: Record<string, KartInput> = {
  'Đứng yên': { steer: 0, speed: 0, drift: 0, boost: false },
  'Chạy': { steer: 0, speed: 22, drift: 0, boost: false },
  'Drift': { steer: 1, speed: 22, drift: 1, boost: false },
  'Tăng tốc': { steer: 0, speed: 34, drift: 0, boost: true },
};
let act = query.get('act') ?? 'Chạy';
let who = query.get('who') ?? 'all';

function frame(): void {
  const one = ids.indexOf(who as DriverId);
  karts.forEach((k, i) => (k.root.visible = one < 0 || i === one));
  const x = one < 0 ? 0 : karts[one]!.root.position.x;
  orbit.target.set(x, 0.95, 0);
  const wide = one < 0 ? 11.5 : 3.6;
  const dist = wide / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, one < 0 ? 9 : 1));
  camera.position.set(x, 0.95 + dist * 0.24, dist);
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
buttons('#who', [['all', 'Cả bốn'], ...ids.map((i): [string, string] => [i, DRIVERS[i].name])], () => who, (k) => {
  who = k;
  frame();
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
  if (++frames === 40) document.body.dataset.ready = '1';
});
