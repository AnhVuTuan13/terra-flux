import { depotX, HAUL, YARDS } from './haul.ts';
import type { YardId } from './maps.ts';

/** Đường ngắn nhất quanh vật cản của sân mở, dùng cho máy lái. */

/** Tâm xe cách vật chừng này thì đi lọt. */
const SLIM = 1.9;
/** Góc rẽ đặt cách vật chừng này, để ôm góc mà không quệt. */
const WIDE = 2.6;
type P = readonly [number, number];
interface Net {
  posts: (readonly [number, number, number])[];
  stacks: (readonly [number, number, number, number])[];
  /** Các góc rẽ, và đường ngắn nhất giữa từng cặp, tính sẵn một lần. */
  turns: P[];
  far: number[][];
}
const made = new Map<string, Net>();

/** Đi thẳng từ a tới b có lọt không. */
function open(net: Net, a: P, b: P): boolean {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = dx * dx + dz * dz || 1;
  for (const [x, z, r] of net.posts) {
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / len));
    // Đang tì sát vật thì chỉ cần đừng lấn thêm vào.
    const pad = Math.min(SLIM, Math.hypot(a[0] - x, a[1] - z) - r - 0.05);
    if (Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z) < r + pad) return false;
  }
  for (const [x, z, hx, hz] of net.stacks) {
    const pad = Math.min(SLIM, Math.max(Math.abs(a[0] - x) - hx, Math.abs(a[1] - z) - hz) - 0.05);
    let from = 0;
    let to = 1;
    for (const [o, d, c, half] of [[a[0], dx, x, hx + pad], [a[1], dz, z, hz + pad]] as const) {
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(o - c) >= half) to = -1;
        continue;
      }
      const [p, q] = [(c - half - o) / d, (c + half - o) / d];
      from = Math.max(from, Math.min(p, q));
      to = Math.min(to, Math.max(p, q));
    }
    if (from < to) return false;
  }
  return true;
}
/** team: đội của xe đang tìm đường; kho đối phương cũng là vật cản. */
function netOf(map: YardId, team: number): Net {
  const key = map + team;
  let net = made.get(key);
  if (net) return net;
  const yard = YARDS[map];
  net = { posts: [...yard.posts, [depotX(1 - team), 0, HAUL.depotR]], stacks: [...yard.stacks], turns: [], far: [] };
  const all: P[] = [
    ...net.posts.flatMap(([x, z, r]) =>
      Array.from({ length: 8 }, (_, i): P => {
        // Nối tám điểm quanh vòng tròn vẫn không cắt vào vòng.
        const far = (r + WIDE) / Math.cos(Math.PI / 8);
        return [x + Math.sin((i * Math.PI) / 4) * far, z + Math.cos((i * Math.PI) / 4) * far];
      }),
    ),
    ...net.stacks.flatMap(([x, z, hx, hz]) => [-1, 1].flatMap((i) => [-1, 1].map((j): P => [x + i * (hx + WIDE), z + j * (hz + WIDE)]))),
  ];
  const { posts, stacks } = net;
  net.turns = all.filter(
    ([x, z]) =>
      Math.abs(x) < HAUL.halfX - 2 && Math.abs(z) < HAUL.halfZ - 2 && posts.every(([a, b, r]) => Math.hypot(x - a, z - b) > r + SLIM) && stacks.every(([a, b, hx, hz]) => Math.abs(x - a) > hx + SLIM || Math.abs(z - b) > hz + SLIM),
  );
  const { turns } = net;
  net.far = turns.map((a) => turns.map((b) => (open(net!, a, b) ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity)));
  const { far } = net;
  for (let k = 0; k < far.length; k++) for (const row of far) for (let j = 0; j < far.length; j++) row[j] = Math.min(row[j]!, row[k]! + far[k]![j]!);
  made.set(key, net);
  return net;
}

/** Điểm cần nhắm lúc này để tới (x, z); đi thẳng được thì là chính (x, z). */
export function way(map: YardId, team: number, me: { x: number; z: number }, x: number, z: number): P {
  const net = netOf(map, team);
  const from: P = [me.x, me.z];
  const to: P = [x, z];
  if (open(net, from, to)) return to;
  const { turns, far } = net;
  const ends = turns.flatMap((p, i) => (open(net, p, to) ? [{ i, left: Math.hypot(p[0] - x, p[1] - z) }] : []));
  let best = Infinity;
  let aim = to;
  turns.forEach((p, i) => {
    const near = Math.hypot(p[0] - me.x, p[1] - me.z);
    // Tới sát góc rẽ rồi thì nhắm góc tiếp theo.
    if (near < 2.5) return;
    let all = Infinity;
    for (const e of ends) all = Math.min(all, near + far[i]![e.i]! + e.left);
    if (all >= best || !open(net, from, p)) return;
    best = all;
    aim = p;
  });
  return aim;
}
