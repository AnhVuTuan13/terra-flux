/** Đường đua: đoạn thẳng và cung tròn nối nhau thành vòng kín. Đơn vị mét; right là bên phải theo chiều chạy. */
export const HALF_WIDTH = 8;

interface Seg {
  len: number;
  /** Bán kính cung, 0 là đoạn thẳng. */
  r: number;
  /** Góc quay, dương là rẽ phải (radian). */
  turn: number;
  anchor?: boolean;
}
const deg = Math.PI / 180;
const line = (len: number): Seg => ({ len, r: 0, turn: 0 });
const arc = (r: number, a: number, anchor = false): Seg => ({ len: r * Math.abs(a) * deg, r, turn: a * deg, anchor });

const CANYON = line(118);

/** Hai đoạn thẳng `null` được tính ra để vòng đua khép kín. */
const PLAN: (Seg | null)[] = [
  null,
  arc(58, 32),
  arc(58, -32),
  line(52),
  arc(38, 90),
  line(46),
  arc(25, 135, true),
  line(34),
  arc(30, -90),
  CANYON,
  arc(36, 90),
  arc(44, -45),
  arc(44, 45),
  null,
  arc(27, 135, true),
  // Hàng xuất phát dài gần 40 m phải nằm trọn trên đường thẳng.
  line(42),
];

function walk(segs: Seg[]): [number, number] {
  let x = 0;
  let z = 0;
  let yaw = 0;
  for (const s of segs) {
    if (!s.r) {
      x += Math.sin(yaw) * s.len;
      z += Math.cos(yaw) * s.len;
    } else {
      const side = Math.sign(s.turn);
      const cx = x - Math.cos(yaw) * s.r * side;
      const cz = z + Math.sin(yaw) * s.r * side;
      yaw -= s.turn;
      x = cx + Math.cos(yaw) * s.r * side;
      z = cz - Math.sin(yaw) * s.r * side;
    }
  }
  return [x, z];
}

function close(): Seg[] {
  const holes = PLAN.flatMap((s, i) => (s ? [] : [i]));
  const fill = (a: number, b: number): Seg[] => PLAN.map((s, i) => s ?? line(i === holes[0] ? a : b));
  const o = walk(fill(0, 0));
  const p = walk(fill(1, 0));
  const q = walk(fill(0, 1));
  const [ax, az, bx, bz] = [p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1]];
  const det = ax * bz - az * bx;
  const a = (-o[0] * bz + o[1] * bx) / det;
  const b = (-ax * o[1] + az * o[0]) / det;
  return fill(a, b);
}

export const SEGS = close();
export const LENGTH = SEGS.reduce((n, s) => n + s.len, 0);
const N = Math.round(LENGTH / 2);
const STEP = LENGTH / N;

/** Vực nằm giữa đoạn thẳng dài thứ hai. */
const gapStart = SEGS.slice(0, SEGS.indexOf(CANYON)).reduce((n, s) => n + s.len, 0) + 50;
export const GAP = { from: gapStart, to: gapStart + 27, mid: gapStart + 13.5 };
const RAMP = { len: 13, h: 1.4 };

export const wrap = (s: number): number => ((s % LENGTH) + LENGTH) % LENGTH;
/** Hiệu hai vị trí trên vòng, trong khoảng nửa vòng. */
export const along = (a: number, b: number): number => {
  const d = wrap(a - b);
  return d > LENGTH / 2 ? d - LENGTH : d;
};

const hills: [number, number][] = [
  [0, 0],
  [0.1, 0],
  [0.2, 5],
  [0.32, 7],
  [0.42, 6],
  [0.56, 6],
  [0.64, 2.5],
  [0.76, 4],
  [0.88, 0],
  [1, 0],
];
function hill(s: number): number {
  const u = wrap(s) / LENGTH;
  let i = 1;
  while (hills[i]![0] < u) i++;
  const [a, ya] = hills[i - 1]!;
  const [b, yb] = hills[i]!;
  const k = (u - a) / (b - a);
  return ya + (yb - ya) * k * k * (3 - 2 * k);
}
export const inGap = (s: number): boolean => s > GAP.from && s < GAP.to;
/** Độ cao mặt đường, kể cả dốc nhảy trước vực. */
export function roadY(s: number): number {
  const q = wrap(s);
  const k = (q - GAP.from + RAMP.len) / RAMP.len;
  return hill(q) + (k > 0 && k <= 1 ? RAMP.h * k * k : 0);
}

