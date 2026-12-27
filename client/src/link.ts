import { unpack, type ClientMsg, type Packed, type RoomInfo, type ServerMsg } from '../../shared/net.ts';
import { angle, step, type World } from '../../shared/sim.ts';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const poses = (w: World): Pose[] => w.cars.map(({ x, y, z, yaw }) => ({ x, y, z, yaw }));

/**
 * Nối với máy chủ và tự tính trước: mỗi tick máy mình chạy luôn luật đua với phím vừa bấm;
 * khi có trạng thái thật thì lùi về đó, chạy lại các phím chưa được xác nhận, phần lệch tan dần vào hình.
 */
export class Link {
  room: RoomInfo | null = null;
  world: World | null = null;
  ping = 0;
  onRoom: () => void = () => {};
  onError: (m: string, ask?: string) => void = () => {};
  onClose: () => void = () => {};
  private ws: WebSocket | null = null;
  private seq = 0;
  private pending: { q: number; b: number; s: number }[] = [];
  private from: Pose[] = [];
  private slack: Pose[] = [];

  open(hello: ClientMsg): void {
    this.close();
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.say(hello);
      this.say({ t: 'ping', c: performance.now() });
    };
    ws.onmessage = (e) => {
      if (this.ws === ws) this.take(JSON.parse(e.data as string) as ServerMsg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.reset();
      this.onClose();
    };
  }
  close(): void {
    const ws = this.ws;
    this.reset();
    ws?.close();
  }
  private reset(): void {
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
      if (!m.room.racing || this.room?.race !== m.room.race) {
        this.world = null;
        this.pending = [];
        this.slack = [];
      }
      this.room = m.room;
      this.onRoom();
    } else if (m.t === 'w') this.sync(m.a, m.w);
    else if (m.t === 'pong') this.ping = performance.now() - m.c;
    else this.onError(m.m, m.ask);
  }

  private sync(ack: number, p: Packed): void {
    const me = this.room?.you;
    if (me === undefined || !this.room?.racing) return;
    const old = this.world && p.k > 2 ? poses(this.world) : null;
    const w = unpack(p, this.room.map);
    this.pending = this.pending.filter((i) => i.q > ack);
    if (this.pending.length > 90) this.pending = [];
    this.from = poses(w);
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
    if (!w || me === undefined) return;
    const i = { q: ++this.seq, b, s };
    this.pending.push(i);
    this.say({ t: 'i', ...i });
    if (this.seq % 60 === 0) this.say({ t: 'ping', c: performance.now() });
    const c = w.cars[me]!;
    c.btn = b;
    c.steer = s;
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
