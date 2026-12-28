import { describe, expect, it } from 'vitest';
import { think } from '../shared/bot.ts';
import { MODES, pack, teamOf, teamScores, unpack, type Mode } from '../shared/net.ts';
import { BALL, BEE, BOLT, BOOST, BRAKE, createWorld, DRIFT, GAS, GRACE, HOOK, ITEM, LAPS, order, QUAKE, retire, settled, SHIELD, speedOf, step, TRAP, TUNE, TURBO, WALL, type World } from '../shared/sim.ts';
import { spotAt, weatherAt, windAt } from '../shared/hazards.ts';
import { MAP_IDS, type MapId } from '../shared/maps.ts';
import { HALF_WIDTH, trackOf } from '../shared/track.ts';

/** Phần lớn kiểm thử chạy trên bản đồ Mùa xuân. */
const X = trackOf('xuan');
const CRATES = X.crates;
const ANCHORS = X.anchors;
const GAP = X.gaps[0]!;

/** Một thế giới đã xuất phát, xe 0 đặt tại (s, d) chạy dọc đường với tốc độ v. */
function at(s: number, v: number, teams = [0], d = 0, map: MapId = 'xuan'): World {
  const w = createWorld(teams, map);
  w.go = 0;
  put(w, 0, s, v, d);
  return w;
}
function put(w: World, i: number, s: number, v: number, d = 0): void {
  const p = trackOf(w.map).pointAt(s, d);
  Object.assign(w.cars[i]!, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * v, vz: Math.cos(p.yaw) * v, s, d });
}
function run(w: World, ticks: number, btn: number, steer = 0): void {
  for (let i = 0; i < ticks; i++) {
    w.cars[0]!.btn = btn;
    w.cars[0]!.steer = steer;
    step(w);
  }
}

describe.each(MAP_IDS)('đường đua %s', (id) => {
  const T = trackOf(id);
  const L = T.length;
  it('khép kín và không chồng lên chính nó', () => {
    const a = T.pointAt(L - 0.01);
    const b = T.pointAt(0);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.1);
    let near = Infinity;
    for (let s = 0; s < L; s += 4) {
      const m = T.pointAt(s);
      for (let q = s + 60; q < L; q += 4) {
        if (Math.abs(T.along(q, s)) < 60) continue;
        const n = T.pointAt(q);
        near = Math.min(near, Math.hypot(m.x - n.x, m.z - n.z));
      }
    }
    expect(near).toBeGreaterThan(HALF_WIDTH * 2 + 8);
  });
  it('locate là phép ngược của pointAt', () => {
    for (let s = 0; s < L; s += 7.3) {
      for (const d of [-6, 0, 6]) {
        const p = T.pointAt(s, d);
        const r = T.locate(p.x, p.z, s + 3);
        // Chỗ nối thẳng với cua: mẫu cách 2 m nên lệch tối đa 1 m × 6 / 25.
        expect(Math.abs(T.along(r.s, s))).toBeLessThan(0.25);
        expect(Math.abs(r.d - d)).toBeLessThan(0.1);
      }
    }
  });
  it('đồ, vùng và chướng ngại nằm trên đường, xa vực và xa vạch xuất phát', () => {
    const clear = (s: number, len = 0): void => {
      for (const g of T.gaps) expect(s + len < g.from - 14 || s - len > g.to + 3).toBe(true);
      expect(s - len).toBeGreaterThan(25);
      expect(s + len).toBeLessThan(L - 42);
    };
    for (const c of T.crates) clear(c.s);
    for (const z of T.zones) clear(z.s, z.len);
    for (const h of T.hazards) if (h.hit !== 'lift') for (const s of [h.s, h.s + (h.run ?? 0)]) clear(s, h.len);
  });
  it('xe máy đua hết trận, có trúng chướng ngại nhưng không quá nhiều', () => {
    const w = createWorld([0, 1, 2, 3, 4, 5, 6, 7], id);
    let hits = 0;
    while (w.tick < 60 * 200 && w.cars.some((c) => !c.done)) {
      w.cars.forEach((_, i) => think(w, i, i / 8));
      step(w);
      hits += w.cars.filter((c) => c.bumpAt === w.tick && c.bump === 14 && c.spin >= TUNE.spin - 1).length;
    }
    expect(w.cars.every((c) => c.done > 0)).toBe(true);
    expect(hits / 8).toBeGreaterThan(0.5);
    expect(hits / 8).toBeLessThan(8);
  });
});