export interface Anchor {
  x: number;
  y: number;
  z: number;
  kind: 'corner' | 'sky';
  /** Khoảng đường mà từ đó móc vào được. */
  from: number;
  to: number;
  r: number;
}
export const ANCHORS: Anchor[] = [];

interface Sample {
  x: number;
  z: number;
  yaw: number;
  /** Độ cong, dương là rẽ phải. */
  k: number;
}
const samples: Sample[] = [];
{
  let x = 0;
  let z = 0;
  let yaw = 0;
  let s0 = 0;
  let next = 0;
  for (const g of SEGS) {
    const side = Math.sign(g.turn);
    const cx = x - Math.cos(yaw) * g.r * side;
    const cz = z + Math.sin(yaw) * g.r * side;
    const put = (t: number): Sample => {
      if (!g.r) return { x: x + Math.sin(yaw) * t, z: z + Math.cos(yaw) * t, yaw, k: 0 };
      const a = yaw - (t / g.r) * side;
      return { x: cx + Math.cos(a) * g.r * side, z: cz - Math.sin(a) * g.r * side, yaw: a, k: side / g.r };
    };
    for (; next < N && next * STEP < s0 + g.len; next++) samples.push(put(next * STEP - s0));
    if (g.anchor) ANCHORS.push({ x: cx, y: hill(s0 + g.len / 2) + 7, z: cz, kind: 'corner', from: s0 - 12, to: s0 + g.len - 3, r: g.r });
    const e = put(g.len);
    x = e.x;
    z = e.z;
    yaw = e.yaw;
    s0 += g.len;
  }
  const m = pointAt(GAP.mid);
  ANCHORS.push({ x: m.x, y: hill(GAP.mid) + 12, z: m.z, kind: 'sky', from: GAP.from - 24, to: GAP.to + 1, r: 0 });
}

/** Các hàng hộp quà: vị trí theo tỉ lệ vòng, mỗi hàng năm hộp trải ngang đường. */
export const CRATES: { s: number; d: number }[] = [0.095, 0.274, 0.469, 0.81].flatMap((u) => [-5, -2.5, 0, 2.5, 5].map((d) => ({ s: u * LENGTH, d })));

export interface Point {
  x: number;
  y: number;
  z: number;
  yaw: number;
  k: number;
}
/** Điểm trên đường, lệch d mét sang phải tim đường. */
export function pointAt(s: number, d = 0): Point {
  const u = wrap(s) / STEP;
  const i = Math.floor(u) % N;
  const a = samples[i]!;
  const b = samples[(i + 1) % N]!;
  const t = u - Math.floor(u);
  let dy = b.yaw - a.yaw;
  dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
  const yaw = a.yaw + dy * t;
  return { x: a.x + (b.x - a.x) * t - Math.cos(yaw) * d, z: a.z + (b.z - a.z) * t + Math.sin(yaw) * d, y: roadY(s), yaw, k: a.k };
}

/** Tìm vị trí trên đường gần điểm (x, z), chỉ dò quanh vị trí cũ. */
export function locate(x: number, z: number, near: number): { s: number; d: number } {
  const c = Math.round(wrap(near) / STEP);
  let best = Infinity;
  let bi = 0;
  for (let j = -6; j <= 6; j++) {
    const i = (c + j + N) % N;
    const p = samples[i]!;
    const q = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (q < best) {
      best = q;
      bi = i;
    }
  }
  const p = samples[bi]!;
  const dx = x - p.x;
  const dz = z - p.z;
  const d = -dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
  const t = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
  const s = wrap(bi * STEP + t / Math.max(0.4, 1 - p.k * d));
  return { s, d: d + (p.k * t * t) / 2 };
}
