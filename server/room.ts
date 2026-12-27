import { think } from '../shared/bot.ts';
import { MAP_IDS, type MapId, type MapPick } from '../shared/maps.ts';
import { DRIVER_IDS, GEAR_IDS, KART_IDS, KIT_IDS, MODES, MOODS, NAME_MAX, pack, PASS_MAX, ROOM_NAME_MAX, teamOf, type ClientMsg, type Look, type Mode, type RoomInfo, type RoomRow, type Seat, type ServerMsg } from '../shared/net.ts';
import { createWorld, retire, settled, step, timeUp, type World } from '../shared/sim.ts';

export interface Player extends Look {
  send(msg: ServerMsg): void;
  name: string;
  slot: number;
  /** Thứ tự xe trong trận đang chạy; -1 là vào muộn, ngồi xem tới trận sau. */
  car: number;
  queue: { q: number; b: number; s: number }[];
  ack: number;
  /** Số tick liên tiếp hàng đợi dài quá mức. */
  fat: number;
  /** Số tick liên tiếp không nhận được phím nào. */
  quiet: number;
  /** Khóa để vào lại đúng chỗ này. */
  readonly key: string;
  /** Lúc rớt mạng; 0 là đang nối. */
  away: number;
  /** Lúc gửi biểu cảm gần nhất. */
  mood: number;
}
/** Biểu cảm cách nhau ít nhất chừng này mili giây. */
const MOOD_MS = 900;
const BOT_NAMES = ['Bống', 'Tí', 'Mít', 'Na', 'Bơ', 'Sóc', 'Cốm', 'Bin'];
/** Mỗi máy một dáng riêng. */
const botLook = (slot: number): Look => ({
  driver: DRIVER_IDS[(slot * 2 + 1) % DRIVER_IDS.length]!,
  kart: KART_IDS[(slot * 2) % KART_IDS.length]!,
  gear: GEAR_IDS[(slot * 3) % GEAR_IDS.length]!,
  kit: KIT_IDS[slot % 3 === 2 ? 1 + (slot % (KIT_IDS.length - 1)) : 0]!,
});
/** Hai tick chờ sẵn trong hàng đợi để mạng rung nhẹ không làm hụt phím. */
const QUEUE_GOAL = 2;
/** Quá nhiều lần sai mật khẩu trong một phút thì phòng tạm không nhận mật khẩu. */
const MAX_WRONG = 15;
/** Im lặng quá một giây thì coi như đã nhả hết phím, để xe không kẹt tay lái khi mạng đứng. */
const QUIET = 60;
/** Tay lái của máy khi lái tạm cho người rớt mạng: vừa đủ để không mất trận, không hơn người thật. */
const STAND_IN = 0.45;

export interface RoomOptions {
  name?: string;
  pass?: string;
  map?: MapPick;
  practice?: boolean;
  bots?: number;
  /** Phòng trống và phòng chờ sống được bao lâu, mili giây. */
  emptyMs: number;
  waitMs: number;
  /** Giữ chỗ cho người rớt mạng bao lâu, khi đang đua và khi ở phòng chờ. Đua một mình thì giữ bằng emptyMs. */
  raceHoldMs: number;
  lobbyHoldMs: number;
}

export class Room {
  mode: Mode = 'solo';
  readonly players: Player[] = [];
  world: World | null = null;
  readonly code: string;
  readonly name: string;
  private readonly opt: RoomOptions;
  private pick: MapPick;
  private map: MapId = 'xuan';
  /** Lúc phòng bắt đầu trống hoặc bắt đầu chờ; 0 là đang đua. */
  private since = performance.now();
  private wrong: number[] = [];
  /** Những chỗ chủ phòng đã đặt máy. */
  private readonly bots = new Set<number>();
  /** Các xe của trận đang chạy, theo thứ tự trong world. */
  private grid: Seat[] = [];
  private race = 0;

  constructor(code: string, opt: RoomOptions) {
    this.code = code;
    this.opt = opt;
    this.name = opt.name || `Phòng ${code}`;
    this.pick = opt.map ?? 'xuan';
    for (let i = 1; i <= Math.min(opt.bots ?? 0, MODES.solo.cars - 1); i++) this.bots.add(i);
  }

