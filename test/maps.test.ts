import { describe, expect, it } from 'vitest';
import { pitAt, spotAt } from '../shared/hazards.ts';
import { MAP_GROUPS, MAP_IDS, type MapId } from '../shared/maps.ts';
import { BOOST, BRAKE, createWorld, DRIFT, GAS, MAX_FLUX, speedOf, step, TUNE, type World } from '../shared/sim.ts';
import { HALF_WIDTH, trackOf } from '../shared/track.ts';

function at(map: MapId, s: number, v: number, d = 0, tick = 0): World {
  const w = createWorld([0], map);
  w.go = 0;
  w.tick = tick;
  const p = trackOf(map).pointAt(s, d);
  Object.assign(w.cars[0]!, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * v, vz: Math.cos(p.yaw) * v, s, d, prog: s, safe: 0 });
  return w;
}
function run(w: World, ticks: number, btn = 0, steer = 0): void {
  for (let i = 0; i < ticks; i++) {
    // Người chơi luôn gửi kèm ga vì xe tự chạy tới.
    Object.assign(w.cars[0]!, { btn: btn & BRAKE ? btn : btn | GAS, steer });
    step(w);
  }
}
/** Tick đầu tiên chướng ngại thứ i ở trạng thái cần tìm. */
function when(map: MapId, i: number, ok: (q: NonNullable<ReturnType<typeof spotAt>>) => boolean): number {
  const T = trackOf(map);
  // Lấy đúng lúc trạng thái vừa bắt đầu; vật luôn thoả thì lấy luôn.
  let was = T.hazards[i]!.kind !== 'stand';
  for (let t = 200; t < 20000; t++) {
    const q = spotAt(T, T.hazards[i]!, i, t);
    const now = !!q && ok(q);
    if (now && !was) return t;
    was = now;
  }
  throw new Error('không thấy');
}

it('ba nhóm bản đồ phủ đủ mọi bản đồ, mỗi cái một lần', () => {
  expect(MAP_GROUPS.flatMap((g) => g.maps).sort()).toEqual([...MAP_IDS].sort());
});

describe('lợi thế không cộng dồn vô hạn', () => {
  it('drift trong mưa kèm tăng tốc: Flux và tốc độ đều có trần', () => {
    for (const map of MAP_IDS) {
      const w = at(map, 40, 40, 0, 17 * 60);
      const c = w.cars[0]!;
      for (let i = 0; i < 900; i++) {
        const before = c.flux;
        const hit = c.bumpAt;
        run(w, 1, i % 90 < 50 ? DRIFT | BOOST : BOOST, i % 90 < 50 ? 0.8 : 0);
        c.spin = 0;
        // Quà, hộp đồ và cú va cộng một lần nên không tính vào mức nạp mỗi giây.
        if (!trackOf(map).def.treats && c.ground && c.bumpAt === hit) expect(c.flux - before).toBeLessThan(TUNE.fluxRate / 60 + TUNE.bounceFlux + 0.01);
        if (!c.hook && c.ground && !c.dead) expect(speedOf(c)).toBeLessThan(TUNE.maxTop + 4);
        expect(c.flux).toBeLessThanOrEqual(MAX_FLUX);
      }
    }
  });
});

