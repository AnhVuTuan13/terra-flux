import { STAGES, unpack, type ClientMsg, type Packed, type RoomInfo, type ServerMsg } from '../../shared/net.ts';
import { angle, retired, step, type World } from '../../shared/sim.ts';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** Đang đua mà chừng này mili giây không có tin nào thì coi như đứt; ở phòng chờ ít tin hơn nên đợi lâu hơn. */
const DEAF_RACE = 3000;
const DEAF_LOBBY = 12_000;
/** Mỗi lần thử nối được đợi chừng này; thử mãi không được thì thôi. */
const TRY_MS = 5000;
const GIVE_UP = 180_000;

const poses = (w: World): Pose[] => w.cars.map(({ x, y, z, yaw }) => ({ x, y, z, yaw }));

/**
 * Nối với máy chủ và tự tính trước: mỗi tick máy mình chạy luôn luật đua với phím vừa bấm;
 * khi có trạng thái thật thì lùi về đó, chạy lại các phím chưa được xác nhận, phần lệch tan dần vào hình.
 * Đứt kết nối khi đã có chỗ thì tự nối lại bằng khóa giữ chỗ; trong lúc đó hình đứng yên.
 */
export class Link {
  room: RoomInfo | null = null;
  world: World | null = null;
  ping = 0;
  onRoom: () => void = () => {};
  onError: (m: string, ask?: string) => void = () => {};
  onClose: () => void = () => {};
  onMood: (i: number, n: number) => void = () => {};
  /** true: vừa đứt và đang nối lại; false: đã vào lại. */
  onLost: (lost: boolean) => void = () => {};
  /** Khóa giữ chỗ; rỗng là chưa có chỗ. */
  key = '';
  private lostAt = 0;
  private tries = 0;
  private timer = 0;
  private heard = 0;
  private looked = 0;
  private ws: WebSocket | null = null;
  private seq = 0;
  private pending: { q: number; b: number; s: number }[] = [];
  private from: Pose[] = [];
  private slack: Pose[] = [];

  constructor() {
    setInterval(() => this.watch(), 1000);
    addEventListener('online', () => this.lost && this.retry(0));
  }
  get lost(): boolean {
    return this.lostAt > 0;
  }

