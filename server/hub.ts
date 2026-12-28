import type { RoomRow, ServerMsg } from '../shared/net.ts';
import { parse, Room, type Player } from './room.ts';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const TICK_MS = 1000 / 60;
const MAX_ROOMS = 200;
/** Phòng không còn ai sống 3 phút, phòng chờ không đua sống 10 phút. */
const EMPTY_MS = 3 * 60_000;
const WAIT_MS = 10 * 60_000;
/** Giữ chỗ cho người rớt mạng: 60 giây khi đang đua, 20 giây ở phòng chờ. */
const RACE_HOLD_MS = 60_000;
const LOBBY_HOLD_MS = 20_000;

/** Tin dài hơn chừng này byte thì không phải của game. */
export const MAX_MSG = 1024;

export interface HubOptions {
  emptyMs?: number;
  waitMs?: number;
  raceHoldMs?: number;
  lobbyHoldMs?: number;
}
/** Một người đang nối: vỏ máy chủ đưa tin tới vào đây và báo khi đứt. */
export interface Peer {
  take(raw: string): void;
  gone(): void;
}

const random = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
const hex = (n: number): string => Array.from(random(n), (v) => v.toString(16).padStart(2, '0')).join('');
const letter = (): string => LETTERS[crypto.getRandomValues(new Uint32Array(1))[0]! % LETTERS.length]!;

/** Mọi phòng và người chơi, không dính tới Node hay Cloudflare. Vỏ máy chủ lo kết nối và gọi run, sweep đều đặn. */
export class Hub {
  private readonly rooms = new Map<string, Room>();
  private readonly life;
  private next = performance.now();
  /** Nên gọi sweep mỗi chừng này mili giây. */
  readonly sweepMs: number;

  constructor(opt: HubOptions = {}) {
    this.life = { emptyMs: opt.emptyMs ?? EMPTY_MS, waitMs: opt.waitMs ?? WAIT_MS, raceHoldMs: opt.raceHoldMs ?? RACE_HOLD_MS, lobbyHoldMs: opt.lobbyHoldMs ?? LOBBY_HOLD_MS };
    this.sweepMs = Math.min(1000, ...Object.values(this.life).map((v) => v / 4));
  }

  get empty(): boolean {
    return !this.rooms.size;
  }

  /** Phòng vào đua được đứng trước, rồi tới phòng xem được, rồi phòng đầy. */
  list(): RoomRow[] {
    const rank = (r: RoomRow): number => (r.people >= r.max ? 2 : Number(r.racing));
    return [...this.rooms.values()]
      .flatMap((r) => r.row() ?? [])
      .sort((a, b) => rank(a) - rank(b) || b.people - a.people || b.left - a.left)
      .slice(0, 60);
  }

  /** Chạy bù cho đủ 60 tick mỗi giây. */
  run(): void {
    const now = performance.now();
    if (now - this.next > 250) this.next = now - TICK_MS;
    for (; this.next <= now; this.next += TICK_MS) for (const r of this.rooms.values()) r.tick();
  }

  /** Dọn chỗ và phòng quá hạn. */
  sweep(): void {
    for (const r of this.rooms.values()) {
      r.expire();
      this.tidy(r);
      if (r.left() > 0) continue;
      this.rooms.delete(r.code);
      // Máy người chơi nhận tin này thì tự ngắt.
      for (const p of r.players) p.send({ t: 'err', m: 'Phòng chờ quá 10 phút nên đã tự đóng.' });
    }
  }

  /** Phòng đua một mình không còn ai thì bỏ luôn. */
  private tidy(r: Room): void {
    if (!r.players.length && !r.row()) this.rooms.delete(r.code);
  }

  join(send: (m: ServerMsg) => void): Peer {
    const { rooms, life } = this;
    let room: Room | null = null;
    let me: Player | null = null;
    /** Rời hẳn (gone) hoặc chỉ rớt mạng. Chỗ đã được một kết nối mới nhận lại thì kết nối này không đụng tới nữa. */
    const leave = (gone: boolean): void => {
      if (room && me?.send === send) {
        if (gone) room.remove(me);
        else room.drop(me);
        this.tidy(room);
      }
      room = me = null;
    };
    const take = (raw: string): void => {
      const m = parse(raw);
      if (!m) return;
      if (m.t === 'ping') return send({ t: 'pong', c: m.c });
      if (m.t === 'leave') return leave(true);
      if (m.t === 'back') {
        const to = rooms.get(m.key.slice(0, 4));
        const old = to?.players.find((p) => p.key === m.key);
        if (old?.send === send) return;
        leave(true);
        if (!to || !old) return send({ t: 'err', m: 'Đã quá thời gian giữ chỗ hoặc phòng đã đóng.' });
        if (!old.away) old.send({ t: 'err', m: 'Bạn đã vào lại phòng này ở cửa sổ khác.' });
        room = to;
        me = to.back(m.key, send);
        return;
      }
      if (m.t !== 'hello') {
        if (room && me?.send === send) room.handle(me, m);
        return;
      }
      leave(true);
      let to: Room | undefined;
      if (m.join) {
        to = rooms.get(m.join);
        // Phòng đua một mình không cho ai vào, kể cả khi đoán trúng mã.
        if (!to?.row()) return send({ t: 'err', m: `Không có phòng ${m.join}.` });
        if (to.full) return send({ t: 'err', m: 'Phòng đã đủ người.' });
        const no = to.refuse(m.pass);
        if (no) return send({ t: 'err', m: no, ask: to.code });
      } else {
        // Hết chỗ thì nhường chỗ của một phòng không còn ai.
        if (rooms.size >= MAX_ROOMS) for (const r of rooms.values()) if ((!r.players.length || (r.idle && !r.row())) && rooms.delete(r.code)) break;
        if (rooms.size >= MAX_ROOMS) return send({ t: 'err', m: 'Máy chủ đang đầy, thử lại sau.' });
        let code: string;
        do code = Array.from({ length: 4 }, letter).join('');
        while (rooms.has(code));
        to = new Room(code, { ...life, practice: m.practice, bots: m.practice ? m.bots : 0, name: m.room, pass: m.pass, map: m.map, yard: m.yard, rule: m.rule, maps: m.maps });
        rooms.set(code, to);
      }
      room = to;
      me = { send, name: m.name, driver: m.driver, kart: m.kart, gear: m.gear, kit: m.kit, slot: 0, car: 0, queue: [], ack: 0, fat: 0, quiet: 0, key: to.code + hex(12), away: 0, mood: -Infinity, loads: m.loads };
      send({ t: 'key', key: me.key });
      // Đang đua thì ngồi xem; trận trước đã xong thì đưa cả phòng về sảnh.
      if (to.finished()) to.lobby();
      to.add(me);
    };
    return { take, gone: () => leave(false) };
  }
}
