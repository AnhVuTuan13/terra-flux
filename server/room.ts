import { think } from '../shared/bot.ts';
import { DRIVER_IDS, MODES, pack, teamOf, type ClientMsg, type DriverId, type Mode, type RoomInfo, type Seat, type ServerMsg } from '../shared/net.ts';
import { createWorld, retire, step, type World } from '../shared/sim.ts';

export interface Player {
  send(msg: ServerMsg): void;
  name: string;
  driver: DriverId;
  slot: number;
  /** Thứ tự xe trong trận đang chạy. */
  car: number;
  queue: { q: number; b: number; s: number }[];
  ack: number;
  /** Số tick liên tiếp hàng đợi dài quá mức. */
  fat: number;
}
const BOT_NAMES = ['Bống', 'Tí', 'Mít', 'Na', 'Bơ', 'Sóc', 'Cốm', 'Bin'];
/** Hai tick chờ sẵn trong hàng đợi để mạng rung nhẹ không làm hụt phím. */
const QUEUE_GOAL = 2;
/** Người cuối còn chừng này thời gian sau khi người đầu tiên về đích. */
const GRACE = 40 * 60;

export class Room {
  mode: Mode = 'solo';
  readonly players: Player[] = [];
  world: World | null = null;
  readonly code: string;
  private readonly practice: boolean;
  /** Những chỗ chủ phòng đã đặt máy. */
  private readonly bots = new Set<number>();
  /** Các xe của trận đang chạy, theo thứ tự trong world. */
  private grid: Seat[] = [];
  private race = 0;

  constructor(code: string, practice: boolean, bots = 0) {
    this.code = code;
    this.practice = practice;
    for (let i = 1; i <= Math.min(bots, MODES.solo.cars - 1); i++) this.bots.add(i);
  }

  get full(): boolean {
    return this.players.length >= MODES[this.mode].cars;
  }

  add(p: Player): void {
    this.sit(p, this.free());
    this.players.push(p);
    if (this.practice) this.start();
    else this.tell();
  }

  remove(p: Player): void {
    const i = this.players.indexOf(p);
    if (i < 0) return;
    this.players.splice(i, 1);
    if (this.world) {
      retire(this.world.cars[p.car]!);
      this.grid[p.car]!.kind = 'none';
    }
    if (this.players.length) this.tell();
  }

  handle(p: Player, m: ClientMsg): void {
    const host = this.players[0] === p;
    if (m.t === 'i') {
      if (this.world && p.queue.length < 120) p.queue.push({ q: m.q, b: m.b, s: m.s });
      return;
    }
    if (m.t === 'start' && host && (!this.world || this.over())) return this.start();
    if (m.t === 'lobby' && host && this.world && this.over()) {
      this.world = null;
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
    const first = Math.min(...w.cars.map((c) => c.done || Infinity));
    return this.players.every((p) => w.cars[p.car]!.done > 0) || w.tick > first + GRACE;
  }

  tick(): void {
    const w = this.world;
    if (!w) return;
    for (const p of this.players) {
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
      }
    }
    const lead = Math.max(...this.players.map((p) => w.cars[p.car]!.prog));
    w.cars.forEach((c, i) => {
      if (this.grid[i]!.kind === 'bot') think(w, i, 0.1 + ((i * 3) % 8) / 10, c.prog > lead + 25);
    });
    step(w);
    if (w.tick % 2) return;
    const packed = pack(w);
    for (const p of this.players) p.send({ t: 'w', a: p.ack, w: packed });
  }

  private start(): void {
    this.race++;
    this.grid = this.seats().filter((s) => s.kind !== 'none');
    this.world = createWorld(this.grid.map((s) => s.team));
    for (const p of this.players) {
      p.car = this.grid.findIndex((s) => s.slot === p.slot);
      p.queue = [];
      p.fat = 0;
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
      if (p) return { name: p.name, driver: p.driver, kind: 'man', ...at };
      return { name: BOT_NAMES[slot]!, driver: DRIVER_IDS[slot % 4]!, kind: this.bots.has(slot) ? 'bot' : 'none', ...at };
    });
  }

  private tell(): void {
    const seats = this.world ? this.grid : this.seats();
    const at = (p: Player): number => (this.world ? p.car : p.slot);
    for (const p of this.players) {
      const room: RoomInfo = { code: this.practice ? '' : this.code, mode: this.mode, seats, you: at(p), host: at(this.players[0]!), racing: !!this.world, race: this.race };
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
  const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  switch (m.t) {
    case 'hello': {
      if (typeof m.name !== 'string' || !DRIVER_IDS.includes(m.driver as DriverId)) return null;
      const name = m.name.replace(/[\p{C}]/gu, '').trim().slice(0, 14) || 'Tay đua';
      const join = typeof m.join === 'string' ? m.join.trim().toUpperCase().slice(0, 4) : undefined;
      return { t: 'hello', name, driver: m.driver as DriverId, practice: m.practice === true, bots: int(m.bots, 7) ? m.bots : 0, ...(join && { join }) };
    }
    case 'mode':
      return typeof m.mode === 'string' && Object.hasOwn(MODES, m.mode) ? { t: 'mode', mode: m.mode as Mode } : null;
    case 'seat':
      return int(m.slot, 7) ? { t: 'seat', slot: m.slot } : null;
    case 'bot':
      return int(m.slot, 7) && typeof m.on === 'boolean' ? { t: 'bot', slot: m.slot, on: m.on } : null;
    case 'i':
      return int(m.q, 1e9) && int(m.b, 63) && typeof m.s === 'number' && Math.abs(m.s) <= 1 ? { t: 'i', q: m.q, b: m.b, s: m.s } : null;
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