  open(hello: ClientMsg): void {
    this.close();
    this.connect(hello);
  }
  /** Vào lại chỗ cũ, dùng khi trang vừa tải lại. */
  resume(key: string): void {
    this.close();
    this.key = key;
    this.lose();
  }
  private connect(first: ClientMsg): void {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    this.heard = performance.now();
    ws.onopen = () => {
      this.say(first);
      this.say({ t: 'ping', c: performance.now() });
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.heard = performance.now();
      this.take(JSON.parse(e.data as string) as ServerMsg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      if (this.key) return this.lose();
      this.reset();
      this.onClose();
    };
  }
  /** Rời hẳn: báo máy chủ để không giữ chỗ nữa. */
  close(): void {
    const ws = this.ws;
    this.say({ t: 'leave' });
    this.reset();
    ws?.close();
  }

  /** Kết nối đã đứt: dừng hình tại chỗ rồi thử nối lại, càng về sau càng thưa. */
  private lose(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    if (!this.lostAt) {
      this.lostAt = performance.now();
      this.tries = 0;
      this.pending = [];
      if (this.world) this.from = poses(this.world);
      this.onLost(true);
    }
    if (performance.now() - this.lostAt > GIVE_UP) {
      this.reset();
      return this.onClose();
    }
    this.retry(Math.min(3000, 200 * 2 ** this.tries++));
  }
  private retry(ms: number): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (!this.ws) this.connect({ t: 'back', key: this.key });
    }, ms);
  }
  /** Mạng có thể chết mà trình duyệt không báo, nên tự để ý khi im lặng quá lâu. */
  private watch(): void {
    const now = performance.now();
    // Trang vừa bị treo hoặc máy vừa thức dậy: tin có thể đang chờ xử lý, đừng vội kết luận.
    if (now - this.looked > 2500) this.heard = now;
    this.looked = now;
    if (!this.ws) return;
    const quiet = now - this.heard;
    if (this.lost ? quiet > TRY_MS : this.key && quiet > (this.room?.racing ? DEAF_RACE : DEAF_LOBBY)) return this.lose();
    if (!this.world && quiet > 3000) this.say({ t: 'ping', c: now });
  }
  private reset(): void {
    clearTimeout(this.timer);
    this.key = '';
    this.lostAt = 0;
    this.ws = null;
    this.room = null;
    this.world = null;
    this.pending = [];
  }

  say(m: ClientMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private take(m: ServerMsg): void {
    if (m.t === 'room') {
      // Ngay sau khi deploy có thể còn gặp máy chủ bản cũ, chưa gửi mục này.
      m.room.watch ??= [];
      m.room.rule ??= 'race';
      m.room.maps ??= Array.from({ length: STAGES }, () => 'any' as const);
      m.room.cup ??= null;
      if (!m.room.racing || this.room?.race !== m.room.race) {
        this.world = null;
        this.pending = [];
        this.slack = [];
      }
      this.room = m.room;
      if (this.lostAt) {
        this.lostAt = 0;
        this.onLost(false);
      }
      this.onRoom();
    } else if (m.t === 'w') this.sync(m.a, m.w);
    else if (m.t === 'pong') this.ping = performance.now() - m.c;
    else if (m.t === 'beat') this.say({ t: 'ping', c: performance.now() });
    else if (m.t === 'mood') this.onMood(m.i, m.n);
    else if (m.t === 'key') this.key = m.key;
    else this.onError(m.m, m.ask);
  }

  private sync(ack: number, p: Packed): void {
    const me = this.room?.you;
    if (me === undefined || !this.room?.racing) return;
    const old = this.world && p.k > 2 ? poses(this.world) : null;
    const w = unpack(p, this.room.map);
    this.pending = this.pending.filter((i) => i.q > ack);
    if (this.pending.length > 90) this.pending = [];
    // Không có phím nào để chạy lại (người ngồi xem) thì lùi một tick theo vận tốc, để hình vẫn nối liền giữa hai tick.
    this.from = w.cars.map((c) => ({ x: c.x - c.vx / 60, y: c.y - c.vy / 60, z: c.z - c.vz / 60, yaw: c.yaw - c.yawV / 60 }));
    for (const i of this.pending) {
      this.from = poses(w);
      const c = w.cars[me]!;
      c.btn = i.b;
      c.steer = i.s;
      step(w);
    }
    this.world = w;
    this.slack = w.cars.map((c, i) => {
      const o = old?.[i];
      const s = this.slack[i];
      if (!o || !s) return { x: 0, y: 0, z: 0, yaw: 0 };
      const n = { x: s.x + o.x - c.x, y: s.y + o.y - c.y, z: s.z + o.z - c.z, yaw: s.yaw + angle(o.yaw - c.yaw) };
      return Math.hypot(n.x, n.y, n.z) > 9 ? { x: 0, y: 0, z: 0, yaw: 0 } : n;
    });
  }

  /** Một tick 1/60 giây trên máy mình. */
  tick(b: number, s: number): void {
    const w = this.world;
    const me = this.room?.you;
    // Tick 0 là máy chủ đang đợi mọi người dựng cảnh.
    if (!w?.tick || me === undefined || this.lostAt) return;
    const i = { q: ++this.seq, b, s };
    if (this.seq % 60 === 0) this.say({ t: 'ping', c: performance.now() });
    const c = w.cars[me];
    // Ngồi xem hoặc đã bị loại thì không có xe để lái, chỉ chạy tiếp hình cho mượt.
    if (c && !retired(c)) {
      this.pending.push(i);
      this.say({ t: 'i', ...i });
      c.btn = b;
      c.steer = s;
    }
    this.from = poses(w);
    step(w);
  }

  /** Vị trí để vẽ: giữa hai tick, cộng phần lệch đang tan. */
  drawn(k: number, dt: number): Pose[] {
    const fade = Math.exp(-dt * 11);
    return (this.world?.cars ?? []).map((c, i) => {
      const f = this.from[i] ?? c;
      const s = this.slack[i] ?? { x: 0, y: 0, z: 0, yaw: 0 };
      s.x *= fade;
      s.y *= fade;
      s.z *= fade;
      s.yaw *= fade;
      const far = Math.abs(c.x - f.x) + Math.abs(c.z - f.z) > 5;
      const a = far ? 1 : k;
      return {
        x: f.x + (c.x - f.x) * a + s.x,
        y: f.y + (c.y - f.y) * a + s.y,
        z: f.z + (c.z - f.z) * a + s.z,
        yaw: f.yaw + (c.yaw - f.yaw) * a + s.yaw,
      };
    });
  }
}