describe('chướng ngại và địa hình mới', () => {
  it('cầu băng nứt báo trước rồi mới sụp; xe rơi thì được đặt lại phía sau hố', () => {
    for (const [map, look] of [['dong', 'crack'], ['cat', 'sink']] as const) {
      const T = trackOf(map);
      const i = T.hazards.findIndex((h) => h.look === look);
      const h = T.hazards[i]!;
      const t = when(map, i, (q) => q.hot);
      const lane = spotAt(T, h, i, t)!.d;
      expect(pitAt(T, T.hazards.map((e, k) => spotAt(T, e, k, t - 5)), h.s, lane)).toBe(false);
      const w = at(map, h.s - 2, 12, lane, t);
      run(w, 200);
      expect(w.cars[0]!.dead).toBe(0);
      expect(T.along(w.cars[0]!.s, h.s)).toBeGreaterThan(h.len!);
      // Làn khác thì qua bình thường.
      const free = at(map, h.s - 2, 20, lane > 0 ? lane - 7 : lane + 7, t);
      let fell = false;
      for (let k = 0; k < 30; k++) {
        run(free, 1);
        fell ||= free.cars[0]!.dead > 0;
      }
      expect(fell).toBe(false);
    }
  });
  it('đàn vịt đứng chờ có biển báo rồi mới sang đường; chạm con đi sau cũng bị', () => {
    const T = trackOf('xuan');
    const t = when('xuan', 0, (q) => q.warn > 0.3 && q.warn < 0.4);
    expect(spotAt(T, T.hazards[0]!, 0, t)!.hot).toBe(false);
    const go = when('xuan', 0, (q) => q.side > 0 && q.d > 3 && q.hot);
    const w = at('xuan', T.hazards[0]!.s - 0.5, 10, spotAt(T, T.hazards[0]!, 0, go)!.d - 4, go);
    run(w, 2);
    expect(w.cars[0]!.spin).toBeGreaterThan(0);
  });
  it('lân nhảy theo nhịp: có lúc đứng yên giữa hai tiếng trống', () => {
    const T = trackOf('tet');
    const i = T.hazards.findIndex((h) => h.beat);
    const t = when('tet', i, (q) => q.k > 0.3);
    const steps = Array.from({ length: 60 }, (_, k) => Math.abs(spotAt(T, T.hazards[i]!, i, t + k + 1)!.d - spotAt(T, T.hazards[i]!, i, t + k)!.d));
    expect(steps.filter((v) => v < 0.001).length).toBeGreaterThan(15);
    expect(Math.max(...steps)).toBeGreaterThan(0.1);
  });
  it('quãng hẹp có rào sát hơn', () => {
    const T = trackOf('dong');
    const n = T.def.narrow![0]!;
    const s = ((n.at[0] + n.at[1]) / 2) * T.length;
    expect(T.half(s)).toBeCloseTo(n.wide, 1);
    const w = at('dong', s, 15, 0);
    run(w, 25, 0, 1);
    expect(Math.abs(w.cars[0]!.d)).toBeLessThan(n.wide);
    expect(T.half(0)).toBe(HALF_WIDTH);
  });
  it('nhánh rẽ mặt đất: bám mép thì vào, ra lại đường chính, nhanh hơn; đi giữa đường thì không vào', () => {
    for (const map of ['nui', 'rung'] as const) {
      const T = trackOf(map);
      T.cuts.forEach((q, i) => {
        const time = (d: number): number => {
          const w = at(map, q.from - 25, 22, d * q.side, 40);
          const c = w.cars[0]!;
          let went = false;
          for (let t = 1; t < 900; t++) {
            const u = q.locate(c.x, c.z);
            const p = c.cut ? q.at(Math.min(1, u.t + 9 / q.len)) : T.pointAt(c.s + 9, d && T.along(c.s, q.from) < 25 ? d * q.side : 0);
            const e = Math.atan2(p.x - c.x, p.z - c.z) - c.yaw;
            c.safe = 99;
            run(w, 1, 0, Math.max(-1, Math.min(1, -3 * Math.atan2(Math.sin(e), Math.cos(e)))));
            went ||= c.cut === i + 1;
            expect(c.dead).toBe(0);
            if (T.along(c.s, q.to + 15) > 0) {
              expect(went).toBe(d > 0);
              expect(c.cut).toBe(0);
              return t;
            }
          }
          throw new Error('không tới');
        };
        expect(time(6.4)).toBeLessThan(time(0) - 30);
      });
    }
  });
  it('băng: phanh yếu và đầu xe quay chậm hơn hẳn đường thường, drift thì quay lại gắt', () => {
    const T = trackOf('dong');
    const ice = T.zones.find((z) => z.kind === 'ice')!;
    const test = (s: number, btn: number, steer: number): { v: number; turn: number } => {
      const w = at('dong', s, 25);
      const yaw = w.cars[0]!.yaw;
      run(w, 18, btn, steer);
      return { v: speedOf(w.cars[0]!), turn: Math.abs(w.cars[0]!.yaw - yaw) };
    };
    const dry = 60;
    expect(test(ice.s - 10, BRAKE, 0).v).toBeGreaterThan(test(dry, BRAKE, 0).v + 4);
    expect(test(ice.s - 10, 0, 1).turn).toBeLessThan(test(dry, 0, 1).turn * 0.8);
    expect(test(ice.s - 10, DRIFT, 1).turn).toBeGreaterThan(test(ice.s - 10, 0, 1).turn * 1.3);
  });
  it('nấm bật xe lên cao; băng chuyền ngược làm chậm, băng xuôi làm nhanh, đổi hướng theo pha', () => {
    const J = trackOf('rung');
    const b = J.zones.find((z) => z.kind === 'bounce')!;
    const w = at('rung', b.s, 25, b.d, 60);
    run(w, 20);
    expect(w.cars[0]!.y).toBeGreaterThan(J.roadY(w.cars[0]!.s) + 1.5);
    const P = trackOf('pho');
    const f = P.zones.find((z) => z.kind === 'flow' && !z.way)!;
    const go = (d: number, tick: number): number => {
      const e = at('pho', f.s - f.len + 1, 28, d, tick);
      run(e, 40);
      return speedOf(e.cars[0]!);
    };
    const other = 13 * 60;
    expect(go(f.d, 60)).toBeGreaterThan(go(-f.d, 60) + 5);
    expect(go(-f.d, other)).toBeGreaterThan(go(f.d, other) + 5);
  });
  it('dây leo và laser quét ngang, xương rồng đứng yên đều làm quay xe', () => {
    for (const [map, look] of [['rung', 'vine'], ['pho', 'laser'], ['pho', 'gate'], ['rung', 'log'], ['cat', 'cactus']] as const) {
      const T = trackOf(map);
      const i = T.hazards.findIndex((h) => h.look === look);
      const t = when(map, i, (q) => q.hot && Math.abs(q.d) < 6);
      const w = at(map, T.hazards[i]!.s - 0.3, 10, spotAt(T, T.hazards[i]!, i, t)!.d, t);
      run(w, 2);
      expect(w.cars[0]!.spin, look).toBeGreaterThan(0);
    }
  });
});