describe('lái xe', () => {
  it('xuất phát không bẻ lái thì mọi xe chạy thẳng, không chạm rào', () => {
    const w = createWorld([0, 1, 2, 3, 4, 5, 6, 7]);
    w.go = 0;
    for (let i = 0; i < 240; i++) {
      for (const c of w.cars) c.btn = GAS;
      step(w);
    }
    for (const c of w.cars) expect(Math.abs(Math.abs(c.d) - 3.2)).toBeLessThan(0.5);
  });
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
  it('hết Flux thì tăng tốc phải tắt, đè suốt không lợi hơn nhấp', () => {
    /** Số tick được tăng tốc trong 10 giây; xe bị đặt lại đoạn thẳng mỗi tick nên Flux chỉ tự hồi. */
    const boosted = (press: (i: number) => boolean): number => {
      const w = at(30, 30);
      const c = w.cars[0]!;
      let n = 0;
      for (let i = 0; i < 600; i++) {
        put(w, 0, 30, speedOf(c));
        run(w, 1, press(i) ? GAS | BOOST : GAS);
        n += c.boosting;
      }
      return n;
    };
    const hold = boosted(() => true);
    // 30 Flux có sẵn cộng phần tự hồi chỉ đủ chừng 1,6 giây.
    expect(hold).toBeGreaterThan(60);
    expect(hold).toBeLessThan(120);
    expect(Math.abs(hold - boosted((i) => i % 18 < 9))).toBeLessThan(15);
  });
  it('giữ phanh thì dừng rồi lùi, thả ra lại tự chạy', () => {
    const w = at(60, 30);
    run(w, 55, BRAKE);
    expect(speedOf(w.cars[0]!)).toBeLessThan(1);
    run(w, 60, BRAKE);
    expect(speedOf(w.cars[0]!)).toBeLessThan(-5);
    run(w, 120, GAS);
    expect(speedOf(w.cars[0]!)).toBeGreaterThan(20);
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
    expect(X.along(w.cars[0]!.s, GAP.to)).toBeGreaterThan(0);
  });
  it('rơi thì được đặt lại bên kia', () => {
    const w = at(GAP.from - 45, 20);
    run(w, 60 * 8, GAS);
    expect(w.cars[0]!.dead).toBe(0);
    expect(X.along(w.cars[0]!.s, GAP.to)).toBeGreaterThan(0);
  });
});

