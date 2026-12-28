import { describe, expect, it } from 'vitest';
import { Room, parse, type Player } from '../server/room.ts';
import { think } from '../shared/bot.ts';
import { boxNear, CARRIED, clearSpot, depotX, HAUL, haulLeft, haulWinner, loadOf, LYING, startAt, WAITING, YARDS, type Box } from '../shared/haul.ts';
import { jobs } from '../shared/haulbot.ts';
import { MAP_IDS, YARD_IDS, type YardId } from '../shared/maps.ts';
import { way } from '../shared/way.ts';
import { carsOf, fitMode, MODES, pack, unpack, type RoomInfo, type ServerMsg } from '../shared/net.ts';
import { BRAKE, createWorld, GAS, HOOK, order, settleCargo, settled, speedOf, step, type World } from '../shared/sim.ts';

/** Sân đã qua GO, xe đứng yên ở chỗ xuất phát, hàng dời hết ra xa (hai góc sân). */
function field(n = 2, map: YardId = 'san'): World {
  const w = createWorld(Array.from({ length: 2 * n }, (_, i) => (i < n ? 0 : 1)), map);
  w.tick = w.go + 1;
  w.haul!.boxes.forEach((b, i) => Object.assign(b, { state: LYING, x: -30 + i * 8, z: 60, at: w.tick, spot: -1 }));
  return w;
}
function put(w: World, i: number, x: number, z: number, yaw = 0, v = 0): void {
  Object.assign(w.cars[i]!, { x, z, yaw, vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v });
}
function run(w: World, ticks = 1): void {
  for (let i = 0; i < ticks; i++) {
    step(w);
    settleCargo(w);
  }
}
/** Khoảng cách từ một điểm tới vật cản gần nhất của sân; âm là nằm trong. */
const gap = (map: YardId, x: number, z: number): number =>
  Math.min(
    ...YARDS[map].posts.map(([a, b, r]) => Math.hypot(x - a, z - b) - r),
    ...YARDS[map].stacks.map(([a, b, hx, hz]) => {
      const [p, q] = [Math.abs(x - a) - hx, Math.abs(z - b) - hz];
      return p > 0 && q > 0 ? Math.hypot(p, q) : Math.max(p, q);
    }),
  );
const give = (w: World, slot: number, box = 0, kind = 0): Box => Object.assign(w.haul!.boxes[box]!, { state: CARRIED, by: slot, at: w.tick - 60, kind });
const press = (w: World, i: number, btn: number): void => void (w.cars[i]!.btn = btn);