  /** Mật khẩu đúng thì trả về null, sai thì trả về lời báo. */
  refuse(pass = ''): string | null {
    if (!this.opt.pass) return null;
    const now = performance.now();
    this.wrong = this.wrong.filter((t) => now - t < 60_000);
    if (this.wrong.length >= MAX_WRONG) return 'Phòng này bị nhập sai mật khẩu quá nhiều, đợi một phút.';
    if (pass === this.opt.pass) return null;
    if (pass) this.wrong.push(now);
    return pass ? 'Sai mật khẩu.' : 'Phòng này có mật khẩu.';
  }

  /** Mili giây còn lại trước khi phòng tự đóng; vô hạn khi đang đua. */
  left(): number {
    if (!this.since) return Infinity;
    return this.since + (this.players.length ? this.opt.waitMs : this.opt.emptyMs) - performance.now();
  }

  /** Dòng trong danh sách phòng; phòng đua một mình thì không hiện. */
  row(): RoomRow | null {
    if (this.opt.practice) return null;
    const racing = !!this.world && !this.over();
    return { code: this.code, name: this.name, locked: !!this.opt.pass, mode: this.mode, pick: this.pick, people: this.players.length, max: MODES[this.mode].cars, racing, left: racing ? 0 : this.seconds() };
  }
  private seconds(): number {
    const v = this.left();
    return Number.isFinite(v) ? Math.max(0, Math.round(v / 1000)) : 0;
  }

  /** Về phòng chờ; đồng hồ 10 phút tính lại từ đây. */
  lobby(): void {
    if (this.world) this.since = performance.now();
    this.world = null;
  }

  get full(): boolean {
    return this.players.length >= MODES[this.mode].cars;
  }

  add(p: Player): void {
    // Người đầu tiên quay lại phòng trống thì tính giờ chờ mới.
    if (!this.players.length) this.since = performance.now();
    this.sit(p, this.free());
    p.car = -1;
    this.players.push(p);
    if (this.opt.practice) this.start();
    else this.tell();
  }

  remove(p: Player): void {
    const i = this.players.indexOf(p);
    if (i < 0) return;
    this.players.splice(i, 1);
    if (this.world && p.car >= 0) {
      // Hết giờ thì hạng đã chốt, rời phòng không làm đổi kết quả nữa.
      if (!timeUp(this.world)) retire(this.world.cars[p.car]!);
      this.grid[p.car]!.kind = 'none';
      this.grid[p.car]!.away = false;
    }
    if (this.players.length) {
      // Người đua đi hết, chỉ còn người xem: về phòng chờ.
      if (!this.racers.length) this.lobby();
      return this.tell();
    }
    this.world = null;
    this.since = performance.now();
  }

  /** Rớt mạng: giữ chỗ, xe vẫn trong trận. */
  drop(p: Player): void {
    if (p.away || !this.players.includes(p)) return;
    p.away = performance.now();
    p.queue = [];
    this.mark(p);
  }

  /** Vào lại chỗ cũ. Kết nối cũ có thể chưa kịp báo đứt nên người còn đang nối cũng được thay. */
  back(key: string, send: Player['send']): Player | null {
    const p = this.players.find((q) => q.key === key);
    if (!p) return null;
    p.send = send;
    p.away = 0;
    p.queue = [];
    p.ack = p.fat = p.quiet = 0;
    this.mark(p);
    return p;
  }
  private mark(p: Player): void {
    if (this.world && p.car >= 0) this.grid[p.car]!.away = p.away > 0;
    this.tell();
  }

  /** Bỏ những người rớt mạng quá hạn. */
  expire(): void {
    const hold = this.opt.practice ? this.opt.emptyMs : this.world ? this.opt.raceHoldMs : this.opt.lobbyHoldMs;
    const now = performance.now();
    for (const p of this.players.filter((q) => q.away && now - q.away > hold)) this.remove(p);
  }

  /** Những người có xe trong trận đang chạy. */
  private get racers(): Player[] {
    return this.players.filter((p) => p.car >= 0);
  }

  /** Không ai đang nối tới. */
  get idle(): boolean {
    return this.players.every((p) => p.away > 0);
  }

