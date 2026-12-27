import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Kart, type KartInput } from '../client/src/kart.ts';
import { DRIVER_IDS, GEAR_IDS, KART_IDS, KIT_IDS, type Look } from '../shared/net.ts';

const base: Look = { driver: 'cao', kart: 'classic', gear: 'racer', kit: 'none' };
const size = (k: Kart): { tris: number; box: THREE.Vector3; calls: number } => {
  let tris = 0;
  let calls = 0;
  k.root.updateMatrixWorld(true);
  k.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    calls++;
    const g = o.geometry as THREE.BufferGeometry;
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    for (const v of g.getAttribute('position').array as Float32Array) if (!Number.isFinite(v)) throw new Error('đỉnh hỏng');
  });
  return { tris, calls, box: new THREE.Box3().setFromObject(k.root).getSize(new THREE.Vector3()) };
};
const ACTS: KartInput[] = [
  { steer: 0, speed: 0, drift: 0, boost: false },
  { steer: 1, speed: 25, drift: 1, boost: false },
  { steer: -1, speed: 40, drift: 0, boost: true },
  { steer: 0, speed: -4, drift: 0, boost: false, bump: 1 },
  { steer: 0, speed: 10, drift: 0, boost: false, cheer: true, cup: true },
  { steer: 0, speed: 10, drift: 0, boost: false, sad: true },
];

describe('xe và nhân vật', () => {
  it('mọi cặp nhân vật với xe, mọi phụ kiện đều dựng được, không quá nặng', () => {
    const all: Look[] = [
      ...DRIVER_IDS.flatMap((driver) => KART_IDS.map((kart) => ({ ...base, driver, kart }))),
      ...DRIVER_IDS.flatMap((driver) => GEAR_IDS.map((gear) => ({ ...base, driver, gear }))),
      ...KART_IDS.flatMap((kart) => KIT_IDS.map((kit) => ({ ...base, kart, kit }))),
    ];
    for (const look of all) {
      const k = new Kart(look, 0xffc414, 8);
      const q = size(k);
      const name = Object.values(look).join(' ');
      expect(q.tris, name).toBeLessThan(80_000);
      expect(q.calls, name).toBeLessThan(48);
      // Xe nào cũng cỡ như nhau, vì va chạm tính chung một bán kính.
      expect(q.box.x, name).toBeGreaterThan(1.8);
      expect(q.box.x, name).toBeLessThan(2.75);
      expect(q.box.z, name).toBeLessThan(3.6);
      k.dispose();
    }
  }, 60_000);
  it('động tác nào cũng chạy, bánh chạm đất và tay luôn có vị trí', () => {
    for (const driver of DRIVER_IDS) {
      const k = new Kart({ ...base, driver, gear: 'halloween' }, 0x3e8bff);
      for (const a of ACTS) {
        for (let i = 0; i < 40; i++) k.update(1 / 60, a);
        k.root.updateMatrixWorld(true);
        k.root.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true));
        expect(Math.abs(new THREE.Box3().setFromObject(k.root, true).min.y)).toBeLessThan(0.12);
      }
    }
  });
});