describe('Móc và thả', () => {
  it('trong tầm: 12 m trước mặt, hoặc 4 m ở mọi phía', () => {
    const w = field();
    const at = (x: number, z: number): number => {
      Object.assign(w.haul!.boxes[0]!, { x, z });
      return boxNear(w, 0);
    };
    put(w, 0, 0, 0);
    expect([at(0, 11.9), at(0, 12.1), at(0, -3.9), at(0, -4.1), at(8, 8), at(3.9, 0)]).toEqual([0, -1, 0, -1, -1, 0]);
  });
  it('hai xe móc cùng tick: xe gần hơn được, bằng nhau thì không ai được, thứ tự xe không quan trọng', () => {
    for (const [a, b, who] of [[6, 5, 2], [5, 6, 0], [5, 5, -1]] as const) {
      const w = field();
      Object.assign(w.haul!.boxes[0]!, { x: 0, z: 0 });
      put(w, 0, -a, 0, Math.PI / 2);
      put(w, 2, b, 0, -Math.PI / 2);
      press(w, 0, HOOK);
      press(w, 2, HOOK);
      run(w);
      expect(w.haul!.boxes[0]!.by).toBe(who);
      // Phím đã dùng cho hàng thì không móc sang xe.
      expect(w.cars.map((c) => c.hook)).toEqual([0, 0, 0, 0]);
    }
  });
  it('giữ phím hay nhấn lại trong 0,3 giây không thả; sau đó nhấn mới thả, chờ 1 giây mới móc lại', () => {
    const w = field();
    Object.assign(w.haul!.boxes[0]!, { x: 0, z: 8 });
    put(w, 0, 0, 0);
    press(w, 0, HOOK);
    run(w, 5);
    press(w, 0, 0);
    run(w);
    press(w, 0, HOOK);
    run(w, 60);
    expect(loadOf(w, 0)).toBeTruthy();
    press(w, 0, 0);
    run(w);
    press(w, 0, HOOK);
    run(w);
    expect(loadOf(w, 0)).toBeUndefined();
    expect(boxNear(w, 0)).toBe(-1);
    press(w, 0, 0);
    run(w, 59);
    expect(boxNear(w, 0)).toBe(-1);
    run(w);
    expect(boxNear(w, 0)).toBe(0);
  });
  it('móc được hàng thì mất miễn đòn, khiên thì giữ', () => {
    const w = field();
    Object.assign(w.haul!.boxes[0]!, { x: 0, z: 8 });
    put(w, 0, 0, 0);
    Object.assign(w.cars[0]!, { safe: 100, shield: 200 });
    press(w, 0, HOOK);
    run(w);
    expect(w.cars[0]!.safe).toBe(0);
    expect(w.cars[0]!.shield).toBeGreaterThan(0);
  });
  it('chở hàng thì chậm hơn, hàng nặng chậm hơn nữa', () => {
    const top = (kind: number): number => {
      const w = field();
      put(w, 0, -100, 40, Math.PI / 2, 10);
      if (kind >= 0) give(w, 0, 0, kind);
      press(w, 0, GAS);
      let v = 0;
      for (let i = 0; i < 300; i++) {
        run(w);
        v = Math.max(v, speedOf(w.cars[0]!));
      }
      return v;
    };
    const [free, one, two] = [top(-1), top(0), top(1)];
    expect(one / free).toBeCloseTo(0.85, 1);
    expect(two / free).toBeCloseTo(0.6, 1);
  });
});

describe('Rơi hàng', () => {
  /** Hai xe chạm nhau với tốc độ áp sát v; trả về ai còn hàng. */
  const crash = (v: number, foe = 2, base = 0): World => {
    const w = field();
    put(w, 0, 0, 0, Math.PI / 2, base);
    put(w, foe, -2.7, 0, Math.PI / 2, base + v);
    give(w, 0);
    run(w);
    return w;
  };
  it('va đối phương từ 12 m/s mới rơi', () => {
    // Trong tick đó ma sát trừ chưa tới 0,2 m/s.
    expect(loadOf(crash(11.9), 0)).toBeTruthy();
    const w = crash(12.4);
    expect(loadOf(w, 0)).toBeUndefined();
    expect(w.haul!.men[2]!.knocks).toBe(1);
    // Văng theo hướng bị đẩy.
    expect(w.haul!.boxes[0]!.x).toBeGreaterThan(0);
    expect(loadOf(crash(20, 1), 0)).toBeTruthy();
    expect(loadOf(crash(2, 2, 27), 0)).toBeTruthy();
  });
  it('hai xe cùng chở va nhau thì cả hai cùng rơi', () => {
    const w = field();
    put(w, 0, 0, 0, Math.PI / 2, 10);
    put(w, 2, 2.6, 0, -Math.PI / 2, 10);
    give(w, 0, 0);
    give(w, 2, 1);
    run(w);
    expect(w.haul!.boxes.filter((b) => b.state === CARRIED)).toHaveLength(0);
  });
  it('khiên đỡ một lần rồi vỡ', () => {
    const w = field();
    put(w, 0, 0, 0, Math.PI / 2);
    put(w, 2, -2.7, 0, Math.PI / 2, 25);
    give(w, 0);
    w.cars[0]!.shield = 300;
    run(w);
    expect(loadOf(w, 0)).toBeTruthy();
    expect([w.cars[0]!.shield, w.cars[0]!.safe]).toEqual([0, 40]);
  });
  it.each(YARD_IDS)('rơi ở đâu cũng móc được: trong sân, ngoài vật cản, ngoài hai kho (%s)', (map) => {
    for (let x = -115; x <= 115; x += 5) {
      for (let z = -70; z <= 70; z += 5) {
        const [a, b] = clearSpot(YARDS[map], x, z);
        expect(Math.abs(a)).toBeLessThanOrEqual(HAUL.halfX - 3);
        expect(Math.abs(b)).toBeLessThanOrEqual(HAUL.halfZ - 3);
        expect(gap(map, a, b)).toBeGreaterThan(1.2);
        for (const t of [0, 1]) expect(Math.hypot(a - depotX(t), b)).toBeGreaterThan(HAUL.depotR);
      }
    }
  });
  it.each(YARD_IDS)('va rào, va vật cản, bị kho đối phương đẩy ra đều không rơi và không được điểm (%s)', (map) => {
    for (const [x, z, yaw] of [[95, 40, Math.PI / 2], [45, 24, 0], [41, 24, Math.PI], [20, 14, Math.PI / 2], [70, 0, Math.PI / 2]] as const) {
      if (gap(map, x, z) < 1.2) continue;
      const w = field(2, map);
      put(w, 0, x, z, yaw, 28);
      give(w, 0);
      press(w, 0, GAS);
      for (let i = 0; i < 180; i++) {
        run(w);
        const c = w.cars[0]!;
        expect(Math.hypot(c.x - depotX(1), c.z)).toBeGreaterThan(HAUL.depotR);
        expect(Math.abs(c.x)).toBeLessThan(HAUL.halfX);
        expect(gap(map, c.x, c.z)).toBeGreaterThan(1);
      }
      expect(loadOf(w, 0)).toBeTruthy();
      expect(w.haul!.score).toEqual([0, 0]);
    }
  });
});

