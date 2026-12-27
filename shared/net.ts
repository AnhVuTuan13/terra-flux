import type { MapId, MapPick } from './maps.ts';
import type { Car, Thing, World } from './sim.ts';

export const MAX_CARS = 8;
export type Mode = 'solo' | 'duo' | 'trio' | 'quad';
/** size: số người mỗi đội; cars: số xe trong trận. */
export const MODES: Record<Mode, { label: string; size: number; cars: number }> = {
  solo: { label: 'Đơn lẻ', size: 1, cars: 8 },
  duo: { label: 'Đội 2', size: 2, cars: 8 },
  trio: { label: 'Đội 3', size: 3, cars: 6 },
  quad: { label: 'Đội 4', size: 4, cars: 8 },
};
export const teamOf = (mode: Mode, slot: number): number => Math.floor(slot / MODES[mode].size);

export const DRIVER_IDS = ['ech', 'cao', 'tete', 'noc', 'tho', 'rua', 'canhcut', 'gaumeo', 'gautruc'] as const;
export type DriverId = (typeof DRIVER_IDS)[number];
export const KART_IDS = ['classic', 'monster', 'flux', 'bubble', 'trail'] as const;
export type KartId = (typeof KART_IDS)[number];
/** Phụ kiện nhân vật. */
export const GEAR_IDS = ['racer', 'none', 'speed', 'monster', 'explorer', 'winter', 'tet', 'halloween'] as const;
export type GearId = (typeof GEAR_IDS)[number];
/** Phụ kiện xe. */
export const KIT_IDS = ['none', 'spring', 'summer', 'autumn', 'winter', 'tet', 'halloween'] as const;
export type KitId = (typeof KIT_IDS)[number];
/** Vẻ ngoài: chỉ để nhìn, mọi xe chạy và va chạm như nhau. */
export interface Look {
  driver: DriverId;
  kart: KartId;
  gear: GearId;
  kit: KitId;
}

export interface Seat extends Look {
  name: string;
  /** none: chỗ trống; trong trận là người đã rời đi. */
  kind: 'man' | 'bot' | 'none';
  team: number;
  /** Số thứ tự chỗ ngồi, quyết định màu khi đua đơn. */
  slot: number;
  /** Đang rớt mạng: chỗ được giữ, trong trận thì máy lái tạm. */
  away?: boolean;
}
export interface RoomInfo {
  code: string;
  name: string;
  /** Bản đồ chủ phòng chọn, và bản đồ của trận này. */
  pick: MapPick;
  map: MapId;
  locked: boolean;
  /** Số giây còn lại trước khi phòng chờ tự đóng. */
  left: number;
  mode: Mode;
  /** Phòng chờ: mọi chỗ ngồi. Trong trận: chỉ các xe đang đua, cùng thứ tự với xe trong World. */
  seats: Seat[];
  /** Vị trí của người nhận tin trong seats; -1 là vào muộn, đang ngồi xem. */
  you: number;
  /** Bằng you thì người nhận tin là chủ phòng; -2 là chủ phòng đang ngồi xem. */
  host: number;
  /** Tên những người đang ngồi xem trận này. */
  watch: string[];
  racing: boolean;
  /** Số thứ tự trận; đổi là trận mới. */
  race: number;
}

/** Một dòng trong danh sách phòng ở trang đầu. */
export interface RoomRow {
  code: string;
  name: string;
  locked: boolean;
  mode: Mode;
  pick: MapPick;
  people: number;
  max: number;
  racing: boolean;
  /** Giây còn lại; phòng đang đua thì là 0. */
  left: number;
}
export const NAME_MAX = 14;
export const ROOM_NAME_MAX = 24;
export const PASS_MAX = 16;

/** Biểu cảm nhanh, bấm phím 1 tới 4. */
export const MOODS = [
  { face: '😂', name: 'Cười' },
  { face: '😭', name: 'Khóc' },
  { face: '😡', name: 'Giận' },
  { face: '👋', name: 'Vẫy tay' },
] as const;

