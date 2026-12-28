import { think } from '../shared/bot.ts';
import { isYard, MAP_IDS, YARD_IDS, type MapId, type MapPick, type RaceMap, type YardPick } from '../shared/maps.ts';
import { carsOf, DRIVER_IDS, fair, fitMode, GEAR_IDS, KART_IDS, KIT_IDS, MODES, MOODS, NAME_MAX, pack, PASS_MAX, ROOM_NAME_MAX, RULES, STAGES, teamOf, type ClientMsg, type Cup, type Look, type Mode, type RoomInfo, type RoomRow, type Rule, type Seat, type ServerMsg } from '../shared/net.ts';
import { createWorld, CULL, cull, order, retire, retired, settleCargo, settled, step, timeUp, type World } from '../shared/sim.ts';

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
  /** Trang này báo được khi dựng cảnh xong; bản cũ thì không, nên không đợi. */
  loads?: boolean;
  /** Đã dựng xong cảnh của trận thứ mấy. */
  ready?: number;
}
/** Đợi mọi người dựng cảnh xong rồi mới đếm giờ, lâu nhất chừng này tick. */
const LOAD = 15 * 60;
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
/** Giải đấu: nghỉ giữa hai chặng, tính bằng tick. */
const REST = 20 * 60;

export interface RoomOptions {
  name?: string;
  pass?: string;
  map?: MapPick;
  yard?: YardPick;
  practice?: boolean;
  bots?: number;
  rule?: Rule;
  maps?: MapPick[];
  /** Phòng trống và phòng chờ sống được bao lâu, mili giây. */
  emptyMs: number;
  waitMs: number;
  /** Giữ chỗ cho người rớt mạng bao lâu, khi đang đua và khi ở phòng chờ. Đua một mình thì giữ bằng emptyMs. */
  raceHoldMs: number;
  lobbyHoldMs: number;
}

export class Room {
  mode: Mode = 'solo';
  private rule: Rule;
  private maps: MapPick[];
  private cup: Cup | null = null;
  readonly players: Player[] = [];
  world: World | null = null;
  readonly code: string;
  readonly name: string;
  private readonly opt: RoomOptions;
  private pick: MapPick;
  private yard: YardPick;
  private map: MapId = 'xuan';
  /** Lúc phòng bắt đầu trống hoặc bắt đầu chờ; 0 là đang đua. */
  private since = performance.now();
  private wrong: number[] = [];
  /** Những chỗ chủ phòng đã đặt máy. */
  private readonly bots = new Set<number>();
  /** Các xe của trận đang chạy, theo thứ tự trong world. */
  private grid: Seat[] = [];
  private race = 0;
  /** Số tick đã đợi mọi người dựng cảnh. */
  private held = 0;

  constructor(code: string, opt: RoomOptions) {
    this.code = code;
    this.opt = opt;
    this.name = opt.name || `Phòng ${code}`;
    this.pick = opt.map ?? 'xuan';
    this.yard = opt.yard ?? 'san';
    this.rule = opt.rule ?? 'race';
    this.mode = fitMode(this.rule, this.mode, 1);
    this.maps = opt.maps ?? Array.from({ length: STAGES }, () => 'any' as const);
    // Đua một mình thì vào trận luôn, nên chế độ nào cần đối thủ thì có sẵn ít nhất một máy.
    const bots = Math.max(opt.bots ?? 0, opt.practice ? RULES[this.rule].teams - 1 : 0);
    for (let i = 1; i <= Math.min(bots, this.cars - 1) && this.rule !== 'cargo'; i++) this.bots.add(i);
  }

  /** Số chỗ của phòng. */
  private get cars(): number {
    return carsOf(this.rule, this.mode);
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
    const racing = !!this.world && !this.finished();
    return { code: this.code, name: this.name, locked: !!this.opt.pass, mode: this.mode, rule: this.rule, pick: this.pick, yard: this.yard, people: this.players.length, max: this.cars, racing, left: racing ? 0 : this.seconds() };
  }
  private seconds(): number {
    const v = this.left();
    return Number.isFinite(v) ? Math.max(0, Math.round(v / 1000)) : 0;
  }

  /** Về phòng chờ; đồng hồ 10 phút tính lại từ đây. */
  lobby(): void {
    if (this.world) this.since = performance.now();
    this.world = null;
    this.cup = null;
  }