describe.each(YARD_IDS)('Hình sân %s', (map) => {
  const { posts, stacks, spots } = YARDS[map];
  it('hai nửa đối xứng, đủ 12 điểm ra hàng, bốn điểm đầu ở vạch giữa', () => {
    expect(MAP_IDS).not.toContain(map);
    for (const list of [posts, stacks, spots]) for (const [x, z, ...size] of list) expect(list).toContainEqual([x ? -x : 0, z, ...size]);
    expect(spots.length).toBe(12);
    expect(spots.slice(0, 4).every(([x]) => x === 0)).toBe(true);
  });
  it('điểm ra hàng, chỗ xuất phát và quanh kho đều thoáng', () => {
    for (const [x, z] of spots) expect(gap(map, x, z)).toBeGreaterThan(HAUL.apart);
    for (const t of [0, 1]) {
      for (let n = 0; n < 4; n++) expect(gap(map, startAt(t, n, 4).x, startAt(t, n, 4).z)).toBeGreaterThan(5);
      expect(gap(map, depotX(t), 0)).toBeGreaterThan(HAUL.depotR + 10);
    }
  });
  it('khe giữa hai vật cản, và giữa vật cản với rào, rộng ít nhất 14 m', () => {
    const all = [...posts.map(([x, z, r]) => [x, z, r, r] as const), ...stacks];
    all.forEach(([x, z, hx, hz], i) => {
      expect(HAUL.halfZ - Math.abs(z) - hz).toBeGreaterThanOrEqual(14);
      for (const [a, b, p, q] of all.slice(i + 1)) expect(Math.max(Math.abs(x - a) - hx - p, Math.abs(z - b) - hz - q)).toBeGreaterThanOrEqual(14);
    });
  });
  it('đường của máy lái tới được mọi điểm ra hàng mà không đi xuyên vật cản', () => {
    for (const team of [0, 1]) for (const [x, z] of spots) {
      const me = { x: depotX(team), z: 14 };
      let left = 40;
      for (; Math.hypot(me.x - x, me.z - z) > 0.6 && left; left--) {
        const [a, b] = way(map, team, me, x, z);
        const far = Math.hypot(a - me.x, b - me.z);
        for (let k = 1; k <= far; k++) expect(gap(map, me.x + ((a - me.x) * k) / far, me.z + ((b - me.z) * k) / far)).toBeGreaterThan(1.2);
        [me.x, me.z] = [a, b];
      }
      expect(left).toBeGreaterThan(0);
    }
  });
});

