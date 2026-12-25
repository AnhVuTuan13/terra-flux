import { describe, expect, it } from 'vitest';
import { think } from '../shared/bot.ts';
import { MODES, pack, teamOf, teamScores, unpack, type Mode } from '../shared/net.ts';
import { BOOST, createWorld, DRIFT, GAS, HOOK, LAPS, order, speedOf, step, WALL, type World } from '../shared/sim.ts';
import { ANCHORS, along, GAP, HALF_WIDTH, LENGTH, locate, pointAt } from '../shared/track.ts';

/** Một thế giới đã xuất phát, xe 0 đặt tại (s, d) chạy dọc đường với tốc độ v. */
function at(s: number, v: number, teams = [0], d = 0): World {
  const w = createWorld(teams);
  w.go = 0;
  put(w, 0, s, v, d);
  return w;
}
function put(w: World, i: number, s: number, v: number, d = 0): void {
  const p = pointAt(s, d);
  Object.assign(w.cars[i]!, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * v, vz: Math.cos(p.yaw) * v, s, d });
}
function run(w: World, ticks: number, btn: number, steer = 0): void {
  for (let i = 0; i < ticks; i++) {
    w.cars[0]!.btn = btn;
    w.cars[0]!.steer = steer;
    step(w);
  }
}

describe('đường đua', () => {
  it('khép kín và không chồng lên chính nó', () => {
    const a = pointAt(LENGTH - 0.01);
    const b = pointAt(0);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1);
    let near = Infinity;
    for (let s = 0; s < LENGTH; s += 4) {
      const m = pointAt(s);
      for (let q = s + 60; q < LENGTH; q += 4) {
        if (Math.abs(along(q, s)) < 60) continue;
        const n = pointAt(q);
        near = Math.min(near, Math.hypot(m.x - n.x, m.z - n.z));
      }
    }
    expect(near).toBeGreaterThan(HALF_WIDTH * 2 + 8);
  });
  it('locate là phép ngược của pointAt', () => {
    for (let s = 0; s < LENGTH; s += 7.3) {
      for (const d of [-6, 0, 6]) {
        const p = pointAt(s, d);
        const r = locate(p.x, p.z, s + 3);
        expect(Math.abs(along(r.s, s))).toBeLessThan(0.15);
        expect(Math.abs(r.d - d)).toBeLessThan(0.1);
      }
    }
  });
});

describe('lái xe', () => {
  it('bẻ phải thì xe lệch phải', () => {
    const w = at(10, 25);
    run(w, 30, GAS, 1);
    expect(w.cars[0]!.d).toBeGreaterThan(1);
  });
  it('drift nạp Flux, thả ra được tăng tốc ngắn', () => {
    const w = at(10, 28, [0], -6);
    run(w, 50, GAS | DRIFT, 0.4);
    const c = w.cars[0]!;
    expect(c.drift).toBe(1);
    expect(c.flux).toBeGreaterThan(38);
    run(w, 1, GAS, 0);
    expect(c.mini).toBeGreaterThan(0.4);
  });
  it('tăng tốc nhanh hơn hẳn và tốn Flux', () => {
    const a = at(10, 28);
    const b = at(10, 28);
    b.cars[0]!.flux = 100;
    run(a, 90, GAS);
    run(b, 90, GAS | BOOST);
    expect(speedOf(b.cars[0]!) - speedOf(a.cars[0]!)).toBeGreaterThan(6);
    expect(b.cars[0]!.flux).toBeLessThan(65);
  });
  it('tì đầu vào rào thì tự xoay ra, không kẹt', () => {
    const w = at(10, 0, [0], 6);
    w.cars[0]!.yaw -= Math.PI / 2;
    run(w, 240, GAS);
    expect(speedOf(w.cars[0]!)).toBeGreaterThan(20);
  });
  it('không bao giờ ra khỏi rào', () => {
    const w = at(10, 30);
    for (let i = 0; i < 900; i++) {
      run(w, 1, GAS | BOOST, i % 200 < 100 ? 1 : -1);
      expect(Math.abs(w.cars[0]!.d)).toBeLessThanOrEqual(HALF_WIDTH - 0.99);
    }
  });
});

