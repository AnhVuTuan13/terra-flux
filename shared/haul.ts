import { roll } from './hazards.ts';
import type { YardId } from './maps.ts';
import type { Car, World } from './sim.ts';

/** Tranh hàng: hai đội chở hàng ở giữa sân về kho mình. Luật đầy đủ ở CARGO-CLASH.md; mọi số đều là số thử. */
export const HAUL = {
  /** Nửa dài (trục x) và nửa rộng (trục z) của sân. */
  halfX: 110,
  halfZ: 65,
  depotX: 85,
  depotR: 9,
  startX: 70,
  time: 180 * 60,
  extra: 60 * 60,
  /** Giây cuối được báo gấp, tính bằng tick. */
  rush: 30 * 60,
  /** [hàng thường, hàng nặng]. */
  points: [1, 3],
  top: [0.85, 0.6],
  turn: [1, 0.85],
  heavyOdds: 0.25,
  reach: 12,
  /** Trong tầm này thì hướng nào cũng móc được. */
  close: 4,
  cone: 0.88,
  /** Bấm lại trong chừng này tick sau khi móc thì không thả. */
  lock: 18,
  /** Tốc độ áp sát làm rơi hàng, m/s. */
  knock: 12,
  throw: 4,
  /** Vừa mất hàng thì chờ rồi mới móc lại. */
  rest: 60,
  /** Giao xong chừng này tick thì ra kiện mới, báo trước warn tick. */
  again: 240,
  warn: 60,
  /** Kiện nằm yên quá lâu thì ra lại ở điểm khác. */
  stale: 900,
  apart: 6,
  flux: 2.5,
};
/** Phần riêng của từng sân; cỡ sân, kho và chỗ xuất phát thì sân nào cũng như nhau. */
export interface Yard {
  /** Vật cản tròn: x, z, bán kính. */
  posts: readonly (readonly [number, number, number])[];
  /** Vật cản chữ nhật, cạnh song song với sân: x, z, nửa dài theo x, nửa rộng theo z. */
  stacks: readonly (readonly [number, number, number, number])[];
  /** Điểm ra hàng; bốn điểm đầu nằm trên vạch giữa sân, dùng lúc mở trận. */
  spots: readonly (readonly [number, number])[];
}
/** Một vật ở (x, z) và ba bản đối xứng của nó, để hai đội như nhau. */
const four = <T extends number[]>(x: number, z: number, ...size: T): (readonly [number, number, ...T])[] => [-x, x].flatMap((a) => [-z, z].map((b) => [a, b, ...size] as const));
const middle = [0, -16, 16].flatMap((x) => [-12, 12, -36, 36].map((z) => [x, z] as const));
export const YARDS: Record<YardId, Yard> = {
  san: { posts: four(45, 30, 6), stacks: [], spots: middle },
  // Bốn dãy container mỗi bên: lối giữa và hai lối cạnh rộng 14 m, hai lối sát rào rộng 24 m.
  cang: { posts: [], stacks: [...four(41, 12, 13, 5), ...four(41, 36, 13, 5)], spots: middle },
};
export const yardOf = (w: World): Yard => YARDS[w.map as YardId];
/** Kho của đội; đội 0 ở phía x âm. */
export const depotX = (team: number): number => (team ? 1 : -1) * HAUL.depotX;

export const LYING = 0;
export const CARRIED = 1;
export const WAITING = 2;
export interface Box {
  /** 0 thường, 1 nặng. */
  kind: number;
  state: number;
  x: number;
  z: number;
  /** Xe đang chở, -1 là không có. */
  by: number;
  /** Nằm sân hoặc đang chở: tick bắt đầu. Chờ ra: tick sẽ hiện. */
  at: number;
  /** Điểm ra hàng đã chọn, -1 là chưa chọn hoặc đã bị dời đi. */
  spot: number;
}
export interface Haul {
  boxes: Box[];
  score: number[];
  /** Từng xe: tick được móc lại, số kiện đã giao, điểm mang về, số lần làm đối phương rơi hàng. */
  men: { rest: number; sent: number; points: number; knocks: number }[];
  /** Tick kết thúc; 0 là đang chơi. */
  over: number;
  /** Chỉ dùng trong một tick ở máy chủ: những xe vừa bị va hoặc trúng đòn. */
  hits: { slot: number; from: number; x: number; z: number; sure: boolean }[];
}