describe('Quần đảo trọng lực', () => {
  const T = trackOf('dao');
  const real = (s: number, d: number, y = 0): number[] => {
    const p = T.pointAt(s, d);
    const h = p.y + y;
    const t = T.twist(s);
    return t ? [0, 1, 2].map((i) => t[i]! * p.x + t[4 + i]! * h + t[8 + i]! * p.z + t[12 + i]!) : [p.x, h, p.z];
  };
  const far = (a: number[], b: number[]): number => Math.hypot(...a.map((v, i) => v - b[i]!));

  it('mặt đường liền mạch qua mọi chỗ lật, và nối khít lại với đường phẳng', () => {
    const near = (s: number): boolean => T.gaps.some((g) => s > g.from - 2 && s < g.to + 2);
    for (const d of [-8, 0, 8]) for (let s = 0; s < T.length; s += 0.5) if (!near(s)) expect(far(real(s, d), real(s + 0.5, d)), String(s)).toBeLessThan(0.75);
  });
  it('khoảng cách và trái phải trên tường giữ y như trên đường phẳng', () => {
    for (const q of T.shifts) for (const s of [q.s + 1, (q.s + q.end) / 2, q.end + 3]) {
      expect(far(real(s, -6), real(s, 6))).toBeCloseTo(12, 5);
      expect(far(real(s, 0), real(s, 0, 3))).toBeCloseTo(3, 5);
      const t = T.twist(s);
      if (!t) continue;
      // Định thức dương: không bị lật gương, nên A vẫn là trái.
      const [a, b, c, , e, f, g, , h, i, j] = t as [number, number, number, number, number, number, number, number, number, number, number];
      expect(a * (f * j - g * i) - b * (e * j - g * h) + c * (e * i - f * h)).toBeCloseTo(1, 5);
    }
  });
  it('có đoạn dựng đứng, đoạn lộn ngược rồi về mặt đất; tường leo cao', () => {
    expect(T.shifts.map((q) => q.lean)).toEqual([90, 180, 0]);
    const up = (s: number): number => T.twist(s)?.[5] ?? 1;
    expect(up(T.shifts[0]!.end + 5)).toBeCloseTo(0, 5);
    expect(up(T.shifts[1]!.end + 5)).toBeCloseTo(-1, 5);
    expect(T.twist(T.shifts[2]!.end + 0.1)).toBeNull();
    let top = 0;
    for (let s = T.shifts[0]!.end; s < T.shifts[1]!.s; s += 2) top = Math.max(top, real(s, 0)[1]!);
    expect(top).toBeGreaterThan(20);
  });
  it('các đoạn đường thật không đè lên nhau', () => {
    const all = Array.from({ length: Math.floor(T.length / 4) }, (_, i) => ({ s: i * 4, p: real(i * 4, 0) }));
    for (const a of all) for (const b of all) if (Math.abs(T.along(a.s, b.s)) > 60) expect(far(a.p, b.p)).toBeGreaterThan(HALF_WIDTH * 2 + 8);
  });
  it('hai vực qua được chỉ bằng chạy thẳng, không cần móc hay tăng tốc; trọng lực thấp chỉ ở quãng này', () => {
    for (const g of T.gaps) {
      const w = at('dao', g.from - 40, 29);
      w.cars[0]!.flux = 0;
      for (let t = 0; t < 240 && T.along(w.cars[0]!.s, g.to + 8) < 0; t++) {
        run(w, 1);
        expect(w.cars[0]!.dead).toBe(0);
      }
      expect(T.along(w.cars[0]!.s, g.to)).toBeGreaterThan(0);
      expect(T.pull(g.mid)).toBeLessThan(0.5);
    }
    expect(T.pull(T.shifts[0]!.s)).toBe(1);
  });
  it('lái trên tường và dưới đảo giống hệt đường thường', () => {
    const go = (s: number): number => {
      const w = at('dao', s, 25);
      run(w, 20, 0, 1);
      return w.cars[0]!.d;
    };
    // Cả ba chỗ đều là đoạn thẳng.
    for (const s of [T.shifts[1]!.s + 5, T.shifts[2]!.s + 5]) expect(go(s)).toBeCloseTo(go(20), 1);
    expect(go(20)).toBeGreaterThan(0.5);
  });
  it('tinh thể nạp Flux nhưng không cho tăng tốc', () => {
    const q = T.crates.find((c) => c.treat)!;
    const w = at('dao', q.s - 3, 20, q.d);
    w.cars[0]!.flux = 10;
    run(w, 12);
    expect(w.cars[0]!.flux).toBeGreaterThan(35);
    expect(w.cars[0]!.mini).toBeLessThanOrEqual(0);
  });
});