  get full(): boolean {
    return this.players.length >= this.cars;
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
      const seat = this.grid[p.car]!;
      const c = this.world.cars[p.car]!;
      seat.away = false;
      if (this.cup || (this.world.haul && !this.world.haul.over)) {
        // Giải đấu và Tranh hàng: máy lái thay tới hết để đội không thiếu xe, điểm giữ nguyên.
        seat.kind = 'bot';
        seat.name += ' (máy)';
      } else {
        // Hết giờ thì hạng đã chốt, rời phòng không làm đổi kết quả nữa; đã bị loại thì giữ hạng lúc bị loại.
        if (!timeUp(this.world) && !retired(c)) retire(c, this.world.every && !c.done ? this.world.tick : 0);
        seat.kind = 'none';
      }
    }
    if (this.players.length) {
      // Người đua đi hết, chỉ còn người xem: về phòng chờ.
      if (!this.racers.length) this.lobby();
      return this.tell();
    }
    this.world = null;
    this.cup = null;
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
    if (m.t === 'ready') {
      p.ready = m.n;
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
    if (m.t === 'map' && host && (!this.world || this.finished())) {
      this.pick = m.map;
      return this.tell();
    }
    if (m.t === 'yard' && host && (!this.world || this.finished())) {
      this.yard = m.yard;
      return this.tell();
    }
    if (this.world) return;
    if (m.t === 'rule' && host) {
      this.rule = m.rule;
      this.shape(fitMode(m.rule, this.mode, this.players.length));
    } else if (m.t === 'maps' && host) {
      this.maps = m.maps;
      this.tell();
    } else if (m.t === 'mode' && host && fitMode(this.rule, m.mode, this.players.length) === m.mode && this.players.length <= carsOf(this.rule, m.mode)) {
      this.shape(m.mode);
    } else if (m.t === 'seat' && m.slot < this.cars && !this.players.some((q) => q.slot === m.slot)) {
      this.sit(p, m.slot);
      this.tell();
    } else if (m.t === 'bot' && host && m.slot < this.cars && !this.players.some((q) => q.slot === m.slot)) {
      if (m.on) this.bots.add(m.slot);
      else this.bots.delete(m.slot);
      this.tell();
    }
  }

  /** Đổi kiểu đội; ai ngồi ngoài số chỗ mới thì dời vào. */
  private shape(mode: Mode): void {
    this.mode = mode;
    for (const b of this.bots) if (b >= this.cars) this.bots.delete(b);
    for (const q of this.players) if (q.slot >= this.cars) this.sit(q, this.free());
    this.tell();
  }

  /** Mọi người chơi đã về đích hoặc bị loại, hoặc hết giờ chờ. */
  over(): boolean {
    const w = this.world;
    if (!w) return false;
    return settled(w) || this.racers.every((p) => w.cars[p.car]!.done > 0 || retired(w.cars[p.car]!));
  }
  /** Đang trong giải và còn chặng sau. */
  private get more(): boolean {
    return !!this.cup && this.cup.stage < STAGES - 1;
  }
  /** Trận đã xong và không còn chặng nào nối tiếp. */
  finished(): boolean {
    return this.over() && !this.more;
  }

  tick(): void {
    const w = this.world;
    // Đua một mình mà rớt mạng thì trận dừng lại đợi.
    if (!w || (this.opt.practice && this.idle)) return;
    // Đua xong mà không ai bấm gì thì cũng là đang chờ.
    if (!this.since && this.finished()) this.since = performance.now();
    const racers = this.racers;
    if (!w.tick && this.held < LOAD && racers.some((p) => p.loads && !p.away && p.ready !== this.race)) {
      // Vẫn gửi trạng thái để máy người chơi biết trận nào mà dựng cảnh, và biết mạng còn sống.
      if (this.held++ % 15 === 0) this.send(w);
      return;
    }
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
    // Máy bỏ xa người chơi thì thả ga; người chơi bị loại hết rồi thì máy cứ đua hết sức.
    const run = racers.map((p) => w.cars[p.car]!).filter((c) => !retired(c));
    const lead = run.length ? Math.max(...run.map((c) => c.prog)) : Infinity;
    w.cars.forEach((c, i) => {
      const s = this.grid[i]!;
      if (s.kind === 'bot') think(w, i, 0.1 + ((i * 3) % 8) / 10, c.prog > lead + 25);
      else if (s.away) think(w, i, STAND_IN);
    });
    step(w);
    cull(w);
    settleCargo(w);
    if (this.cup && this.more && this.over()) {
      if (!this.cup.next) {
        this.cup.next = w.tick + REST;
        this.tell();
      } else if (w.tick >= this.cup.next) return this.start();
    }
    if (w.tick % 2 === 0) this.send(w);
  }

  private send(w: World): void {
    const packed = pack(w);
    for (const p of this.players) if (!p.away) p.send({ t: 'w', a: p.ack, w: packed });
  }

