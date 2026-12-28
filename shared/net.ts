import type { MapId, MapPick, RaceMap, YardPick } from './maps.ts';
import type { Haul } from './haul.ts';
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
/** Chế độ: luật thắng thua, ghép được với mọi kiểu chia đội. Hình của từng chế độ ở client/src/rulecard.ts. */
export type Rule = 'race' | 'cup' | 'out' | 'cargo';
/** teams: cần ít nhất chừng này đội mới bắt đầu được. */
export const RULES: Record<Rule, { label: string; note: string; brief: string; teams: number }> = {
  race: { label: 'Đua thường', note: 'Ba vòng, ai về đích trước thì thắng.', brief: '', teams: 1 },
  cup: { label: 'Giải đấu', note: 'Đua liền 4 bản đồ, cộng điểm từng chặng, cao điểm nhất thì vô địch.', brief: 'Cộng điểm cả bốn chặng', teams: 2 },
  out: { label: 'Loại dần', note: 'Cứ 20 giây xe đứng cuối bị loại, trụ lại cuối cùng thì thắng.', brief: 'Cứ 20 giây loại xe đứng cuối', teams: 2 },
  cargo: { label: 'Tranh hàng', note: 'Hai đội móc hàng ở giữa sân chở về kho mình, 3 phút ai nhiều điểm hơn thì thắng.', brief: 'Móc hàng ở giữa sân, chở về kho đội mình', teams: 2 },
};
/** Số xe tối đa: Tranh hàng luôn đúng hai đội. */
export const carsOf = (rule: Rule, mode: Mode): number => (rule === 'cargo' ? MODES[mode].size * 2 : MODES[mode].cars);
/** Kiểu đội dùng được: giữ kiểu đang chọn, không được thì lấy kiểu nhỏ nhất đủ chỗ. */
export const fitMode = (rule: Rule, mode: Mode, people: number): Mode =>
  rule !== 'cargo' || (mode !== 'solo' && people <= carsOf(rule, mode)) ? mode : (['duo', 'trio', 'quad'] as const).find((m) => people <= carsOf(rule, m)) ?? 'quad';
export const STAGES = 4;
export interface Cup {
  maps: RaceMap[];
  /** Chặng đang đua, tính từ 0. */
  stage: number;
  /** Thứ tự về đích của các chặng đã xong; mỗi số là thứ tự xe trong World. */
  ranks: number[][];
  /** Tick của trận này mà chặng sau tự bắt đầu; 0 là chưa tới lúc nghỉ. */
  next: number;
}
/** Bốn bản đồ của giải: không trùng nhau, trừ các ô để ngẫu nhiên. */
export const fair = (maps: readonly MapPick[]): boolean => {
  const set = maps.filter((m) => m !== 'any');
  return maps.length === STAGES && new Set(set).size === set.length;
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
  /** Sân chủ phòng chọn cho Tranh hàng; máy chủ bản cũ không gửi. */
  yard?: YardPick;
  map: MapId;
  locked: boolean;
  /** Số giây còn lại trước khi phòng chờ tự đóng. */
  left: number;
  mode: Mode;
  rule: Rule;
  /** Bốn bản đồ chủ phòng chọn cho giải. */
  maps: MapPick[];
  /** Giải đang chạy; null là không phải giải. */
  cup: Cup | null;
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
  rule: Rule;
  pick: MapPick;
  yard?: YardPick;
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
  | (Look & { t: 'hello'; name: string; join?: string; pass?: string; room?: string; map?: MapPick; yard?: YardPick; practice?: boolean; bots?: number; rule?: Rule; maps?: MapPick[]; loads?: boolean })
  /** Vào lại đúng chỗ cũ sau khi rớt mạng, bằng khóa nhận được lúc vào phòng. */
  | { t: 'back'; key: string }
  | { t: 'map'; map: MapPick }
  | { t: 'yard'; yard: YardPick }
  | { t: 'mode'; mode: Mode }
  | { t: 'rule'; rule: Rule }
  | { t: 'maps'; maps: MapPick[] }
  | { t: 'seat'; slot: number }
  | { t: 'bot'; slot: number; on: boolean }
  | { t: 'start' }
  /** Đã dựng xong cảnh của trận thứ n. */
  | { t: 'ready'; n: number }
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
  'item', 'itemAt', 'used', 'usedAt', 'spin', 'safe', 'shield', 'slow', 'bumpAt', 'bump', 'dead', 'ground', 'done', 'slip', 'boosting', 'team', 'cut', 'leap', 'out',
] as const satisfies readonly (keyof Car)[];
const THING_KEYS = ['id', 'kind', 's', 'd', 'v', 'aim', 'born', 'slot', 'team'] as const satisfies readonly (keyof Thing)[];

