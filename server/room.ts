import { think } from '../shared/bot.ts';
import { DRIVER_IDS, MODES, pack, teamOf, type ClientMsg, type DriverId, type Mode, type RoomInfo, type ServerMsg } from '../shared/net.ts';
import { createWorld, step, type World } from '../shared/sim.ts';

export interface Player {
  send(msg: ServerMsg): void;
  name: string;
  driver: DriverId;
  slot: number;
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
  private race = 0;

  constructor(code: string, practice: boolean) {
    this.code = code;
    this.practice = practice;
  }

  get full(): boolean {
    return this.players.length >= MODES[this.mode].cars;
  }

  add(p: Player): void {
    p.slot = this.free();
    this.players.push(p);
    if (this.practice) this.start();
    else this.tell();
  }

  remove(p: Player): void {
    const i = this.players.indexOf(p);
    if (i < 0) return;
    this.players.splice(i, 1);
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
      for (const q of this.players) if (q.slot >= MODES[m.mode].cars) q.slot = this.free();
      this.tell();
    } else if (m.t === 'seat' && m.slot < MODES[this.mode].cars && !this.players.some((q) => q.slot === m.slot)) {
      p.slot = m.slot;
      this.tell();
    }
  }

  /** Mọi người chơi đã về đích, hoặc hết giờ chờ. */
  over(): boolean {
    const w = this.world;
    if (!w) return false;
    const first = Math.min(...w.cars.map((c) => c.done || Infinity));
    return this.players.every((p) => w.cars[p.slot]!.done > 0) || w.tick > first + GRACE;
  }

  tick(): void {
    const w = this.world;
    if (!w) return;
    const human = new Set<number>();
    for (const p of this.players) {
      human.add(p.slot);
      const c = w.cars[p.slot]!;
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
    const lead = Math.max(...[...human].map((i) => w.cars[i]!.prog));
    w.cars.forEach((c, i) => {
      if (!human.has(i)) think(w, i, 0.1 + ((i * 3) % 8) / 10, c.prog > lead + 25);
    });
    step(w);
    if (w.tick % 2) return;
    const packed = pack(w);
    for (const p of this.players) p.send({ t: 'w', a: p.ack, w: packed });
  }

  private start(): void {
    const n = MODES[this.mode].cars;
    this.race++;
    this.world = createWorld(Array.from({ length: n }, (_, i) => teamOf(this.mode, i)));
    for (const p of this.players) {
      p.queue = [];
      p.fat = 0;
    }
    this.tell();
  }

  private free(): number {
    let i = 0;
    while (this.players.some((q) => q.slot === i)) i++;
    return i;
  }

  private tell(): void {
    const seats = Array.from({ length: MODES[this.mode].cars }, (_, i) => {
      const p = this.players.find((q) => q.slot === i);
      return p ? { name: p.name, driver: p.driver, bot: false } : { name: BOT_NAMES[i]!, driver: DRIVER_IDS[i % 4]!, bot: true };
    });
    for (const p of this.players) {
      const room: RoomInfo = { code: this.practice ? '' : this.code, mode: this.mode, seats, you: p.slot, host: this.players[0]!.slot, racing: !!this.world, race: this.race };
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
      return { t: 'hello', name, driver: m.driver as DriverId, practice: m.practice === true, ...(join && { join }) };
    }
    case 'mode':
      return typeof m.mode === 'string' && Object.hasOwn(MODES, m.mode) ? { t: 'mode', mode: m.mode as Mode } : null;
    case 'seat':
      return int(m.slot, 7) ? { t: 'seat', slot: m.slot } : null;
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