  private start(): void {
    // Chặng sau của giải giữ nguyên đội hình; người vào giữa giải vẫn ngồi xem.
    const next = this.world && this.more ? this.cup : null;
    if (next) {
      next.ranks.push(order(this.world!));
      next.stage++;
      next.next = 0;
    } else {
      // Tranh hàng thì máy ngồi vào mọi chỗ trống, hai đội luôn đủ xe.
      const grid = this.seats().flatMap((s): Seat[] => (s.kind !== 'none' ? [s] : this.rule === 'cargo' ? [{ ...s, kind: 'bot' }] : []));
      if (new Set(grid.map((s) => s.team)).size < RULES[this.rule].teams) return;
      this.grid = grid;
      this.cup = this.rule === 'cup' ? { maps: this.draw(), stage: 0, ranks: [], next: 0 } : null;
    }
    this.race++;
    // Ngẫu nhiên thì không ra lại bản đồ vừa chơi.
    const any = <T extends MapId>(all: readonly T[]): T => {
      const others = all.filter((m) => m !== this.map || this.race === 1);
      return others[Math.floor(Math.random() * others.length)]!;
    };
    this.held = 0;
    this.map = this.rule === 'cargo' ? (this.yard === 'any' ? any(YARD_IDS) : this.yard) : this.cup ? this.cup.maps[this.cup.stage]! : this.pick === 'any' ? any(MAP_IDS) : this.pick;
    this.world = createWorld(this.grid.map((s) => s.team), this.map, this.rule === 'out' ? CULL : 0);
    this.since = 0;
    for (const p of this.players) {
      if (!next) p.car = this.grid.findIndex((s) => s.slot === p.slot);
      p.queue = [];
      p.fat = p.quiet = 0;
    }
    this.tell();
  }

  /** Bốc bản đồ cho các ô để ngẫu nhiên, không trùng ô nào. */
  private draw(): RaceMap[] {
    const left = MAP_IDS.filter((m) => !this.maps.includes(m));
    return this.maps.map((m) => (m === 'any' ? left.splice(Math.floor(Math.random() * left.length), 1)[0]! : m));
  }

  /** Chỗ trống đầu tiên; hết chỗ trống thì lấy chỗ của máy. Tranh hàng thì vào đội đang ít người hơn. */
  private free(): number {
    const open = Array.from({ length: this.cars }, (_, i) => i).filter((i) => !this.players.some((q) => q.slot === i));
    const crowd = (i: number): number => this.players.filter((q) => q.slot >= 0 && q.slot < this.cars && teamOf(this.mode, q.slot) === teamOf(this.mode, i)).length;
    if (this.rule === 'cargo') open.sort((a, b) => crowd(a) - crowd(b) || a - b);
    return open.find((i) => !this.bots.has(i)) ?? open[0]!;
  }

  private sit(p: Player, slot: number): void {
    p.slot = slot;
    this.bots.delete(slot);
  }

  private seats(): Seat[] {
    return Array.from({ length: this.cars }, (_, slot): Seat => {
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
      const room: RoomInfo = { code: this.opt.practice ? '' : this.code, name: this.name, pick: this.pick, yard: this.yard, map: this.map, locked: !!this.opt.pass, left: this.seconds(), mode: this.mode, rule: this.rule, maps: this.maps, cup: this.cup, seats, you: this.at(p), host: host !== p && this.at(host) < 0 ? -2 : this.at(host), watch, racing: !!this.world, race: this.race };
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
  const place = (v: unknown): v is MapPick => v === 'any' || MAP_IDS.includes(v as RaceMap);
  const yard = (v: unknown): v is YardPick => v === 'any' || isYard(v);
  const rule = (v: unknown): v is Rule => typeof v === 'string' && Object.hasOwn(RULES, v);
  const four = (v: unknown): v is MapPick[] => Array.isArray(v) && v.every(place) && fair(v);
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
        ...(yard(m.yard) && { yard: m.yard }),
        ...(rule(m.rule) && { rule: m.rule }),
        ...(four(m.maps) && { maps: m.maps }),
        ...(m.loads === true && { loads: true }),
      };
    }
    case 'back':
      return { t: 'back', key: text(m.key, 40) };
    case 'mode':
      return typeof m.mode === 'string' && Object.hasOwn(MODES, m.mode) ? { t: 'mode', mode: m.mode as Mode } : null;
    case 'map':
      return place(m.map) ? { t: 'map', map: m.map } : null;
    case 'yard':
      return yard(m.yard) ? { t: 'yard', yard: m.yard } : null;
    case 'rule':
      return rule(m.rule) ? { t: 'rule', rule: m.rule } : null;
    case 'maps':
      return four(m.maps) ? { t: 'maps', maps: m.maps } : null;
    case 'seat':
      return int(m.slot, 7) ? { t: 'seat', slot: m.slot } : null;
    case 'bot':
      return int(m.slot, 7) && typeof m.on === 'boolean' ? { t: 'bot', slot: m.slot, on: m.on } : null;
    case 'i':
      return int(m.q, 1e9) && int(m.b, 63) && typeof m.s === 'number' && Math.abs(m.s) <= 1 ? { t: 'i', q: m.q, b: m.b, s: m.s } : null;
    case 'mood':
      return int(m.n, MOODS.length - 1) ? { t: 'mood', n: m.n } : null;
    case 'ready':
      return int(m.n, 1e9) ? { t: 'ready', n: m.n } : null;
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