describe('Giao hàng và hết trận', () => {
  /** Xe i sắp vào kho mình ngay tick tới. */
  const door = (w: World, i: number, box: number, kind = 0): void => {
    const side = w.cars[i]!.team ? 1 : -1;
    put(w, i, side * (HAUL.depotX - HAUL.depotR - 0.1), 0, (side * Math.PI) / 2, 20);
    give(w, i, box, kind);
  };
  it('vào kho là được điểm, một kiện không tính hai lần, loại mới bốc ngay và ra sau 4 giây', () => {
    const w = field();
    door(w, 0, 0, 1);
    run(w, 30);
    expect(w.haul!.score).toEqual([3, 0]);
    expect(w.haul!.men[0]).toMatchObject({ sent: 1, points: 3 });
    const b = w.haul!.boxes[0]!;
    const { kind } = b;
    expect(b.state).toBe(WAITING);
    run(w, 145);
    expect(b.spot).toBe(-1);
    run(w, 15);
    expect(b.spot).toBeGreaterThanOrEqual(0);
    expect(b.state).toBe(WAITING);
    run(w, 60);
    expect([b.state, b.kind]).toEqual([LYING, kind]);
  });
  it('vừa bị đánh rơi đúng tick vào kho thì không được điểm', () => {
    const w = field();
    door(w, 0, 0);
    w.cars[0]!.vx = 0;
    w.cars[0]!.x = -(HAUL.depotX - HAUL.depotR + 0.5);
    put(w, 2, w.cars[0]!.x + 2.6, 0, -Math.PI / 2, 30);
    run(w);
    expect(w.haul!.score).toEqual([0, 0]);
    expect(w.haul!.boxes[0]!.state).toBe(LYING);
  });
  it('giao đúng tick cuối vẫn tính, tick sau thì không', () => {
    for (const [late, score] of [[0, 1], [1, 0]] as const) {
      const w = field();
      w.haul!.score = [0, 2];
      w.tick = w.go + HAUL.time - 1 + late;
      if (late) w.haul!.over = w.tick;
      door(w, 0, 0);
      run(w);
      expect(w.haul!.score[0]).toBe(score);
      expect(w.haul!.over).toBe(w.go + HAUL.time);
      if (!late) expect([settled(w), haulWinner(w)]).toEqual([true, 1]);
    }
  });
  it('hòa thì chơi tiếp tới khi có đội vượt lên, quá 60 giây vẫn bằng thì hòa', () => {
    const w = field();
    w.tick = w.go + HAUL.time - 1;
    run(w, 2);
    expect([w.haul!.over, haulLeft(w).extra]).toEqual([0, true]);
    // Hai đội giao cùng tick: cộng cả hai rồi mới xét, nên vẫn hòa và chơi tiếp.
    door(w, 0, 0);
    door(w, 2, 1);
    run(w);
    expect([w.haul!.score, w.haul!.over]).toEqual([[1, 1], 0]);
    const v = structuredClone(w);
    put(v, 0, 0, 0);
    door(v, 2, 2);
    run(v);
    expect([v.haul!.over, haulWinner(v)]).toEqual([v.tick, 1]);
    run(w, HAUL.extra);
    expect([w.haul!.over, haulWinner(w)]).toEqual([w.go + HAUL.time + HAUL.extra, -1]);
  });
  it('mọi điểm ra hàng bị chiếm thì kiện đợi và giữ nguyên loại', () => {
    const w = field(4);
    // Kiện 0 đợi ra; 4 kiện và 8 xe đứng kín 12 điểm.
    Object.assign(w.haul!.boxes[0]!, { state: WAITING, kind: 1, at: w.tick, spot: -1 });
    YARDS.san.spots.forEach(([x, z], i) => (i < 4 ? Object.assign(w.haul!.boxes[i + 1]!, { x, z, at: w.tick + 1000 }) : put(w, i - 4, x, z)));
    run(w, 300);
    expect(w.haul!.boxes[0]).toMatchObject({ state: WAITING, kind: 1, spot: -1 });
    put(w, 0, 80, 50);
    run(w, HAUL.warn + 1);
    expect(w.haul!.boxes[0]).toMatchObject({ state: LYING, kind: 1, spot: 4 });
  });
  it('nằm yên 15 giây thì ra lại ở điểm khác, giữ nguyên loại', () => {
    const w = field();
    const b = Object.assign(w.haul!.boxes[0]!, { x: YARDS.san.spots[4]![0], z: YARDS.san.spots[4]![1], kind: 1, spot: 4 });
    run(w, HAUL.stale + HAUL.warn + 2);
    expect([b.state, b.kind]).toEqual([LYING, 1]);
    expect(b.spot).not.toBe(4);
  });
});