export interface Packed {
  k: number;
  g: number;
  n: number;
  c: number[][];
  b: number[][];
  q: number[];
  e: number;
  /** Tranh hàng: kiện hàng, từng xe, điểm hai đội, tick kết thúc. */
  h?: { b: number[][]; m: number[][]; s: number[]; o: number } | null;
}
const BOX_KEYS = ['kind', 'state', 'x', 'z', 'by', 'at', 'spot'] as const satisfies readonly (keyof Haul['boxes'][number])[];
const MAN_KEYS = ['rest', 'sent', 'points', 'knocks'] as const satisfies readonly (keyof Haul['men'][number])[];
const round = (v: number): number => Math.round(v * 1000) / 1000;
export const pack = (w: World): Packed => ({
  k: w.tick,
  g: w.go,
  n: w.next,
  c: w.cars.map((c) => CAR_KEYS.map((k) => round(c[k]))),
  b: w.things.map((b) => THING_KEYS.map((k) => round(b[k]))),
  q: w.crates,
  e: w.every,
  h: w.haul && { b: w.haul.boxes.map((b) => BOX_KEYS.map((k) => round(b[k]))), m: w.haul.men.map((m) => MAN_KEYS.map((k) => m[k])), s: w.haul.score, o: w.haul.over },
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
  every: p.e ?? 0,
  haul: p.h ? { boxes: p.h.b.map((v) => read<Haul['boxes'][number]>(BOX_KEYS, v)), men: p.h.m.map((v) => read<Haul['men'][number]>(MAN_KEYS, v)), score: p.h.s, over: p.h.o, hits: [] } : null,
});

/** Điểm theo hạng; trận ít xe thì chỉ dùng các mức đầu. */
export const PLACE_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Điểm từng đội theo thứ hạng của các xe, đội cao điểm đứng trước; bằng điểm thì đội có xe hạng cao nhất thắng (hai đội không thể trùng hạng). */
export function teamScores(ranking: number[], teams: number[]): { team: number; points: number }[] {
  const sum = new Map<number, number>();
  ranking.forEach((slot, r) => sum.set(teams[slot]!, (sum.get(teams[slot]!) ?? 0) + PLACE_POINTS[r]!));
  return [...sum].map(([team, points]) => ({ team, points })).sort((a, b) => b.points - a.points);
}

export interface Standing {
  id: number;
  points: number;
}
/** Bảng điểm của giải. ranks: thứ tự xe từng chặng; who: mỗi xe thuộc về ai (chính nó, hoặc đội). Hòa điểm thì xét số lần nhất, nhì, ba…, rồi tới chặng cuối. */
export function cupTable(ranks: number[][], who: number[]): Standing[] {
  const rows = new Map<number, { id: number; points: number; got: number[] }>();
  for (const o of ranks) {
    o.forEach((car, r) => {
      const id = who[car]!;
      const row = rows.get(id) ?? { id, points: 0, got: PLACE_POINTS.map(() => 0) };
      row.points += PLACE_POINTS[r]!;
      row.got[r]!++;
      rows.set(id, row);
    });
  }
  const last = (id: number): number => ranks.at(-1)!.findIndex((car) => who[car] === id);
  return [...rows.values()]
    .sort((a, b) => b.points - a.points || b.got.map((n, k) => n - a.got[k]!).find((d) => d) || last(a.id) - last(b.id))
    .map(({ id, points }) => ({ id, points }));
}
