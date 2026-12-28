import { describe, expect, it } from 'vitest';
import { outcome } from '../client/src/music.ts';
import { Room, parse, type Player } from '../server/room.ts';
import { think } from '../shared/bot.ts';
import { MAP_IDS, type MapPick } from '../shared/maps.ts';
import { cupTable, fair, pack, unpack, type RoomInfo, type Rule, type ServerMsg } from '../shared/net.ts';
import { createWorld, CULL, cull, nextCull, order, retire, retired, settled, step, type World } from '../shared/sim.ts';

const game = (teams: number[], map: MapPick = 'xuan'): World => createWorld(teams, map === 'any' ? 'xuan' : map, CULL);
/** Chạy tới lúc xong hoặc hết số tick; máy lái mọi xe. */
function play(w: World, ticks: number): void {
  for (let i = 0; i < ticks && !settled(w); i++) {
    w.cars.forEach((_, k) => think(w, k, 0.2 + k * 0.1));
    step(w);
    cull(w);
  }
}

describe('Loại dần', () => {
  it('mỗi 20 giây loại đúng xe đi ít nhất, không có vòng cuối, còn một xe thì thắng', () => {
    const w = game([0, 1, 2, 3]);
    let left = 4;
    for (let n = 1; n <= 3; n++) {
      play(w, w.go + n * CULL - w.tick - 1);
      expect(w.cars.filter((c) => !retired(c))).toHaveLength(left);
      expect(nextCull(w)).toBe(1);
      play(w, 1);
      const out = w.cars.filter((c) => c.out === w.tick);
      expect(out).toHaveLength(1);
      left--;
      for (const c of w.cars) if (!retired(c)) expect(c.prog).toBeGreaterThan(out[0]!.prog - 25);
    }
    expect(settled(w)).toBe(true);
    expect(w.tick).toBe(w.go + 3 * CULL);
    const o = order(w);
    expect(w.cars[o[0]!]!.done).toBeGreaterThan(0);
    // Bị loại càng muộn hạng càng cao.
    const outs = o.slice(1).map((i) => w.cars[i]!.out);
    expect(outs).toEqual([...outs].sort((a, b) => b - a));
    expect([outcome(w, 'solo', o[0]!), outcome(w, 'solo', o[3]!)]).toEqual(['win', 'lose']);
  });
  it('8 xe xong đúng sau 7 lần loại trên mọi bản đồ', { timeout: 20_000 }, () => {
    for (const m of MAP_IDS) {
      const w = game([0, 1, 2, 3, 4, 5, 6, 7], m);
      play(w, 20_000);
      expect(w.tick - w.go, m).toBe(7 * CULL);
      expect(w.cars.filter((c) => c.done), m).toHaveLength(1);
    }
  });
  it('đấu đội: hết xe của một đội là xong, mọi xe đội kia thắng', () => {
    const w = game([0, 0, 1, 1]);
    w.tick = w.go;
    w.cars.forEach((c, i) => (c.prog = 1000 - i * 100));
    for (let n = 0; n < 2; n++) {
      w.tick += CULL;
      cull(w);
    }
    expect(w.cars.map((c) => [retired(c), c.done > 0])).toEqual([[false, true], [false, true], [true, false], [true, false]]);
    expect([0, 1, 2, 3].map((i) => outcome(w, 'duo', i))).toEqual(['win', 'win', 'lose', 'lose']);
    expect(order(w)).toEqual([0, 1, 2, 3]);
  });
  it('bỏ cuộc thì tính bị loại ngay lúc đó và trận xong nếu còn một đội; trước lúc GO thì chưa xét', () => {
    const w = game([0, 1, 2]);
    retire(w.cars[0]!, 1);
    cull(w);
    expect(settled(w)).toBe(false);
    w.tick = w.go + 50;
    w.cars[0]!.prog = 9999;
    retire(w.cars[1]!, w.tick);
    cull(w);
    expect(settled(w)).toBe(true);
    expect(order(w)).toEqual([2, 1, 0]);
  });
  it('gói qua mạng giữ được giờ bị loại và nhịp loại', () => {
    const w = game([0, 1]);
    retire(w.cars[1]!, 700);
    const v = unpack(JSON.parse(JSON.stringify(pack(w))), 'xuan');
    expect([v.every, v.cars[1]!.out, retired(v.cars[1]!)]).toEqual([CULL, 700, true]);
  });
});