describe('Cả trận', () => {
  it.each(YARD_IDS.flatMap((map) => [2, 3, 4].map((n) => [map, n] as const)))('máy đấu máy: số kiện không đổi, không bao giờ hai kiện nặng, đội nào cũng có điểm, không xe nào kẹt (%s, mỗi đội %i)', (map, n) => {
    const w = createWorld(Array.from({ length: 2 * n }, (_, i) => (i < n ? 0 : 1)), map);
    const still = w.cars.map(() => 0);
    while (!w.haul!.over) {
      w.cars.forEach((_, i) => think(w, i, 0.1 + ((i * 3) % 8) / 10));
      run(w);
      expect(w.haul!.boxes.length).toBe(n + 1);
      expect(w.haul!.boxes.filter((b) => b.kind).length).toBeLessThan(2);
      const by = w.haul!.boxes.filter((b) => b.state === CARRIED).map((b) => b.by);
      expect(new Set(by).size).toBe(by.length);
      if (w.tick > w.go) w.cars.forEach((c, i) => (still[i] = Math.abs(speedOf(c)) < 2 ? still[i]! + 1 : 0));
      expect(Math.max(...still)).toBeLessThan(300);
    }
    expect(Math.min(...w.haul!.score)).toBeGreaterThan(5);
    expect(w.haul!.men.reduce((s, m) => s + m.points, 0)).toBe(w.haul!.score[0]! + w.haul!.score[1]!);
    expect(w.haul!.men.map((m) => m.points)[order(w)[0]!]).toBe(Math.max(...w.haul!.men.map((m) => m.points)));
  });
  it('hai bot cùng đội không nhắm một kiện, tối đa nửa đội đi cản', () => {
    const w = field(4);
    give(w, 4, 0);
    give(w, 5, 1);
    give(w, 6, 2);
    [4, 5, 6].forEach((i) => put(w, i, i * 3 - 30, 10));
    [0, 1, 2, 3].forEach((i) => put(w, i, i * 3 - 30, 0));
    const all = [...jobs(w, 0).values()];
    const boxes = all.flatMap((j) => (j.box ? [j.box] : []));
    expect(new Set(boxes).size).toBe(boxes.length);
    expect(all.filter((j) => j.foe).length).toBeLessThanOrEqual(2);
  });
  it('4 xe cùng vào kho mình vẫn thoát ra được', () => {
    const w = field(4);
    [0, 1, 2, 3].forEach((i) => put(w, i, -70 - i, i * 3 - 4.5, -Math.PI / 2, 25));
    for (let t = 0; t < 600; t++) {
      [0, 1, 2, 3].forEach((i) => think(w, i, 0.5));
      run(w);
    }
    for (const i of [0, 1, 2, 3]) expect(Math.hypot(w.cars[i]!.x + 85, w.cars[i]!.z)).toBeGreaterThan(9);
  });
  it('gửi qua mạng không mất gì; máy chủ cũ không gửi phần hàng thì vẫn đọc được', () => {
    const w = field();
    give(w, 0);
    w.haul!.score = [2, 5];
    const to = unpack(JSON.parse(JSON.stringify(pack(w))), 'san');
    expect(to.haul).toEqual(JSON.parse(JSON.stringify(w.haul)));
    const old = pack(createWorld([0, 1], 'xuan'));
    delete old.h;
    expect(unpack(old, 'xuan').haul).toBeNull();
  });
  it('phanh sau khi trận xong', () => {
    const w = field();
    put(w, 0, 0, 0, Math.PI / 2, 25);
    w.haul!.over = w.tick;
    for (const c of w.cars) c.done = w.tick;
    press(w, 0, GAS);
    run(w, 200);
    expect(Math.abs(speedOf(w.cars[0]!))).toBeLessThan(2);
    expect(w.cars[0]!.btn & (GAS | BRAKE)).not.toBe(GAS);
  });
});