export type ClientMsg =
  | (Look & { t: 'hello'; name: string; join?: string; pass?: string; room?: string; map?: MapPick; practice?: boolean; bots?: number })
  /** Vào lại đúng chỗ cũ sau khi rớt mạng, bằng khóa nhận được lúc vào phòng. */
  | { t: 'back'; key: string }
  | { t: 'map'; map: MapPick }
  | { t: 'mode'; mode: Mode }
  | { t: 'seat'; slot: number }
  | { t: 'bot'; slot: number; on: boolean }
  | { t: 'start' }
  | { t: 'lobby' }
  /** n: thứ tự trong MOODS. */
  | { t: 'mood'; n: number }
  | { t: 'leave' }
  | { t: 'i'; q: number; b: number; s: number }
  | { t: 'ping'; c: number };

export type ServerMsg =
  | { t: 'room'; room: RoomInfo }
  /** Khóa giữ chỗ, chỉ gửi cho chính người đó. */
  | { t: 'key'; key: string }
  | { t: 'w'; a: number; w: Packed }
  | { t: 'pong'; c: number }
  /** i: chỗ trong RoomInfo.seats. */
  | { t: 'mood'; i: number; n: number }
  /** Máy chủ hỏi còn đó không; trả lời bằng ping. */
  | { t: 'beat' }
  | { t: 'err'; m: string; ask?: string };

const CAR_KEYS = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'yawV', 's', 'd', 'prog', 'flux', 'steer', 'btn', 'prev', 'st', 'drift', 'driftT', 'mini',
  'hook', 'hookId', 'hookL', 'hookT', 'hookCd',
  'item', 'itemAt', 'used', 'usedAt', 'spin', 'safe', 'shield', 'slow', 'bumpAt', 'bump', 'dead', 'ground', 'done', 'slip', 'boosting', 'team', 'cut', 'leap',
] as const satisfies readonly (keyof Car)[];
const THING_KEYS = ['id', 'kind', 's', 'd', 'v', 'aim', 'born', 'slot', 'team'] as const satisfies readonly (keyof Thing)[];

export interface Packed {
  k: number;
  g: number;
  n: number;
  c: number[][];
  b: number[][];
  q: number[];
}
const round = (v: number): number => Math.round(v * 1000) / 1000;
export const pack = (w: World): Packed => ({
  k: w.tick,
  g: w.go,
  n: w.next,
  c: w.cars.map((c) => CAR_KEYS.map((k) => round(c[k]))),
  b: w.things.map((b) => THING_KEYS.map((k) => round(b[k]))),
  q: w.crates,
});
const read = <T>(keys: readonly (keyof T)[], v: number[]): T => Object.fromEntries(keys.map((k, i) => [k, v[i]])) as T;
export const unpack = (p: Packed, map: MapId): World => ({
  map,
  tick: p.k,
  go: p.g,
  next: p.n,
  cars: p.c.map((v) => read<Car>(CAR_KEYS, v)),
  things: p.b.map((v) => read<Thing>(THING_KEYS, v)),
  crates: p.q,
});

/** Điểm theo hạng; trận ít xe thì chỉ dùng các mức đầu. */
export const PLACE_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Điểm từng đội theo thứ hạng của các xe, đội cao điểm đứng trước; bằng điểm thì đội có xe hạng cao nhất thắng (hai đội không thể trùng hạng). */
export function teamScores(ranking: number[], teams: number[]): { team: number; points: number }[] {
  const sum = new Map<number, number>();
  ranking.forEach((slot, r) => sum.set(teams[slot]!, (sum.get(teams[slot]!) ?? 0) + PLACE_POINTS[r]!));
  return [...sum].map(([team, points]) => ({ team, points })).sort((a, b) => b.points - a.points);
}