describe('điểm giải đấu', () => {
  const me = [0, 1, 2];
  it('cộng điểm lẻ và đội', () => {
    expect(cupTable([[0, 1, 2], [1, 0, 2]].concat([[1, 2, 0]]), me)).toEqual([{ id: 1, points: 28 }, { id: 0, points: 24 }, { id: 2, points: 20 }]);
    expect(cupTable([[0, 1, 2, 3]], [0, 0, 1, 1])).toEqual([{ id: 0, points: 18 }, { id: 1, points: 11 }]);
  });
  it('hòa điểm: nhiều lần nhất hơn đứng trên, rồi tới chặng cuối', () => {
    // Xe 0: 10 + 6; xe 1: 8 + 8.
    const a = cupTable([[0, 1, 2], [2, 1, 0]], me);
    expect(a.map((s) => s.points)).toEqual([16, 16, 16]);
    // Xe 0 và 2 cùng một lần nhất, một lần ba; xe 2 đứng trên ở chặng cuối.
    expect(a.map((s) => s.id)).toEqual([2, 0, 1]);
  });
  it('bốn bản đồ không được trùng, ngẫu nhiên thì tùy ý', () => {
    expect([fair(['xuan', 'ha', 'any', 'any']), fair(['xuan', 'xuan', 'any', 'any']), fair(['xuan'])]).toEqual([true, false, false]);
    expect(parse('{"t":"maps","maps":["xuan","ha","any","any"]}')).toMatchObject({ t: 'maps' });
    for (const raw of ['{"t":"maps","maps":["xuan","xuan","any","any"]}', '{"t":"maps","maps":["xuan"]}', '{"t":"maps","maps":"xuan"}', '{"t":"rule","rule":"toString"}', '{"t":"rule"}']) expect(parse(raw)).toBeNull();
  });
});

/** Phòng chạy thẳng, không qua mạng. */
const LIFE = { emptyMs: 1e6, waitMs: 1e6, raceHoldMs: 1e6, lobbyHoldMs: 1e6 };
function man(room: Room, name: string): Player & { room: RoomInfo } {
  const p = { name, driver: 'cao', kart: 'classic', gear: 'none', kit: 'none', slot: 0, car: -1, queue: [], ack: 0, fat: 0, quiet: 0, key: name, away: 0, mood: 0 } as unknown as Player & { room: RoomInfo };
  p.send = (m: ServerMsg) => void (m.t === 'room' && (p.room = structuredClone(m.room)));
  room.add(p);
  return p;
}
const open = (rule: Rule, more = {}): Room => new Room('ABCD', { ...LIFE, rule, ...more });
const ticks = (room: Room, n: number): void => {
  for (let i = 0; i < n; i++) room.tick();
};
/** Cho mọi xe về đích theo thứ tự cho trước. */
function finish(room: Room, o: number[]): void {
  const w = room.world!;
  w.tick = w.go + 600;
  o.forEach((i, r) => (w.cars[i]!.done = w.tick + r));
  ticks(room, 1);
}