  /** Chủ phòng là người vào sớm nhất còn đang nối; người rớt mạng quay lại thì nhận lại quyền. */
  private get host(): Player {
    return this.players.find((p) => !p.away) ?? this.players[0]!;
  }

  handle(p: Player, m: ClientMsg): void {
    const host = this.host === p;
    if (m.t === 'i') {
      if (this.world && p.car >= 0 && p.queue.length < 120) p.queue.push({ q: m.q, b: m.b, s: m.s });
      return;
    }
    if (m.t === 'mood') {
      if (this.at(p) < 0) return;
      const now = performance.now();
      if (now - p.mood < MOOD_MS) return;
      p.mood = now;
      for (const q of this.players) if (!q.away) q.send({ t: 'mood', i: this.at(p), n: m.n });
      return;
    }
    if (m.t === 'start' && host && (!this.world || this.over())) return this.start();
    if (m.t === 'lobby' && host && this.world && this.over()) {
      this.lobby();
      return this.tell();
    }
    if (m.t === 'map' && host && (!this.world || this.over())) {
      this.pick = m.map;
      return this.tell();
    }
    if (this.world) return;
    if (m.t === 'mode' && host && this.players.length <= MODES[m.mode].cars) {
      this.mode = m.mode;
      for (const q of this.players) if (q.slot >= MODES[m.mode].cars) this.sit(q, this.free());
      for (const b of this.bots) if (b >= MODES[m.mode].cars) this.bots.delete(b);
      this.tell();
    } else if (m.t === 'seat' && m.slot < MODES[this.mode].cars && !this.players.some((q) => q.slot === m.slot)) {
      this.sit(p, m.slot);
      this.tell();
    } else if (m.t === 'bot' && host && m.slot < MODES[this.mode].cars && !this.players.some((q) => q.slot === m.slot)) {
      if (m.on) this.bots.add(m.slot);
      else this.bots.delete(m.slot);
      this.tell();
    }
  }

  /** Mọi người chơi đã về đích, hoặc hết giờ chờ. */
  over(): boolean {
    const w = this.world;
    if (!w) return false;
    return settled(w) || this.racers.every((p) => w.cars[p.car]!.done > 0);
  }

  tick(): void {
    const w = this.world;
    // Đua một mình mà rớt mạng thì trận dừng lại đợi.
    if (!w || (this.opt.practice && this.idle)) return;
    // Đua xong mà không ai bấm gì thì cũng là đang chờ.
    if (!this.since && this.over()) this.since = performance.now();
    const racers = this.racers;
    for (const p of racers) {
      const c = w.cars[p.car]!;
      p.fat = p.queue.length > QUEUE_GOAL + 1 ? p.fat + 1 : 0;
      if (p.fat > 45 || p.queue.length > 14) {
        p.queue.shift();
        p.fat = 0;
      }
      const m = p.queue.shift();
      if (m) {
        c.btn = m.b;
        c.steer = m.s;
        p.ack = m.q;
        p.quiet = 0;
      } else if (++p.quiet > QUIET) c.btn = c.steer = 0;
    }
    const lead = Math.max(...racers.map((p) => w.cars[p.car]!.prog));
    w.cars.forEach((c, i) => {
      const s = this.grid[i]!;
      if (s.kind === 'bot') think(w, i, 0.1 + ((i * 3) % 8) / 10, c.prog > lead + 25);
      else if (s.away) think(w, i, STAND_IN);
    });
    step(w);
    if (w.tick % 2) return;
    const packed = pack(w);
    for (const p of this.players) if (!p.away) p.send({ t: 'w', a: p.ack, w: packed });
  }

  private start(): void {
    this.race++;
    this.grid = this.seats().filter((s) => s.kind !== 'none');
    const others = MAP_IDS.filter((m) => m !== this.map || this.race === 1);
    this.map = this.pick === 'any' ? others[Math.floor(Math.random() * others.length)]! : this.pick;
    this.world = createWorld(this.grid.map((s) => s.team), this.map);
    this.since = 0;
    for (const p of this.players) {
      p.car = this.grid.findIndex((s) => s.slot === p.slot);
      p.queue = [];
      p.fat = p.quiet = 0;
    }
    this.tell();
  }