export function createHaul(cars: number, map: YardId): Haul {
  const boxes = Array.from({ length: cars / 2 + 1 }, (_, i): Box => {
    const [x, z] = YARDS[map].spots[i % 4]!;
    // Bốn kiện đầu nằm đúng vạch giữa để hai đội cách đều; dư thì ra sau.
    return i < 4 ? { kind: 0, state: LYING, x, z, by: -1, at: 0, spot: i } : { kind: 0, state: WAITING, x: 0, z: 0, by: -1, at: -1, spot: -1 };
  });
  return { boxes, score: [0, 0], men: Array.from({ length: cars }, () => ({ rest: 0, sent: 0, points: 0, knocks: 0 })), over: 0, hits: [] };
}
/** Chỗ xuất phát: hai đội đối diện nhau qua giữa sân. n: thứ tự trong đội. */
export const startAt = (team: number, n: number, size: number): { x: number; z: number; yaw: number } => ({ x: (team ? 1 : -1) * HAUL.startX, z: (n - (size - 1) / 2) * 8, yaw: ((team ? -1 : 1) * Math.PI) / 2 });

export const loadOf = (w: World, slot: number): Box | undefined => w.haul?.boxes.find((b) => b.state === CARRIED && b.by === slot);
/** Kiện sẽ móc được nếu bấm ngay lúc này; -1 là không có. */
export function boxNear(w: World, slot: number): number {
  const h = w.haul;
  const c = w.cars[slot]!;
  if (!h || h.over || c.dead || c.done || w.tick < h.men[slot]!.rest) return -1;
  let best = HAUL.reach;
  let id = -1;
  h.boxes.forEach((b, i) => {
    if (b.state !== LYING) return;
    const dx = b.x - c.x;
    const dz = b.z - c.z;
    const far = Math.hypot(dx, dz);
    if (far > best || (far > HAUL.close && (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / far < HAUL.cone)) return;
    best = far;
    id = i;
  });
  return id;
}

/** Xử lý phím móc của mọi xe cùng lúc, nên thứ tự xe không quyết định ai được hàng. Trả về những xe mà lần nhấn này đã dùng cho hàng. */
export function grab(w: World, HOOK: number): Set<number> {
  const h = w.haul!;
  const used = new Set<number>();
  const want = new Map<number, { slot: number; far: number }[]>();
  w.cars.forEach((c, slot) => {
    if (c.spin || c.dead || c.done || !(c.btn & ~c.prev & HOOK)) return;
    const b = loadOf(w, slot);
    if (b) {
      used.add(slot);
      if (w.tick - b.at >= HAUL.lock) loosen(w, b, 0, 0);
      return;
    }
    const id = c.hook ? -1 : boxNear(w, slot);
    if (id < 0) return;
    used.add(slot);
    const q = h.boxes[id]!;
    want.set(id, [...(want.get(id) ?? []), { slot, far: Math.hypot(q.x - c.x, q.z - c.z) }]);
  });
  for (const [id, list] of want) {
    list.sort((a, b) => a.far - b.far);
    // Bằng nhau tuyệt đối thì không ai được, bấm lại.
    if (list[1] && list[1].far === list[0]!.far) continue;
    const { slot } = list[0]!;
    Object.assign(h.boxes[id]!, { state: CARRIED, by: slot, at: w.tick, spot: -1 });
    w.cars[slot]!.safe = 0;
  }
  return used;
}

/** Đẩy một điểm vào chỗ móc được: trong sân, ngoài vật cản và ngoài hai kho. */
export function clearSpot(yard: Yard, x: number, z: number): [number, number] {
  for (let n = 0; n < 3; n++) {
    for (const [cx, cz, r] of [...yard.posts.map(([a, b, r]) => [a, b, r + 2] as const), [depotX(0), 0, HAUL.depotR + 2] as const, [depotX(1), 0, HAUL.depotR + 2] as const]) {
      const dx = x - cx;
      const dz = z - cz;
      const far = Math.hypot(dx, dz);
      if (far >= r) continue;
      // Đúng tâm thì đẩy về phía giữa sân.
      const [nx, nz] = far > 0.01 ? [dx / far, dz / far] : [-Math.sign(cx), 0];
      x = cx + nx * r;
      z = cz + nz * r;
    }
    for (const [cx, cz, hx, hz] of yard.stacks) {
      const inX = hx + 2 - Math.abs(x - cx);
      const inZ = hz + 2 - Math.abs(z - cz);
      if (inX <= 0 || inZ <= 0) continue;
      // Ra theo cạnh gần nhất.
      if (inX < inZ) x += x < cx ? -inX : inX;
      else z += z < cz ? -inZ : inZ;
    }
    x = Math.min(HAUL.halfX - 3, Math.max(3 - HAUL.halfX, x));
    z = Math.min(HAUL.halfZ - 3, Math.max(3 - HAUL.halfZ, z));
  }
  return [x, z];
}
/** Hàng rời khỏi xe, văng theo hướng (dx, dz). */
function loosen(w: World, b: Box, dx: number, dz: number): void {
  const [x, z] = clearSpot(yardOf(w), b.x + dx * HAUL.throw, b.z + dz * HAUL.throw);
  w.haul!.men[b.by]!.rest = w.tick + HAUL.rest;
  Object.assign(b, { state: LYING, x, z, by: -1, at: w.tick, spot: -1 });
}

/** Cho hàng đang chở đi theo xe, gọi ở cuối mỗi tick. */
export function trail(w: World): void {
  for (const b of w.haul!.boxes) {
    if (b.state !== CARRIED) continue;
    const c = w.cars[b.by]!;
    const back = b.kind ? 3 : 2.5;
    b.x = c.x - Math.sin(c.yaw) * back;
    b.z = c.z - Math.cos(c.yaw) * back;
  }
}

const inDepot = (c: Car): boolean => Math.hypot(c.x - depotX(c.team), c.z) < HAUL.depotR;

/**
 * Rơi hàng, giao hàng, điểm, ra hàng mới, hết trận. Gọi sau mỗi step và chỉ ở máy chủ, vì máy người chơi chạy trước vài tick.
 * guard: khiên hoặc miễn đòn có đỡ được không.
 */
export function settleHaul(w: World, guard: (c: Car) => boolean): void {
  const h = w.haul;
  if (!h || h.over) return;
  const { hits } = h;
  h.hits = [];
  if (w.tick <= w.go) return;
  // 1. Rơi hàng trước, nên vừa bị đánh rơi thì không giao được trong cùng tick.
  const seen = new Set<number>();
  for (const q of hits) {
    const b = loadOf(w, q.slot);
    if (!b || seen.has(q.slot)) continue;
    seen.add(q.slot);
    if (!q.sure && guard(w.cars[q.slot]!)) continue;
    loosen(w, b, q.x, q.z);
    if (q.from >= 0) h.men[q.from]!.knocks++;
  }
  // 2. Giao hàng, cộng điểm cả hai đội rồi mới xét thắng.
  for (const b of h.boxes) {
    if (b.state !== CARRIED || !inDepot(w.cars[b.by]!)) continue;
    const man = h.men[b.by]!;
    const points = HAUL.points[b.kind]!;
    h.score[w.cars[b.by]!.team]! += points;
    man.sent++;
    man.points += points;
    // Bốc loại ngay lúc này rồi giữ nguyên cho tới khi hiện ra.
    const heavy = !h.boxes.some((q) => q !== b && q.kind) && roll(w.tick, b.by + 11) < HAUL.heavyOdds;
    Object.assign(b, { kind: Number(heavy), state: WAITING, by: -1, at: w.tick + HAUL.again, spot: -1 });
  }
  // 3. Hết giờ; hòa thì chơi tiếp tới khi có đội vượt lên.
  const t = w.tick - w.go;
  if (t >= HAUL.time && (h.score[0] !== h.score[1] || t >= HAUL.time + HAUL.extra)) {
    h.over = w.tick;
    for (const c of w.cars) c.done = w.tick;
    return;
  }
  // 4. Hàng bỏ lâu và hàng mới.
  for (const b of h.boxes) {
    if (b.state === LYING && w.tick - Math.max(b.at, w.go) >= HAUL.stale) Object.assign(b, { state: WAITING, at: w.tick + HAUL.warn, spot: -1 });
    if (b.state !== WAITING) continue;
    if (b.at < 0) b.at = w.go + HAUL.again;
    if (b.spot < 0 && w.tick >= b.at - HAUL.warn) {
      const { spots } = yardOf(w);
      const free = spots.flatMap(([x, z], i) => (openSpot(w, b, x, z) ? [i] : []));
      if (!free.length) continue;
      b.spot = free[Math.floor(roll(w.tick, h.boxes.indexOf(b) + 23) * free.length)]!;
      [b.x, b.z] = spots[b.spot]!;
      b.at = w.tick + HAUL.warn;
    }
    if (b.spot >= 0 && w.tick >= b.at) Object.assign(b, { state: LYING, at: w.tick });
  }
}
/** Kiện me tính cả chỗ nó vừa nằm, để nó ra lại ở điểm khác. */
const openSpot = (w: World, me: Box, x: number, z: number): boolean =>
  w.haul!.boxes.every((b) => (b !== me && b.state === WAITING && b.spot < 0) || Math.hypot(b.x - x, b.z - z) >= HAUL.apart) && w.cars.every((c) => Math.hypot(c.x - x, c.z - z) >= HAUL.apart);

/** Số tick còn lại của hiệp chính, hoặc của hiệp phụ khi đã quá giờ. */
export function haulLeft(w: World): { left: number; extra: boolean } {
  const t = Math.max(0, (w.haul!.over || w.tick) - w.go);
  const extra = t >= HAUL.time && w.haul!.score[0] === w.haul!.score[1];
  return { left: Math.max(0, HAUL.time + (extra ? HAUL.extra : 0) - t), extra };
}
/** Đội thắng; -1 là hòa. */
export const haulWinner = (w: World): number => {
  const [a, b] = w.haul!.score as [number, number];
  return a === b ? -1 : a > b ? 0 : 1;
};