describe('Phòng', () => {
  const life = { emptyMs: 1e6, waitMs: 1e6, raceHoldMs: 1e6, lobbyHoldMs: 1e6 };
  const guest = (name: string, more: Partial<Player> = {}): Player & { room: RoomInfo; k: number } => {
    const p = { name, driver: 'cao', kart: 'classic', gear: 'none', kit: 'none', slot: 0, car: -1, queue: [], ack: 0, fat: 0, quiet: 0, key: name, away: 0, mood: 0, k: -1, ...more } as unknown as Player & { room: RoomInfo; k: number };
    p.send = (m: ServerMsg) => {
      if (m.t === 'room') p.room = structuredClone(m.room);
      if (m.t === 'w') p.k = m.w.k;
    };
    return p;
  };
  it('kiểu đội nhỏ nhất đủ chỗ', () => {
    expect([1, 4, 5, 6, 7, 8].map((n) => fitMode('cargo', 'solo', n))).toEqual(['duo', 'duo', 'trio', 'trio', 'quad', 'quad']);
    expect([fitMode('cargo', 'quad', 2), fitMode('race', 'solo', 8)]).toEqual(['quad', 'solo']);
    expect([carsOf('cargo', 'duo'), carsOf('race', 'duo')]).toEqual([4, MODES.duo.cars]);
  });
  it('chơi một mình: 4 xe, một máy cùng đội', () => {
    const r = new Room('AAAA', { ...life, practice: true, bots: 7, rule: 'cargo' });
    const p = guest('a');
    r.add(p);
    expect(p.room.seats.map((s) => [s.team, s.kind])).toEqual([[0, 'man'], [0, 'bot'], [1, 'bot'], [1, 'bot']]);
    expect([p.room.map, p.room.mode]).toEqual(['san', 'duo']);
  });
  it('đổi sang Tranh hàng thì tự đổi kiểu đội, chia đều người vào hai đội, máy lấp chỗ trống lúc bắt đầu', () => {
    const r = new Room('AAAA', life);
    const [a, b, c] = ['a', 'b', 'c'].map((n) => guest(n)) as [ReturnType<typeof guest>, ReturnType<typeof guest>, ReturnType<typeof guest>];
    r.add(a);
    r.handle(a, { t: 'rule', rule: 'cargo' });
    r.add(b);
    r.add(c);
    expect([a, b, c].map((p) => p.slot)).toEqual([0, 2, 1]);
    r.handle(a, { t: 'mode', mode: 'solo' });
    expect(r.mode).toBe('duo');
    r.handle(a, { t: 'start' });
    expect(a.room.seats.map((s) => s.kind)).toEqual(['man', 'man', 'man', 'bot']);
    // Rời giữa trận: máy lái thay, hàng và điểm giữ nguyên.
    const w = r.world!;
    w.tick = w.go + 5;
    give(w, 2);
    w.haul!.score = [1, 2];
    r.remove(b);
    expect(a.room.seats[2]).toMatchObject({ kind: 'bot', name: 'b (máy)' });
    r.tick();
    expect([!!loadOf(w, 2), w.haul!.score, w.cars[2]!.dead]).toEqual([true, [1, 2], 0]);
    // Vào muộn thì ngồi xem.
    const d = guest('d');
    r.add(d);
    expect(d.car).toBe(-1);
  });
  it('tám người đang Đơn lẻ đổi sang Tranh hàng thì thành 4v4 đủ chỗ', () => {
    const r = new Room('AAAA', life);
    const all = Array.from({ length: 8 }, (_, i) => guest(String(i)));
    all.forEach((p) => r.add(p));
    r.handle(all[0]!, { t: 'rule', rule: 'cargo' });
    expect(r.mode).toBe('quad');
    expect(new Set(all.map((p) => p.slot)).size).toBe(8);
  });
  it('đợi mọi người dựng cảnh xong mới đếm giờ, không đợi mãi, và không đợi trang bản cũ', () => {
    const r = new Room('AAAA', { ...life, rule: 'cargo' });
    const a = guest('a', { loads: true });
    const b = guest('b', { loads: true });
    const c = guest('c');
    [a, b, c].forEach((p) => r.add(p));
    const ticks = (n: number): void => {
      for (let i = 0; i < n; i++) r.tick();
    };
    r.handle(a, { t: 'start' });
    ticks(30);
    expect([r.world!.tick, a.k]).toEqual([0, 0]);
    r.handle(a, { t: 'ready', n: a.room.race });
    ticks(30);
    expect(r.world!.tick).toBe(0);
    r.handle(b, { t: 'ready', n: a.room.race });
    ticks(30);
    expect(r.world!.tick).toBe(30);
    // Trận sau: không ai báo thì tối đa 15 giây.
    r.world!.haul!.over = 30;
    r.world!.cars.forEach((q) => (q.done = 30));
    r.handle(a, { t: 'start' });
    ticks(15 * 60);
    expect(r.world!.tick).toBe(0);
    ticks(10);
    expect(r.world!.tick).toBe(10);
  });
  it('chọn sân: nhớ riêng với bản đồ đua, chỉ chủ phòng đổi được, ngẫu nhiên thì không lặp lại sân vừa chơi', () => {
    const r = new Room('AAAA', { ...life, rule: 'cargo', map: 'dong' });
    const [a, b] = [guest('a'), guest('b')];
    r.add(a);
    r.add(b);
    expect(a.room.yard).toBe('san');
    r.handle(b, { t: 'yard', yard: 'cang' });
    expect(a.room.yard).toBe('san');
    r.handle(a, { t: 'yard', yard: 'cang' });
    expect([b.room.yard, b.room.pick]).toEqual(['cang', 'dong']);
    r.handle(a, { t: 'start' });
    expect([a.room.map, r.world!.map]).toEqual(['cang', 'cang']);
    const again = (): string => {
      r.world!.cars.forEach((c) => (c.done = 9));
      r.handle(a, { t: 'start' });
      return a.room.map;
    };
    r.world!.cars.forEach((c) => (c.done = 9));
    r.handle(a, { t: 'yard', yard: 'any' });
    expect([again(), again(), again()]).toEqual(['san', 'cang', 'san']);
  });
  it('tin từ mạng', () => {
    expect(parse('{"t":"ready","n":3}')).toEqual({ t: 'ready', n: 3 });
    expect(parse('{"t":"ready","n":-1}')).toBeNull();
    expect(parse('{"t":"rule","rule":"cargo"}')).toEqual({ t: 'rule', rule: 'cargo' });
    expect(parse('{"t":"map","map":"san"}')).toBeNull();
    expect(parse('{"t":"yard","yard":"cang"}')).toEqual({ t: 'yard', yard: 'cang' });
    expect(parse('{"t":"yard","yard":"xuan"}')).toBeNull();
  });
});
