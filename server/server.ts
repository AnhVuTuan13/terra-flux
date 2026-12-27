import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import { Hub, MAX_MSG, type HubOptions } from './hub.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
};

export interface Running {
  port: number;
  close(): Promise<void>;
}

export async function startServer(opt: { port: number; host: string; dir: string } & HubOptions): Promise<Running> {
  const hub = new Hub(opt);
  const http = createServer((req, res) => {
    if (req.url === '/rooms') return void res.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(hub.list()));
    void file(opt.dir, req.url ?? '/').then(([status, type, body]) => res.writeHead(status, { 'content-type': type, ...(type === MIME['.mp3'] && { 'cache-control': 'max-age=86400' }) }).end(body));
  });
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG });
  const alive = new WeakSet<object>();

  wss.on('connection', (ws) => {
    const peer = hub.join((m) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    });
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', (e) => console.warn(`[ws] ${e.message}`));
    ws.on('close', () => peer.gone());
    ws.on('message', (data, binary) => {
      if (!binary) peer.take(data.toString());
    });
  });

  await new Promise<void>((resolve, reject) => {
    wss.once('error', reject);
    http.listen(opt.port, opt.host, resolve);
  });
  const loop = setInterval(() => hub.run(), 4);
  const sweep = setInterval(() => hub.sweep(), hub.sweepMs);
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.delete(ws)) ws.ping();
      else ws.terminate();
    }
  }, 5000);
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
