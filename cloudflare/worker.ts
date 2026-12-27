import { DurableObject } from 'cloudflare:workers';
import { Hub, MAX_MSG, type Peer } from '../server/hub.ts';
import type { ServerMsg } from '../shared/net.ts';

interface Env {
  GAME: DurableObjectNamespace<Game>;
  VERSION: WorkerVersionMetadata;
}
interface Line {
  peer: Peer;
  /** Số nhịp liên tiếp không nghe thấy gì. */
  quiet: number;
}
const BEAT_MS = 5000;
/** Im lặng quá chừng này nhịp thì coi như đã rớt mạng. */
const DEAF = 3;
const WAKE_MS = 30_000;
const text = (m: ServerMsg): string => JSON.stringify(m);

/**
 * Mọi phòng nằm chung một Durable Object nên danh sách phòng và mã phòng luôn khớp nhau,
 * và chạy suốt ngày cũng không vượt hạn mức thời gian của gói miễn phí.
 */
export class Game extends DurableObject<Env> {
  private readonly hub = new Hub();
  private readonly lines = new Map<WebSocket, Line>();
  private timers: ReturnType<typeof setInterval>[] = [];

  override async fetch(req: Request): Promise<Response> {
    if (new URL(req.url).pathname === '/rooms') return Response.json(this.hub.list(), { headers: { 'cache-control': 'no-store' } });
    const { 0: theirs, 1: ws } = new WebSocketPair();
    ws.accept();
    const peer = this.hub.join((m) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(text(m));
    });
    const line: Line = { peer, quiet: 0 };
    this.lines.set(ws, line);
    ws.addEventListener('message', (e) => {
      line.quiet = 0;
      if (typeof e.data !== 'string') return;
      if (e.data.length > MAX_MSG) return this.cut(ws, 1009);
      peer.take(e.data);
    });
    ws.addEventListener('close', () => this.cut(ws));
    ws.addEventListener('error', () => this.cut(ws));
    await this.wake();
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** Còn phòng thì tự gọi mình dậy, để chỗ của người rớt mạng không mất khi không còn ai nối. */
  override async alarm(): Promise<void> {
    if (!this.hub.empty || this.lines.size) await this.ctx.storage.setAlarm(Date.now() + WAKE_MS);
  }

  private async wake(): Promise<void> {
    if (this.timers.length) return;
    this.timers = [setInterval(() => this.hub.run(), 8), setInterval(() => this.sweep(), this.hub.sweepMs), setInterval(() => this.beat(), BEAT_MS)];
    await this.ctx.storage.setAlarm(Date.now() + WAKE_MS);
  }

  /** Hết người và hết phòng thì dừng hẳn để không tốn hạn mức. */
  private sweep(): void {
    this.hub.sweep();
    if (!this.hub.empty || this.lines.size) return;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
  }

  /** Cloudflare không cho gửi ping của WebSocket, nên hỏi bằng tin thường. */
  private beat(): void {
    for (const [ws, line] of this.lines) {
      if (++line.quiet > DEAF) this.cut(ws);
      else if (line.quiet > 1) ws.send(text({ t: 'beat' }));
    }
  }

  private cut(ws: WebSocket, code = 1000): void {
    const line = this.lines.get(ws);
    if (!line) return;
    this.lines.delete(ws);
    line.peer.gone();
    try {
      ws.close(code);
    } catch {
      // đã đóng rồi
    }
  }
}

/** Tệp trong dist do Cloudflare trả thẳng; chỉ những đường dẫn còn lại mới tới đây. */
export default {
  fetch(req, env): Response | Promise<Response> {
    const { pathname } = new URL(req.url);
    if (pathname !== '/rooms' && pathname !== '/ws') return new Response('Không tìm thấy.', { status: 404 });
    if (pathname === '/ws' && req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Cần WebSocket.', { status: 426 });
    // Durable Object đang chạy có thể giữ code cũ sau khi deploy, nên mỗi bản dùng một cái mới. Trận dở ở bản cũ vẫn chạy nốt.
    return env.GAME.get(env.GAME.idFromName(`game-${env.VERSION.id}`), { locationHint: 'apac-se' as DurableObjectLocationHint }).fetch(req);
  },
} satisfies ExportedHandler<Env>;
