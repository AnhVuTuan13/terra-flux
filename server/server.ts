import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { ServerMsg } from '../shared/net.ts';
import { parse, Room, type Player } from './room.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const TICK_MS = 1000 / 60;
const MAX_ROOMS = 200;

export interface Running {
  port: number;
  close(): Promise<void>;
}

export async function startServer(opt: { port: number; host: string; dir: string }): Promise<Running> {
  const rooms = new Map<string, Room>();
  const http = createServer((req, res) => {
    void file(opt.dir, req.url ?? '/').then(([status, type, body]) => res.writeHead(status, { 'content-type': type }).end(body));
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 });
  const alive = new WeakSet<object>();

  wss.on('connection', (ws) => {
    const send = (m: ServerMsg): void => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    };
    let room: Room | null = null;
    let me: Player | null = null;
    const leave = (): void => {
      if (room && me) {
        room.remove(me);
        if (!room.players.length) rooms.delete(room.code);
      }
      room = me = null;
    };
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', (e) => console.warn(`[ws] ${e.message}`));
    ws.on('close', leave);
    ws.on('message', (data, binary) => {
      const m = binary ? null : parse(data.toString());
      if (!m) return;
      if (m.t === 'ping') return send({ t: 'pong', c: m.c });
      if (m.t === 'leave') return leave();
      if (m.t !== 'hello') {
        if (room && me) room.handle(me, m);
        return;
      }
      leave();
      let to: Room | undefined;
      if (m.join) {
        to = rooms.get(m.join);
        if (!to) return send({ t: 'err', m: `Không có phòng ${m.join}.` });
        if (to.world && !to.over()) return send({ t: 'err', m: 'Phòng đang đua, đợi hết trận rồi vào.' });
        if (to.full) return send({ t: 'err', m: 'Phòng đã đủ người.' });
      } else {
        if (rooms.size >= MAX_ROOMS) return send({ t: 'err', m: 'Máy chủ đang đầy, thử lại sau.' });
        let code: string;
        do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
        while (rooms.has(code));
        to = new Room(code, m.practice === true, m.practice ? m.bots : 0);
        rooms.set(code, to);
      }
      room = to;
      me = { send, name: m.name, driver: m.driver, slot: 0, car: 0, queue: [], ack: 0, fat: 0 };
      // Vào lúc trận trước đã xong thì đưa cả phòng về sảnh.
      if (to.world) to.world = null;
      to.add(me);
    });
  });

  await new Promise<void>((resolve, reject) => {
    wss.once('error', reject);
    http.listen(opt.port, opt.host, resolve);
  });
  let next = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    if (now - next > 250) next = now - TICK_MS;
    for (; next <= now; next += TICK_MS) for (const r of rooms.values()) r.tick();
  }, 4);
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.delete(ws)) ws.ping();
      else ws.terminate();
    }
  }, 10_000);
  return {
    port: (http.address() as AddressInfo).port,
    close: () =>
      new Promise((resolve) => {
        clearInterval(loop);
        clearInterval(beat);
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => http.close(() => resolve()));
      }),
  };
}

async function file(dir: string, url: string): Promise<[number, string, Buffer | string]> {
  try {
    const path = decodeURIComponent(url.split('?')[0]!);
    const full = normalize(join(dir, path.endsWith('/') ? `${path}index.html` : path));
    if (full.startsWith(normalize(dir) + sep)) return [200, MIME[extname(full)] ?? 'application/octet-stream', await readFile(full)];
  } catch {
    // rơi xuống 404
  }
  return [404, 'text/plain; charset=utf-8', 'Không tìm thấy. Chạy "npm run build" trước.'];
}
