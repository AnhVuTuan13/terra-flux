import { afterAll, beforeAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { ClientMsg, Packed, RoomInfo, ServerMsg } from '../shared/net.ts';
import { startServer, type Running } from '../server/server.ts';

let server: Running;
beforeAll(async () => {
  server = await startServer({ port: 0, host: '127.0.0.1', dir: '.' });
});
afterAll(() => server.close());

class Client {
  room: RoomInfo | null = null;
  world: Packed | null = null;
  ack = 0;
  err = '';
  bytes = 0;
  readonly ws: WebSocket;
  constructor() {
    this.ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    this.ws.on('message', (d) => {
      const raw = d.toString();
      const m = JSON.parse(raw) as ServerMsg;
      if (m.t === 'room') this.room = m.room;
      if (m.t === 'err') this.err = m.m;
      if (m.t === 'w') {
        this.world = m.w;
        this.ack = m.a;
        this.bytes += raw.length;
      }
    });
  }
  open(): Promise<void> {
    return new Promise((r) => this.ws.once('open', () => r()));
  }
  say(m: ClientMsg): void {
    this.ws.send(JSON.stringify(m));
  }
}
const until = async (f: () => boolean): Promise<void> => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > 4000) throw new Error('chờ quá lâu');
    await new Promise((r) => setTimeout(r, 5));
  }
};
async function join(name: string, code?: string): Promise<Client> {
  const c = new Client();
  await c.open();
  c.say({ t: 'hello', name, driver: 'cao', ...(code && { join: code }) });
  await until(() => !!c.room || !!c.err);
  return c;
}

it('đủ 8 người vào phòng, đổi kiểu, đua; người thứ 9 và người vào muộn bị từ chối', async () => {
  const host = await join('Chủ');
  const code = host.room!.code;
  const all = [host];
  for (let i = 1; i < 8; i++) all.push(await join(`K${i}`, code));
  await until(() => all.every((c) => c.room!.seats.every((s) => s.kind === 'man')));
  expect(new Set(all.map((c) => c.room!.you)).size).toBe(8);
  expect((await join('Thừa', code)).err).toContain('đủ người');

  host.say({ t: 'mode', mode: 'trio' }); // 8 người không vừa kiểu 6 xe
  host.say({ t: 'mode', mode: 'quad' });
  await until(() => host.room!.mode === 'quad');
  all[1]!.say({ t: 'start' }); // không phải chủ phòng
  await new Promise((r) => setTimeout(r, 60));
  expect(host.world).toBeNull();
  host.say({ t: 'start' });
  await until(() => all.every((c) => !!c.world));
  all.forEach((c, i) => c.say({ t: 'i', q: 10 + i, b: 1, s: 0 }));
  await until(() => all.every((c, i) => c.ack === 10 + i));
  expect((await join('Muộn', code)).err).toContain('đang đua');
  const t = host.world!.k;
  const b = host.bytes;
  await new Promise((r) => setTimeout(r, 1000));
  expect(host.world!.k - t).toBeGreaterThan(54);
  expect(host.world!.k - t).toBeLessThan(66);
  expect(host.bytes - b).toBeLessThan(90_000);
  // Chủ phòng rời đi: người kế làm chủ, xe cũ biến khỏi đường.
  host.ws.close();
  await until(() => all[1]!.room!.seats[0]!.kind === 'none');
  expect(all[1]!.room!.host).toBe(all[1]!.room!.you);
  all.forEach((c) => c.ws.close());
});

it('chọn chỗ trống được, chỗ có người thì không', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  b.say({ t: 'seat', slot: 0 });
  b.say({ t: 'seat', slot: 5 });
  await until(() => b.room!.you === 5);
  await until(() => a.room!.seats[1]!.kind === 'none');
  expect(a.room!.seats[0]!.name).toBe('A');
  b.ws.close();
  a.ws.close();
});

it('tin sai kiểu không làm hỏng máy chủ', async () => {
  const a = await join('A');
  for (const raw of ['{', 'null', '[]', '{"t":"i","q":-1,"b":99,"s":9}', '{"t":"mode","mode":"toString"}', '{"t":"seat","slot":1.5}', '{"t":"bot","slot":9,"on":true}', '{"t":"bot","slot":1}']) a.ws.send(raw);
  a.say({ t: 'mode', mode: 'duo' });
  await until(() => a.room!.mode === 'duo');
  expect((await join('B', 'ZZZZ')).err).toContain('Không có phòng');
  a.ws.close();
});

it('không thêm máy thì chỉ có người đua; thêm và bỏ máy theo ý chủ phòng', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  expect(a.room!.seats.filter((s) => s.kind === 'bot')).toHaveLength(0);
  b.say({ t: 'seat', slot: 6 });
  await until(() => b.room!.you === 6);
  a.say({ t: 'bot', slot: 3, on: true });
  a.say({ t: 'bot', slot: 4, on: true });
  a.say({ t: 'bot', slot: 6, on: true }); // có người ngồi
  a.say({ t: 'bot', slot: 4, on: false });
  a.say({ t: 'start' });
  b.say({ t: 'bot', slot: 5, on: true }); // không phải chủ phòng
  await until(() => !!a.world && !!b.world);
  expect(a.room!.seats.map((s) => [s.kind, s.slot])).toEqual([['man', 0], ['bot', 3], ['man', 6]]);
  expect(a.world!.c).toHaveLength(3);
  expect(b.room!.you).toBe(2);
  a.ws.close();
  b.ws.close();
});

it('đua ngay một mình thì vào trận luôn', async () => {
  const a = new Client();
  await a.open();
  a.say({ t: 'hello', name: 'A', driver: 'ech', practice: true, bots: 3 });
  await until(() => !!a.world);
  expect(a.world!.c).toHaveLength(4);
  expect(a.room!.race).toBe(1);
  a.ws.close();
});