describe('vực', () => {
  const cross = (btn: number, flux: number): boolean => {
    const w = at(GAP.from - 45, 29);
    w.cars[0]!.flux = flux;
    for (let i = 0; i < 240; i++) {
      run(w, 1, btn);
      if (w.cars[0]!.dead) return false;
    }
    return true;
  };
  it('chạy thường thì rơi, tăng tốc hoặc đu bóng thì qua', () => {
    expect(cross(GAS, 0)).toBe(false);
    expect(cross(GAS | BOOST, 100)).toBe(true);
    // Phím móc phải bấm khi đã tới tầm.
    const w = at(GAP.from - 20, 26);
    run(w, 5, GAS);
    for (let i = 0; i < 200; i++) {
      run(w, 1, GAS | HOOK);
      expect(w.cars[0]!.dead).toBe(0);
    }
    expect(along(w.cars[0]!.s, GAP.to)).toBeGreaterThan(0);
  });
  it('rơi thì được đặt lại bên kia', () => {
    const w = at(GAP.from - 45, 20);
    run(w, 60 * 8, GAS);
    expect(w.cars[0]!.dead).toBe(0);
    expect(along(w.cars[0]!.s, GAP.to)).toBeGreaterThan(0);
  });
});

describe('móc kéo và gờ chắn', () => {
  it('đu bóng ở mọi khúc cua giữ được tốc độ, nạp Flux và không chạm rào', () => {
    for (const a of ANCHORS.filter((q) => q.kind === 'corner')) {
      const w = at(a.from + 1, 29, [0], 1);
      run(w, 1, GAS);
      let low = 99;
      for (let i = 0; i < 300 && along(a.to, w.cars[0]!.s) > 0; i++) {
        run(w, 1, GAS | HOOK);
        low = Math.min(low, Math.hypot(w.cars[0]!.vx, w.cars[0]!.vz));
      }
      expect(low).toBeGreaterThan(27);
      expect(w.cars[0]!.bumpAt).toBeLessThan(0);
      expect(w.cars[0]!.flux).toBeGreaterThan(45);
    }
  });
  it('móc xe đối thủ thì cướp đà và Flux; đồng đội không bị hại', () => {
    const race = (team: number): World => {
      const w = at(10, 26, [0, team]);
      put(w, 1, 30, 26);
      w.cars.forEach((c) => (c.flux = 50));
      w.cars[1]!.btn = GAS;
      run(w, 40, GAS | HOOK);
      return w;
    };
    const foe = race(1);
    const mate = race(0);
    expect(speedOf(foe.cars[0]!)).toBeGreaterThan(speedOf(foe.cars[1]!) + 4);
    expect(foe.cars[1]!.flux).toBeLessThan(45);
    expect(mate.cars[1]!.flux).toBeGreaterThan(50);
    expect(speedOf(mate.cars[1]!)).toBeGreaterThan(speedOf(foe.cars[1]!) + 3);
  });
  it('gờ chắn cản đối thủ, tha đồng đội, và tốn Flux', () => {
    const race = (team: number): World => {
      const w = at(40, 25, [0, team]);
      put(w, 1, 10, 25);
      w.cars[0]!.flux = 60;
      w.cars[1]!.btn = GAS;
      run(w, 1, GAS | WALL);
      expect(w.walls).toHaveLength(1);
      expect(w.cars[0]!.flux).toBeLessThan(32);
      run(w, 75, GAS);
      return w;
    };
    expect(race(1).cars[1]!.bump).toBe(14);
    expect(race(0).cars[1]!.bump).toBe(0);
  });
});

describe('cả trận', () => {
  it.each(Object.keys(MODES) as Mode[])('xe máy chạy hết trận, chế độ %s', (mode) => {
    const w = createWorld(Array.from({ length: MODES[mode].cars }, (_, i) => teamOf(mode, i)));
    while (w.tick < 60 * 180 && w.cars.some((c) => !c.done)) {
      w.cars.forEach((_, i) => think(w, i, i / 8));
      step(w);
    }
    expect(w.cars.every((c) => c.done > 0 && c.prog >= LAPS * LENGTH)).toBe(true);
    const o = order(w);
    for (let i = 1; i < o.length; i++) expect(w.cars[o[i]!]!.done).toBeGreaterThanOrEqual(w.cars[o[i - 1]!]!.done);
  });
  it('gói rồi mở gói cho ra đúng thế giới và chạy tiếp gần như y hệt', () => {
    const w = createWorld([0, 1, 2, 3]);
    for (let i = 0; i < 900; i++) {
      w.cars.forEach((_, j) => think(w, j, 0.5));
      step(w);
    }
    const c = unpack(JSON.parse(JSON.stringify(pack(w))));
    for (let i = 0; i < 12; i++) {
      step(w);
      step(c);
    }
    w.cars.forEach((a, i) => expect(Math.hypot(a.x - c.cars[i]!.x, a.z - c.cars[i]!.z)).toBeLessThan(0.05));
  });
  it('cộng điểm đội theo thứ hạng', () => {
    expect(teamScores([0, 3, 2, 1], [0, 0, 1, 1])).toEqual([{ team: 0, points: 15 }, { team: 1, points: 14 }]);
  });
});
