import { afterAll, beforeAll, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { ClientMsg, Packed, RoomInfo, RoomRow, ServerMsg } from '../shared/net.ts';
import { parse } from '../server/room.ts';
import { startServer, type Running } from '../server/server.ts';

const LOOK = { driver: 'cao', kart: 'trail', gear: 'winter', kit: 'tet' } as const;

let server: Running;
beforeAll(async () => {
  // AT=8787 thì thử máy chủ đang chạy sẵn ở cổng đó, ví dụ bản Cloudflare giả lập.
  server = process.env.AT ? { port: Number(process.env.AT), close: async () => {} } : await startServer({ port: 0, host: '127.0.0.1', dir: '.' });
});
afterAll(() => server.close());

class Client {
  room: RoomInfo | null = null;
  world: Packed | null = null;
  ack = 0;
  err = '';
  key = '';
  bytes = 0;
  moods: [number, number][] = [];
  readonly ws: WebSocket;
  constructor(port = server.port) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('message', (d) => {
      const raw = d.toString();
      const m = JSON.parse(raw) as ServerMsg;
      if (m.t === 'room') this.room = m.room;
      if (m.t === 'key') this.key = m.key;
      if (m.t === 'mood') this.moods.push([m.i, m.n]);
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
  /** Rời hẳn, khác với chỉ đứt kết nối. */
  leave(): void {
    this.say({ t: 'leave' });
    this.ws.close();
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
async function join(name: string, code?: string, more: Partial<Extract<ClientMsg, { t: 'hello' }>> = {}, port = server.port): Promise<Client> {
  const c = new Client(port);
  await c.open();
  c.say({ t: 'hello', name, ...LOOK, ...(code && { join: code }), ...more });
  await until(() => !!c.room || !!c.err);
  return c;
}

it('đủ 8 người vào phòng, đổi kiểu, đua; người thứ 9 bị từ chối', async () => {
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
  expect((await join('Muộn', code)).err).toContain('đủ người');
  const t = host.world!.k;
  const b = host.bytes;
  await new Promise((r) => setTimeout(r, 1000));
  expect(host.world!.k - t).toBeGreaterThan(54);
  expect(host.world!.k - t).toBeLessThan(66);
  expect(host.bytes - b).toBeLessThan(90_000);
  // Chủ phòng rời đi: người kế làm chủ, xe cũ biến khỏi đường.
  host.leave();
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
  a.say({ t: 'hello', name: 'A', ...LOOK, practice: true, bots: 3 });
  await until(() => !!a.world);
  expect(a.world!.c).toHaveLength(4);
  expect(a.room!.race).toBe(1);
  a.ws.close();
});

const rooms = async (port = server.port): Promise<RoomRow[]> => (await fetch(`http://127.0.0.1:${port}/rooms`)).json() as Promise<RoomRow[]>;

it('danh sách phòng: tên, khóa, số người; không lộ mật khẩu, không hiện phòng đua một mình', async () => {
  const a = await join('A', undefined, { room: 'Hội đua đêm', pass: 'bimat', map: 'ma' });
  const b = await join('B', undefined, { room: 'Ai cũng vào' });
  const solo = await join('S', undefined, { practice: true });
  const list = await rooms();
  const mine = list.find((r) => r.code === a.room!.code)!;
  expect(mine).toMatchObject({ name: 'Hội đua đêm', locked: true, people: 1, max: 8, racing: false, pick: 'ma' });
  expect(mine.left).toBeGreaterThan(590);
  expect(list.find((r) => r.code === b.room!.code)).toMatchObject({ name: 'Ai cũng vào', locked: false });
  expect(JSON.stringify(list) + JSON.stringify(a.room)).not.toContain('bimat');
  expect(list.some((r) => r.name.includes('S') && r.people === 1 && r.code === '')).toBe(false);
  expect(list).toHaveLength((await rooms()).length);

  expect((await join('C', a.room!.code)).err).toContain('có mật khẩu');
  expect((await join('C', a.room!.code, { pass: 'sai' })).err).toContain('Sai mật khẩu');
  const c = await join('C', a.room!.code, { pass: 'bimat' });
  expect(c.room!.seats.filter((s) => s.kind === 'man')).toHaveLength(2);
  a.say({ t: 'start' });
  await until(() => !!a.world);
  expect((await rooms()).find((r) => r.code === a.room!.code)).toMatchObject({ racing: true, left: 0 });
  for (const q of [a, b, c, solo]) q.ws.close();
});

it('nhập sai mật khẩu quá nhiều thì phòng tạm khóa, mật khẩu đúng cũng phải đợi', async () => {
  const a = await join('A', undefined, { pass: 'dung' });
  for (let i = 0; i < 15; i++) (await join('X', a.room!.code, { pass: `sai${i}` })).ws.close();
  expect((await join('X', a.room!.code, { pass: 'dung' })).err).toContain('đợi một phút');
  a.ws.close();
});

it('chủ phòng đổi bản đồ; ngẫu nhiên thì mỗi trận một bản đồ khác', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  b.say({ t: 'map', map: 'ma' }); // không phải chủ phòng
  a.say({ t: 'map', map: 'dong' });
  await until(() => b.room!.pick === 'dong');
  a.say({ t: 'start' });
  await until(() => !!b.world);
  expect(b.room!.map).toBe('dong');
  b.ws.close();
  a.ws.close();
  const c = await join('C', undefined, { map: 'any' });
  c.say({ t: 'start' });
  await until(() => !!c.world);
  expect(c.room!.map).not.toBe('any');
  c.ws.close();
});

it('phòng trống và phòng chờ tự đóng đúng hạn; phòng đang đua thì không', async () => {
  const quick = await startServer({ port: 0, host: '127.0.0.1', dir: '.', emptyMs: 400, waitMs: 900 });
  const at = quick.port;
  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const a = await join('A', undefined, { room: 'Chờ' }, at);
  const b = await join('B', undefined, { room: 'Bỏ' }, at);
  const c = await join('C', undefined, { room: 'Đua' }, at);
  c.say({ t: 'start' });
  b.leave();
  await wait(150);
  // Phòng vừa trống vẫn còn đó, vào lại được.
  expect((await rooms(at)).map((r) => [r.name, r.people]).sort()).toEqual([['Bỏ', 0], ['Chờ', 1], ['Đua', 1]]);
  const d = await join('D', b.room!.code, {}, at);
  expect(d.room!.name).toBe('Bỏ');
  d.leave();
  await wait(700);
  expect((await rooms(at)).some((r) => r.name === 'Bỏ')).toBe(false);
  await until(() => a.err.includes('tự đóng'));
  expect((await rooms(at)).map((r) => r.name)).toEqual(['Đua']);
  await quick.close();
});

it('vẻ ngoài gửi tới mọi người; giá trị lạ thì về mặc định, nhân vật lạ thì bị bỏ', async () => {
  const a = await join('A');
  expect(a.room!.seats[a.room!.you]).toMatchObject(LOOK);
  const b = await join('B', a.room!.code, { kart: 'xe tăng' as never, gear: 7 as never, kit: undefined, driver: 'rua' });
  await until(() => a.room!.seats.filter((s) => s.kind === 'man').length === 2);
  expect(a.room!.seats[1]).toMatchObject({ driver: 'rua', kart: 'classic', gear: 'racer', kit: 'none' });
  expect(parse(JSON.stringify({ t: 'hello', name: 'C', driver: 'rồng' }))).toBeNull();
  for (const c of [a, b]) c.ws.close();
});

/** Nối lại bằng khóa của người vừa rớt. */
async function back(old: Client, port = server.port): Promise<Client> {
  const c = new Client(port);
  await c.open();
  c.say({ t: 'back', key: old.key });
  await until(() => !!c.room || !!c.err);
  return c;
}

it('rớt mạng giữa trận: giữ chỗ, máy lái tạm, vào lại đúng xe và lái được', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  expect(a.key).not.toBe(b.key);
  expect(JSON.stringify(a.room)).not.toContain(b.key);
  a.say({ t: 'start' });
  await until(() => !!a.world && !!b.world);
  a.ws.terminate();
  await until(() => !!b.room!.seats[0]!.away);
  // B tạm làm chủ phòng, xe A còn nguyên trong trận.
  expect(b.room!.host).toBe(1);
  expect(b.room!.seats[0]!.kind).toBe('man');
  expect((await rooms()).find((r) => r.code === a.room!.code)).toMatchObject({ people: 2, racing: true });
  const again = await back(a);
  expect(again.room).toMatchObject({ you: 0, host: 0, racing: true, race: a.room!.race });
  await until(() => !b.room!.seats[0]!.away && !!again.world);
  again.say({ t: 'i', q: 3, b: 0, s: 0.5 });
  await until(() => again.ack === 3);
  again.leave();
  await until(() => b.room!.seats[0]!.kind === 'none');
  b.leave();
});

it('kết nối cũ chưa kịp đứt cũng bị thay, và không còn đụng được vào chỗ', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  const again = await back(a);
  await until(() => a.err.includes('cửa sổ khác'));
  a.say({ t: 'mode', mode: 'duo' });
  a.leave();
  await new Promise((r) => setTimeout(r, 80));
  expect(b.room!.mode).toBe('solo');
  expect(b.room!.seats[0]).toMatchObject({ kind: 'man', name: 'A', away: false });
  expect(again.room!.host).toBe(again.room!.you);
  again.leave();
  b.leave();
});

it('quá hạn giữ chỗ thì mất chỗ; khóa sai hoặc đã rời hẳn thì không vào lại được', async () => {
  const quick = await startServer({ port: 0, host: '127.0.0.1', dir: '.', raceHoldMs: 300, lobbyHoldMs: 200 });
  const at = quick.port;
  const a = await join('A', undefined, {}, at);
  const b = await join('B', a.room!.code, {}, at);
  const c = await join('C', a.room!.code, {}, at);
  c.ws.terminate();
  await until(() => !!a.room!.seats[2]!.away);
  await until(() => a.room!.seats[2]!.kind === 'none');
  expect((await back(c, at)).err).toContain('quá thời gian');
  a.say({ t: 'start' });
  await until(() => !!a.world);
  b.ws.terminate();
  await until(() => a.room!.seats[1]!.kind === 'none');
  expect((await back(b, at)).err).toContain('quá thời gian');
  a.leave();
  expect((await back(a, at)).err).toContain('quá thời gian');
  await quick.close();
});

it('đua một mình rớt mạng thì trận dừng đợi, vào lại chạy tiếp từ đó', async () => {
  const a = await join('A', undefined, { practice: true, bots: 1 });
  await until(() => (a.world?.k ?? 0) > 20);
  a.ws.terminate();
  await new Promise((r) => setTimeout(r, 100));
  const k = a.world!.k;
  await new Promise((r) => setTimeout(r, 700));
  const again = await back(a);
  await until(() => !!again.world);
  expect(again.world!.k - k).toBeLessThan(20);
  again.leave();
});

it('biểu cảm tới mọi người trong phòng, bấm dồn thì chỉ nhận cái đầu, giá trị lạ thì bỏ', async () => {
  const a = await join('A');
  const b = await join('B', a.room!.code);
  a.ws.send('{"t":"mood","n":4}');
  b.say({ t: 'mood', n: 3 });
  b.say({ t: 'mood', n: 1 });
  await until(() => a.moods.length > 0 && b.moods.length > 0);
  await new Promise((r) => setTimeout(r, 80));
  expect(a.moods).toEqual([[1, 3]]);
  expect(b.moods).toEqual([[1, 3]]);
  // Khi đua thì số chỗ là thứ tự xe.
  b.say({ t: 'seat', slot: 6 });
  await until(() => b.room!.you === 6);
  a.say({ t: 'start' });
  await until(() => !!a.world);
  await new Promise((r) => setTimeout(r, 900));
  b.say({ t: 'mood', n: 0 });
  await until(() => a.moods.length > 1);
  expect(a.moods[1]).toEqual([1, 0]);
  a.leave();
  b.leave();
});

it('vào muộn thì ngồi xem, không đụng được vào trận, trận sau có xe', async () => {
  const a = await join('A', undefined, { pass: 'bimat' });
  const code = a.room!.code;
  const b = await join('B', code, { pass: 'bimat' });
  a.say({ t: 'start' });
  await until(() => !!a.world && !!b.world);
  expect((await join('Lạ', code)).err).toContain('mật khẩu');
  const c = await join('C', code, { pass: 'bimat' });
  const d = await join('D', code, { pass: 'bimat' });
  expect(c.room).toMatchObject({ you: -1, host: 0, racing: true });
  await until(() => !!c.world && a.room!.watch.length === 2);
  expect(a.room!.watch).toEqual(['C', 'D']);
  expect(a.room!.seats).toHaveLength(2);
  expect((await rooms()).find((r) => r.code === code)).toMatchObject({ people: 4, racing: true });
  // Phím, biểu cảm và lệnh của người xem không có tác dụng.
  c.say({ t: 'i', q: 5, b: 1, s: 1 });
  c.say({ t: 'mood', n: 1 });
  c.say({ t: 'start' });
  const k = c.world!.k;
  await until(() => c.world!.k > k + 20);
  expect(c.ack).toBe(0);
  expect(a.moods).toEqual([]);
  expect(a.room!.race).toBe(1);
  // Người xem rớt mạng rồi vào lại vẫn là người xem.
  c.ws.close();
  await until(() => a.room!.watch.length === 1);
  const c2 = await back(c);
  expect(c2.room!.you).toBe(-1);
  // Người đua đi hết: chỉ một người xem là chủ phòng, cả phòng về sảnh, rồi đua được.
  a.leave();
  await until(() => c2.room!.seats[0]!.kind === 'none');
  expect(c2.room!.racing).toBe(true);
  b.leave();
  await until(() => !c2.room!.racing && !d.room!.racing);
  expect([c2, d].filter((p) => p.room!.host === p.room!.you)).toHaveLength(1);
  const host = c2.room!.host === c2.room!.you ? c2 : d;
  host.say({ t: 'start' });
  await until(() => c2.room!.race === 2 && d.room!.race === 2);
  expect([c2.room!.you, d.room!.you].sort()).toEqual([0, 1]);
  c2.leave();
  d.leave();
});

it('chỉ còn người xem đang nối thì đúng một người làm chủ phòng; phòng đua một mình không ai vào xem được', async () => {
  const a = await join('A');
  a.say({ t: 'start' });
  await until(() => !!a.world);
  const b = await join('B', a.room!.code);
  const c = await join('C', a.room!.code);
  a.ws.close();
  await until(() => b.room!.seats[0]!.away === true && c.room!.host === -2);
  expect([b.room!.you, b.room!.host, c.room!.you]).toEqual([-1, -1, -1]);
  b.leave();
  c.leave();
  const solo = await join('S', undefined, { practice: true });
  expect((await join('D', solo.key.slice(0, 4))).err).toContain('Không có phòng');
  solo.leave();
});
