import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { RoomRow, ServerMsg } from '../shared/net.ts';
import { parse, Room, type Player } from './room.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
};
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const TICK_MS = 1000 / 60;
const MAX_ROOMS = 200;
/** Phòng không còn ai sống 3 phút, phòng chờ không đua sống 10 phút. */
const EMPTY_MS = 3 * 60_000;
const WAIT_MS = 10 * 60_000;

export interface Running {
  port: number;
  close(): Promise<void>;
}

export async function startServer(opt: { port: number; host: string; dir: string; emptyMs?: number; waitMs?: number }): Promise<Running> {
  const rooms = new Map<string, Room>();
  const life = { emptyMs: opt.emptyMs ?? EMPTY_MS, waitMs: opt.waitMs ?? WAIT_MS };
  /** Phòng vào được đứng trước, rồi tới phòng đông người. */
  const list = (): RoomRow[] =>
    [...rooms.values()]
      .flatMap((r) => r.row() ?? [])
      .sort((a, b) => Number(a.racing || a.people >= a.max) - Number(b.racing || b.people >= b.max) || b.people - a.people || b.left - a.left)
      .slice(0, 60);
  const http = createServer((req, res) => {
    if (req.url === '/rooms') return void res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(list()));
    void file(opt.dir, req.url ?? '/').then(([status, type, body]) => res.writeHead(status, { 'content-type': type, ...(type === MIME['.mp3'] && { 'cache-control': 'max-age=86400' }) }).end(body));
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
        if (!room.players.length && !room.row()) rooms.delete(room.code);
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
        const no = to.refuse(m.pass);
        if (no) return send({ t: 'err', m: no, ask: to.code });
      } else {
        // Hết chỗ thì nhường chỗ của một phòng không còn ai.
        if (rooms.size >= MAX_ROOMS) for (const r of rooms.values()) if (!r.players.length && rooms.delete(r.code)) break;
        if (rooms.size >= MAX_ROOMS) return send({ t: 'err', m: 'Máy chủ đang đầy, thử lại sau.' });
        let code: string;
        do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
        while (rooms.has(code));
        to = new Room(code, { ...life, practice: m.practice, bots: m.practice ? m.bots : 0, name: m.room, pass: m.pass, map: m.map });
        rooms.set(code, to);
      }
      room = to;
      me = { send, name: m.name, driver: m.driver, kart: m.kart, gear: m.gear, kit: m.kit, slot: 0, car: 0, queue: [], ack: 0, fat: 0 };
      // Vào lúc trận trước đã xong thì đưa cả phòng về sảnh.
      to.lobby();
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
  const sweep = setInterval(() => {
    for (const r of rooms.values()) {
      if (r.left() > 0) continue;
      rooms.delete(r.code);
      // Máy người chơi nhận tin này thì tự ngắt.
      for (const p of r.players) p.send({ t: 'err', m: 'Phòng chờ quá 10 phút nên đã tự đóng.' });
    }
  }, Math.min(1000, life.emptyMs / 4, life.waitMs / 4));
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
        clearInterval(sweep);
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