describe('móc kéo và đồ', () => {
  it('đu bóng ở mọi khúc cua giữ được tốc độ, nạp Flux và không chạm rào', () => {
    for (const a of ANCHORS.filter((q) => q.kind === 'corner')) {
      const w = at(a.from + 1, 29, [0], 1);
      run(w, 1, GAS);
      let low = 99;
      for (let i = 0; i < 300 && X.along(a.to, w.cars[0]!.s) > 0; i++) {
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
  it('gờ chắn cản đối thủ, tha đồng đội', () => {
    const race = (team: number): World => {
      const w = at(40, 25, [0, team]);
      put(w, 1, 10, 25);
      w.cars[1]!.btn = GAS;
      w.cars[0]!.item = WALL;
      run(w, 1, GAS | ITEM);
      expect(w.things).toHaveLength(1);
      expect(w.cars[0]!.item).toBe(0);
      run(w, 75, GAS);
      return w;
    };
    expect(race(1).cars[1]!.bump).toBe(14);
    expect(race(0).cars[1]!.bump).toBe(0);
  });
  /** Xe 0 cầm món đồ ở s = 20, xe 1 cách gap mét. */
  const duel = (item: number, gap: number, team = 1): World => {
    const w = at(20, 28, [0, team]);
    put(w, 1, 20 + gap, 28);
    w.cars[0]!.prog = 20;
    w.cars[1]!.prog = 20 + gap;
    w.cars[1]!.btn = GAS;
    w.cars[0]!.item = item;
    return w;
  };
  it.each([[BALL, 25], [BEE, 40], [QUAKE, 8], [TRAP, -15]])('món %i làm đối thủ quay xe, không hại đồng đội, và khiên đỡ được', (item, gap) => {
    const fire = (team: number, shield = 0): { spun: boolean; shield: number } => {
      const w = duel(item, gap, team);
      const o = w.cars[1]!;
      o.shield = shield;
      let spun = false;
      for (let i = 0; i < 170; i++) {
        run(w, 1, i ? GAS : GAS | ITEM);
        spun ||= o.spin > 0;
      }
      return { spun, shield: o.shield };
    };
    expect(fire(1).spun).toBe(true);
    expect(fire(0).spun).toBe(false);
    expect(fire(1, 400)).toEqual({ spun: false, shield: 0 });
  });
  it('vừa trúng đòn thì được miễn đòn, không bị đánh liên tục', () => {
    const w = duel(QUAKE, 8);
    run(w, 1, GAS | ITEM);
    const first = w.cars[1]!.bumpAt;
    run(w, 60, GAS);
    put(w, 1, w.cars[0]!.s + 8, 20);
    w.cars[0]!.item = QUAKE;
    run(w, 1, GAS | ITEM);
    expect(w.cars[1]!.bumpAt).toBe(first);
  });
  it('sấm chỉ làm chậm đối thủ đang chạy trước', () => {
    const w = duel(BOLT, 30);
    run(w, 1, GAS | ITEM);
    run(w, 90, GAS);
    expect(speedOf(w.cars[1]!)).toBeLessThan(24);
    expect(w.cars[0]!.slow).toBe(0);
    const b = duel(BOLT, -30);
    run(b, 1, GAS | ITEM);
    expect(b.cars[1]!.slow).toBe(0);
  });
  it('gờ chắn cản được bóng và ong', () => {
    for (const item of [BALL, BEE]) {
      const w = duel(item, 45);
      w.cars[1]!.item = WALL;
      w.cars[1]!.btn = GAS | ITEM;
      run(w, 1, GAS | ITEM);
      w.cars[1]!.btn = GAS;
      run(w, 60, GAS);
      expect(w.things.map((t) => t.kind)).toEqual([WALL]);
      expect(w.cars[1]!.bump).not.toBe(14);
    }
  });
  it('hộp quà cho đồ, chờ một nhịp mới dùng được; đua một mình thì luôn ra tăng tốc', () => {
    for (const q of CRATES) expect(X.inGap(q.s)).toBe(false);
    const w = at(CRATES[2]!.s - 10, 25);
    run(w, 40, GAS | ITEM);
    const c = w.cars[0]!;
    expect(c.item).toBe(TURBO);
    run(w, TUNE.roll, GAS);
    run(w, 1, GAS | ITEM);
    expect(c.item).toBe(0);
    expect(c.mini).toBeGreaterThan(1);
  });
  it('đi sau dễ ra đồ đuổi, dẫn đầu dễ ra đồ thủ', () => {
    const tally = (me: number): number[] => {
      const n = Array<number>(9).fill(0);
      for (let i = 0; i < 400; i++) {
        const w = at(CRATES[2]!.s - 0.5, 25, [0, 1]);
        w.tick = i * 7;
        w.cars[0]!.prog = me;
        w.cars[1]!.prog = 200;
        step(w);
        n[w.cars[0]!.item]!++;
      }
      return n;
    };
    const first = tally(400);
    const last = tally(0);
    expect(first[0]).toBe(0);
    expect(first[BOLT]).toBe(0);
    expect(last[BEE]! + last[TURBO]!).toBeGreaterThan(first[BEE]! + first[TURBO]!);
    expect(first[SHIELD]! + first[TRAP]! + first[WALL]!).toBeGreaterThan(200);
  });
  it('người bỏ cuộc biến khỏi đường và xếp cuối', () => {
    const w = duel(BEE, 40);
    retire(w.cars[1]!);
    run(w, 1, GAS | ITEM);
    run(w, 120, GAS);
    expect(w.cars[1]!.bump).toBe(0);
    expect(order(w)).toEqual([0, 1]);
  });
});

describe('chất riêng của từng bản đồ', () => {
  /** Tick đầu tiên mà chướng ngại thứ i đang gây hại. */
  const hotAt = (id: MapId, i: number, more: (q: { d: number; k: number }) => boolean = () => true): number => {
    const T = trackOf(id);
    for (let t = 60; ; t++) {
      const q = spotAt(T, T.hazards[i]!, i, t);
      if (q?.hot && more(q)) return t;
    }
  };
  const meet = (id: MapId, i: number, shield = 0): World => {
    const T = trackOf(id);
    const t = hotAt(id, i, (q) => Math.abs(q.d) < 5);
    const q = spotAt(T, T.hazards[i]!, i, t)!;
    const w = at(q.s, 5, [0], q.d, id);
    w.tick = t - 1;
    w.cars[0]!.shield = shield;
    run(w, 1, GAS);
    return w;
  };
  it('vịt, tuyết, quái thú, lân, ma làm quay xe; khiên đỡ được', () => {
    for (const [id, i] of [['xuan', 0], ['dong', 0], ['nui', 0], ['tet', 3], ['ma', 0]] as const) {
      expect(meet(id, i).cars[0]!.spin).toBeGreaterThan(0);
      const safe = meet(id, i, 300).cars[0]!;
      expect([safe.spin, safe.shield]).toEqual([0, 0]);
    }
  });
  it('mây dông làm chậm chứ không quay xe', () => {
    const c = meet('troi', trackOf('troi').hazards.findIndex((h) => h.look === 'cloud')).cars[0]!;
    expect(c.slow).toBeGreaterThan(0);
    expect(c.spin).toBe(0);
  });
  it('sóng đẩy ngang xe về phía nó tràn tới', () => {
    const T = trackOf('bien');
    const t = hotAt('bien', 0);
    const q = spotAt(T, T.hazards[0]!, 0, t)!;
    const w = at(q.s - 5, 20, [0], 0, 'bien');
    w.tick = t;
    run(w, 20, GAS);
    expect(w.cars[0]!.d * q.side).toBeGreaterThan(1.5);
  });
  it('sóng chỉ xô ngang, dòng nước chỉ đẩy dọc; khiên đứng vững trước sóng', () => {
    const T = trackOf('bien');
    const ride = (s: number, d: number, tick: number, shield = 0): { v: number; side: number } => {
      const w = at(s, 24, [0], d, 'bien');
      w.tick = tick;
      w.cars[0]!.shield = shield;
      run(w, 25, GAS);
      return { v: speedOf(w.cars[0]!), side: w.cars[0]!.d - d };
    };
    const plain = ride(30, 0, 60 * 5);
    const i = T.hazards.findIndex((h) => h.look === 'surge');
    const t = hotAt('bien', i);
    const q = spotAt(T, T.hazards[i]!, i, t)!;
    const wave = ride(q.s + 4, -q.side * 4, t);
    expect(wave.side * q.side).toBeGreaterThan(3.5);
    expect(Math.abs(wave.v - plain.v)).toBeLessThan(1);
    expect(Math.abs(ride(q.s + 4, -q.side * 4, t, 300).side)).toBeLessThan(1);
    const z = T.zones.find((k) => k.kind === 'flow' && k.len > 20)!;
    const flow = ride(z.s - z.len + 1, z.d, 0);
    expect(flow.v).toBeGreaterThan(plain.v + 2.5);
    expect(Math.abs(flow.side)).toBeLessThan(1.2);
  });
  it('dòng xoáy: tâm làm quay xe, mép phía tim đường thì đẩy xe đi', () => {
    const T = trackOf('bien');
    for (const z of T.zones.filter((k) => k.kind === 'swirl')) {
      const mid = at(z.s - 1, 15, [0], z.d, 'bien');
      run(mid, 8, GAS);
      expect(mid.cars[0]!.spin).toBeGreaterThan(0);
      const rim = (d: number): number => {
        const w = at(z.s - 2, 20, [0], d, 'bien');
        w.cars[0]!.safe = 99;
        run(w, 9, GAS);
        return speedOf(w.cars[0]!);
      };
      expect(rim(z.d - Math.sign(z.d) * 2.6)).toBeGreaterThan(rim(z.d + Math.sign(z.d) * 2.6) + 0.5);
    }
  });
  it('đường phao nhấp nhô theo sóng và không có rào', () => {
    const T = trackOf('bien');
    const s = 0.505 * T.length;
    const w = at(s, 0, [0], 0, 'bien');
    const ys: number[] = [];
    for (let i = 0; i < 160; i++) {
      run(w, 1, BRAKE);
      Object.assign(w.cars[0]!, { vx: 0, vz: 0 });
      ys.push(w.cars[0]!.y);
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.4);
    expect(T.isOpen(s)).toBe(true);
  });
  it('băng trơn hơn đường thường, drift trên băng nạp nhiều hơn', () => {
    const slide = (s: number): number => {
      const T = trackOf('dong');
      const w = at(s, 0, [0], 0, 'dong');
      const p = T.pointAt(s);
      Object.assign(w.cars[0]!, { vx: Math.sin(p.yaw + 0.5) * 12, vz: Math.cos(p.yaw + 0.5) * 12 });
      run(w, 20, 0);
      return Math.abs(w.cars[0]!.d);
    };
    expect(slide(0.305 * trackOf('dong').length)).toBeGreaterThan(slide(0.05 * trackOf('dong').length) + 0.5);
  });
  it('xuôi gió nhanh hơn ngược gió, ngang gió bị dạt', () => {
    const T = trackOf('thu');
    const p = T.pointAt(60);
    const along: { push: number; v: number; d: number }[] = [];
    for (let n = 0; n < 12; n++) {
      const tick = Math.round(T.cycle * n + (13 + 4) * 60);
      const [x, z] = windAt(T, weatherAt(T, tick));
      const w = at(60, 28, [0], 0, 'thu');
      w.tick = tick;
      run(w, 60, GAS);
      along.push({ push: x * Math.sin(p.yaw) + z * Math.cos(p.yaw), v: speedOf(w.cars[0]!), d: Math.abs(w.cars[0]!.d) });
    }
    along.sort((a, b) => a.push - b.push);
    expect(along.at(-1)!.v).toBeGreaterThan(along[0]!.v + 3);
    expect(Math.max(...along.map((q) => q.d))).toBeGreaterThan(2);
  });
  it('đổ dốc ở Đồi núi nhanh hơn leo dốc', () => {
    const T = trackOf('nui');
    const go = (u: number): number => {
      const w = at(u * T.length, 28, [0], 0, 'nui');
      w.tick = 30;
      w.cars[0]!.safe = 999;
      run(w, 40, GAS);
      return speedOf(w.cars[0]!);
    };
    expect(go(0.23)).toBeGreaterThan(go(0.05) + 3);
  });
  it('trên trời: ra khỏi mép không rào thì rơi rồi được đặt lại; quãng có rào thì không rơi', () => {
    const T = trackOf('troi');
    const [a] = T.def.open![1]!;
    const fall = (s: number): boolean => {
      const w = at(s, 20, [0], 6, 'troi');
      let fell = false;
      for (let i = 0; i < 400; i++) {
        run(w, 1, GAS, i < 60 ? 1 : 0);
        fell ||= w.cars[0]!.dead > 0;
      }
      expect(w.cars[0]!.dead).toBe(0);
      expect(Math.abs(w.cars[0]!.d)).toBeLessThan(HALF_WIDTH);
      return fell;
    };
    expect(fall(a * T.length + 5)).toBe(true);
    expect(fall(30)).toBe(false);
  });
  /** Lao vào vực thứ g của Bầu trời; trả về có qua được không. */
  const jump = (g: number, v: number, btn: (left: number) => number, tick: number): { ok: boolean; isle: boolean; leap: boolean } => {
    const T = trackOf('troi');
    const q = T.gaps[g]!;
    const w = at(q.from - 16, v, [0], 0, 'troi');
    w.tick = tick;
    const c = w.cars[0]!;
    c.flux = 100;
    let isle = false;
    for (let i = 0; i < 300 && !c.dead && T.along(c.s, q.to + 4) < 0; i++) {
      run(w, 1, btn(T.along(q.from, c.s)));
      isle ||= c.ground > 0 && T.inGap(c.s);
    }
    return { ok: !c.dead, isle, leap: c.leap > 0 };
  };
  it('nhảy chuẩn: cùng tốc độ, bấm đúng vạch thì qua vực, bấm sớm thì rơi', () => {
    const T = trackOf('troi');
    const tick = [...Array(600).keys()].find((t) => Math.abs(T.isleAt(0, t + 60).d) > 4.1 && Math.abs(T.isleAt(0, t + 75).d) > 4)!;
    const early = jump(1, 33, () => GAS | BOOST, tick);
    const good = jump(1, 33, (left) => (left < 8 ? GAS | BOOST : GAS), tick);
    expect(early).toMatchObject({ ok: false, leap: false });
    expect(good).toMatchObject({ ok: true, leap: true });
  });
  it('đảo bay và luồng khí giúp qua vực nếu đến đúng lúc', () => {
    const tries = (g: number): ReturnType<typeof jump>[] => Array.from({ length: 24 }, (_, i) => jump(g, 30, () => GAS, i * 13));
    const isle = tries(1);
    expect(isle.some((q) => q.ok && q.isle)).toBe(true);
    expect(isle.some((q) => !q.ok)).toBe(true);
    expect(isle.filter((q) => q.ok).every((q) => q.isle)).toBe(true);
    const air = tries(0);
    expect(air.some((q) => q.ok)).toBe(true);
    expect(air.some((q) => !q.ok)).toBe(true);
  });
  it('đường tắt trên mây: luồng khí đưa lên, đi nhanh hơn đường chính, trượt khỏi mây thì về đầu', () => {
    const T = trackOf('troi');
    T.cuts.forEach((q, n) => {
      const i = T.hazards.findIndex((h) => h.hit === 'lift' && Math.abs(T.along(h.s, q.from) + 27) < 3);
      const t = hotAt('troi', i);
      const w = at(T.hazards[i]!.s - 4, 29, [0], 0, 'troi');
      w.tick = t;
      const c = w.cars[0]!;
      let ticks = 0;
      const start = c.prog;
      for (; ticks < 600 && T.along(c.s, q.to) < 0; ticks++) {
        if (c.cut) expect(c.cut).toBe(n + 1);
        const p = c.cut > 0 ? q.at((c.s - q.from) / (q.to - q.from) + 0.1) : T.pointAt(c.s + 10);
        const want = Math.atan2(p.x - c.x, p.z - c.z) - c.yaw;
        run(w, 1, GAS, Math.max(-1, Math.min(1, -3 * Math.atan2(Math.sin(want), Math.cos(want)))));
      }
      expect(c.dead).toBe(0);
      expect(c.prog - start).toBeGreaterThan(q.to - q.from);
      // Đi đường chính hết quãng này phải mất nhiều hơn ở cùng tốc độ.
      expect(ticks / 60).toBeLessThan((c.prog - start) / 30 - 0.5);
      const off = at(q.from + 20, 25, [0], 0, 'troi');
      const o = off.cars[0]!;
      const p = q.at(0.4, 7);
      Object.assign(o, { cut: n + 1, s: q.from + 0.4 * (q.to - q.from), x: p.x, y: p.y, z: p.z, d: 7, ground: 0, prog: 500 });
      for (let k = 0; k < 300 && (o.cut || o.dead); k++) run(off, 1, GAS);
      expect(o.cut).toBe(0);
      expect(o.prog).toBeLessThan(480);
      expect(Math.abs(T.along(o.s, q.from))).toBeLessThan(8);
    });
  });
  it('lì xì cho Flux và phóng nhanh; sao chỉ có ban đêm; kẹo thường tốt, đôi khi chậm', () => {
    const grab = (id: MapId, tick: number): World['cars'][number] => {
      const T = trackOf(id);
      const q = T.crates.find((c) => c.treat)!;
      const w = at(q.s - 0.5, 10, [0], q.d, id);
      w.tick = tick;
      step(w);
      return w.cars[0]!;
    };
    const money = grab('tet', 10);
    expect(money.flux).toBeGreaterThan(55);
    expect(money.mini).toBeGreaterThan(0.4);
    expect(grab('troi', 100).flux).toBeLessThan(40);
    expect(grab('troi', 26 * 60).flux).toBeGreaterThan(55);
    const bad = Array.from({ length: 200 }, (_, i) => grab('ma', i * 3)).filter((c) => c.slow > 0).length;
    expect(bad).toBeGreaterThan(30);
    expect(bad).toBeLessThan(90);
  });
});

describe('cách xếp hạng', () => {
  it('về đích theo giờ, rồi xe còn đua theo quãng đường, rồi xe bỏ cuộc theo quãng đường lúc bỏ', () => {
    const w = createWorld([0, 1, 2, 3, 4, 5]);
    [900, 100, 500, 700, 990, 300].forEach((p, i) => (w.cars[i]!.prog = p));
    w.cars[1]!.done = 50;
    retire(w.cars[4]!);
    retire(w.cars[0]!);
    expect(order(w)).toEqual([1, 3, 2, 5, 4, 0]);
    run(w, 60, 0);
    expect(order(w)).toEqual([1, 3, 2, 5, 4, 0]);
  });
  it('hết 40 giây thì chốt: xe chưa về không thêm quãng đường, không về đích được nữa', () => {
    const w = createWorld([0, 1, 1]);
    w.tick = w.go + 100;
    w.cars[0]!.done = w.tick;
    w.cars[1]!.prog = LAPS * X.length - 3000;
    w.cars[2]!.prog = LAPS * X.length - 0.5;
    w.tick += GRACE - 1;
    expect(settled(w)).toBe(false);
    const near = structuredClone(w);
    near.cars[2]!.prog = LAPS * X.length + 1;
    step(near);
    expect(near.cars[2]!.done).toBe(near.tick);
    w.cars[2]!.prog = 200;
    step(w);
    step(w);
    expect(settled(w)).toBe(true);
    w.cars[2]!.prog = LAPS * X.length + 5;
    const at = w.cars.map((c) => c.prog);
    run(w, 300, GAS);
    expect(w.cars.slice(1).map((c) => c.done)).toEqual([0, 0]);
    expect(w.cars.slice(1).map((c) => c.prog)).toEqual(at.slice(1));
  });
});

describe('cả trận', () => {
  it.each(Object.keys(MODES) as Mode[])('xe máy chạy hết trận, chế độ %s', (mode) => {
    const w = createWorld(Array.from({ length: MODES[mode].cars }, (_, i) => teamOf(mode, i)));
    while (w.tick < 60 * 180 && w.cars.some((c) => !c.done)) {
      w.cars.forEach((_, i) => think(w, i, i / 8));
      step(w);
    }
    expect(w.cars.every((c) => c.done > 0 && c.prog >= LAPS * X.length)).toBe(true);
    const o = order(w);
    for (let i = 1; i < o.length; i++) expect(w.cars[o[i]!]!.done).toBeGreaterThanOrEqual(w.cars[o[i - 1]!]!.done);
  });
  it('gói rồi mở gói cho ra đúng thế giới và chạy tiếp gần như y hệt', () => {
    const w = createWorld([0, 1, 2, 3]);
    for (let i = 0; i < 900; i++) {
      w.cars.forEach((_, j) => think(w, j, 0.5));
      step(w);
    }
    const c = unpack(JSON.parse(JSON.stringify(pack(w))), w.map);
    for (let i = 0; i < 12; i++) {
      step(w);
      step(c);
    }
    w.cars.forEach((a, i) => expect(Math.hypot(a.x - c.cars[i]!.x, a.z - c.cars[i]!.z)).toBeLessThan(0.05));
  });
  it('cộng điểm đội theo thứ hạng', () => {
    expect(teamScores([0, 3, 2, 1], [0, 0, 1, 1])).toEqual([{ team: 0, points: 15 }, { team: 1, points: 14 }]);
    // Đội 3 bằng nhau 18 điểm: đội có xe hạng nhất đứng trước, dù số đội lớn hơn.
    expect(teamScores([3, 0, 1, 4, 2, 5], [0, 0, 0, 1, 1, 1])).toEqual([{ team: 1, points: 18 }, { team: 0, points: 18 }]);
  });
});