describe('phòng theo chế độ', () => {
  it('Giải đấu: bốn chặng bốn bản đồ, tự sang chặng, điểm giữ nguyên, xong thì về phòng được', () => {
    const room = open('cup', { maps: ['tet', 'any', 'ha', 'any'] });
    const a = man(room, 'A');
    room.handle(a, { t: 'start' });
    expect(room.world).toBeNull(); // một mình thì chưa đua giải được
    const b = man(room, 'B');
    room.handle(b, { t: 'rule', rule: 'race' }); // không phải chủ phòng
    room.handle(a, { t: 'start' });
    const { maps } = a.room.cup!;
    expect(new Set(maps).size).toBe(4);
    expect([maps[0], maps[2], a.room.map]).toEqual(['tet', 'ha', 'tet']);
    finish(room, [1, 0]);
    expect(a.room.cup!.next).toBe(room.world!.tick + 1200);
    expect(room.row()).toMatchObject({ racing: true, rule: 'cup' });
    // Người vào giữa giải: ngồi xem tới hết giải, không cướp xe của ai.
    const c = man(room, 'C');
    expect(c.room.you).toBe(-1);
    room.handle(a, { t: 'map', map: 'ma' });
    expect(a.room.pick).toBe('xuan');
    ticks(room, 1199);
    expect(a.room.cup!.stage).toBe(0);
    ticks(room, 1);
    expect(a.room).toMatchObject({ race: 2, map: maps[1], you: 0, cup: { stage: 1, ranks: [[1, 0]], next: 0 } });
    // B rời: máy lái thay, điểm chặng trước còn; C không thế chỗ được.
    finish(room, [0, 1]);
    room.remove(b);
    expect(a.room.seats[1]).toMatchObject({ kind: 'bot', name: 'B (máy)' });
    room.handle(a, { t: 'start' });
    expect(a.room).toMatchObject({ map: maps[2], cup: { stage: 2, ranks: [[1, 0], [0, 1]] } });
    expect(c.room.you).toBe(-1);
    // Chủ phòng rời giữa chặng thì cả giải dừng vì không còn ai đua.
    finish(room, [0, 1]);
    room.handle(a, { t: 'start' });
    finish(room, [0, 1]);
    expect(room.finished()).toBe(true);
    expect(outcome(room.world!, 'solo', 0, a.room.cup)).toBe('win');
    // Giải mới không mang theo điểm cũ, C được vào đua.
    room.handle(a, { t: 'start' });
    expect(a.room.cup).toMatchObject({ stage: 0, ranks: [] });
    expect(c.room.you).toBe(1);
    room.remove(a);
    expect(c.room.host).toBe(c.room.you);
    finish(room, [1, 0]);
    room.handle(c, { t: 'lobby' });
    expect(c.room).toMatchObject({ racing: false, cup: null });
  });

  it('Loại dần: người bị loại hết thì xong luôn dù máy còn đua, chủ phòng đua lại được', () => {
    const room = open('out');
    const a = man(room, 'A');
    room.handle(a, { t: 'bot', slot: 1, on: true });
    room.handle(a, { t: 'bot', slot: 2, on: true });
    room.handle(a, { t: 'start' });
    const w = room.world!;
    expect(w.every).toBe(CULL);
    ticks(room, w.go + CULL); // A không bấm gì; xe vẫn đứng yên nên bị loại trước
    expect(retired(w.cars[0]!)).toBe(true);
    expect([room.over(), settled(w)]).toEqual([true, false]);
    room.handle(a, { t: 'start' });
    expect(a.room.race).toBe(2);
    // Rời lúc đang đua là bị loại ngay.
    const v = room.world!;
    v.tick = v.go + 100;
    man(room, 'B');
    room.remove(a);
    expect(room.world).toBeNull();
  });

  it('chế độ cần đối thủ: đua một mình tự có một máy; đổi về đua thường thì như cũ', () => {
    for (const rule of ['cup', 'out'] as const) {
      const room = open(rule, { practice: true, bots: 0 });
      const p = man(room, 'S');
      expect(room.world!.cars).toHaveLength(2);
      expect(p.room.rule).toBe(rule);
    }
    const room = open('race', { practice: true, bots: 0 });
    man(room, 'S');
    expect(room.world!.cars).toHaveLength(1);
    expect(room.world!.every).toBe(0);
  });

  it('Giải đấu không ai đụng tới vẫn chạy trọn bốn chặng với máy', () => {
    const room = open('cup', { practice: true, bots: 7 });
    const a = man(room, 'A');
    a.away = 0;
    let guard = 0;
    while (!room.finished() && guard++ < 200_000) room.tick();
    expect(a.room.cup!.stage).toBe(3);
    expect(a.room.cup!.ranks).toHaveLength(3);
    for (const o of a.room.cup!.ranks) expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  }, 60_000);
});