  /** Chỗ trống đầu tiên; hết chỗ trống thì lấy chỗ của máy. */
  private free(): number {
    const open = Array.from({ length: MODES[this.mode].cars }, (_, i) => i).filter((i) => !this.players.some((q) => q.slot === i));
    return open.find((i) => !this.bots.has(i)) ?? open[0]!;
  }

  private sit(p: Player, slot: number): void {
    p.slot = slot;
    this.bots.delete(slot);
  }

  private seats(): Seat[] {
    return Array.from({ length: MODES[this.mode].cars }, (_, slot): Seat => {
      const p = this.players.find((q) => q.slot === slot);
      const at = { team: teamOf(this.mode, slot), slot };
      if (p) return { name: p.name, driver: p.driver, kart: p.kart, gear: p.gear, kit: p.kit, kind: 'man', away: p.away > 0, ...at };
      return { name: BOT_NAMES[slot]!, ...botLook(slot), kind: this.bots.has(slot) ? 'bot' : 'none', ...at };
    });
  }

  private at(p: Player): number {
    return this.world ? p.car : p.slot;
  }

  private tell(): void {
    const seats = this.world ? this.grid : this.seats();
    const { host } = this;
    const watch = this.world ? this.players.filter((p) => p.car < 0 && !p.away).map((p) => p.name) : [];
    for (const p of this.players) {
      if (p.away) continue;
      const room: RoomInfo = { code: this.opt.practice ? '' : this.code, name: this.name, pick: this.pick, map: this.map, locked: !!this.opt.pass, left: this.seconds(), mode: this.mode, seats, you: this.at(p), host: host !== p && this.at(host) < 0 ? -2 : this.at(host), watch, racing: !!this.world, race: this.race };
      p.send({ t: 'room', room });
    }
  }
}

/** Kiểm tin từ mạng; sai kiểu thì bỏ. */
export function parse(raw: string): ClientMsg | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\p{C}]/gu, '').trim().slice(0, max) : '');
  const place = (v: unknown): v is MapPick => v === 'any' || MAP_IDS.includes(v as MapId);
  const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  switch (m.t) {
    case 'hello': {
      if (typeof m.name !== 'string' || !DRIVER_IDS.includes(m.driver as never)) return null;
      const one = <T>(all: readonly T[], v: unknown): T => (all.includes(v as T) ? (v as T) : all[0]!);
      const join = text(m.join, 4).toUpperCase();
      const pass = text(m.pass, PASS_MAX);
      const room = text(m.room, ROOM_NAME_MAX);
      return {
        t: 'hello',
        name: text(m.name, NAME_MAX) || 'Tay đua',
        driver: one(DRIVER_IDS, m.driver),
        kart: one(KART_IDS, m.kart),
        gear: one(GEAR_IDS, m.gear),
        kit: one(KIT_IDS, m.kit),
        practice: m.practice === true,
        bots: int(m.bots, 7) ? m.bots : 0,
        ...(join && { join }),
        ...(pass && { pass }),
        ...(room && { room }),
        ...(place(m.map) && { map: m.map }),
      };
    }
    case 'back':
      return { t: 'back', key: text(m.key, 40) };
    case 'mode':
      return typeof m.mode === 'string' && Object.hasOwn(MODES, m.mode) ? { t: 'mode', mode: m.mode as Mode } : null;
    case 'map':
      return place(m.map) ? { t: 'map', map: m.map } : null;
    case 'seat':
      return int(m.slot, 7) ? { t: 'seat', slot: m.slot } : null;
    case 'bot':
      return int(m.slot, 7) && typeof m.on === 'boolean' ? { t: 'bot', slot: m.slot, on: m.on } : null;
    case 'i':
      return int(m.q, 1e9) && int(m.b, 63) && typeof m.s === 'number' && Math.abs(m.s) <= 1 ? { t: 'i', q: m.q, b: m.b, s: m.s } : null;
    case 'mood':
      return int(m.n, MOODS.length - 1) ? { t: 'mood', n: m.n } : null;
    case 'ping':
      return typeof m.c === 'number' ? { t: 'ping', c: m.c } : null;
    case 'start':
    case 'lobby':
    case 'leave':
      return { t: m.t };
    default:
      return null;
  }
}
