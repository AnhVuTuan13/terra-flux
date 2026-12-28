import { HAUL } from './haul.ts';
import { isYard, line, MAPS, type Hazard, type MapDef, type MapId, type Seg, type Zone } from './maps.ts';

/** Đường đua: đoạn thẳng và cung tròn nối nhau thành vòng kín. Đơn vị mét; right là bên phải theo chiều chạy. */
export const HALF_WIDTH = 8;
const RAMP = { len: 13, h: 1.4 };
/** Vực bắt đầu sau chừng này mét của đoạn thẳng chứa nó. */
const RUN_UP = 50;

export interface Gap {
  from: number;
  to: number;
  mid: number;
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
export interface Crate {
  s: number;
  d: number;
  /** Quà riêng của bản đồ thay vì hộp đồ. */
  treat: boolean;
}
export interface Point {
  x: number;
  y: number;
  z: number;
  yaw: number;
  k: number;
}
/** Đường tắt: cung Bezier giữa hai điểm của đường chính; trên mây, hoặc nhánh rẽ trên mặt đất. */
export class Cut {
  static readonly WIDE = 4;
  readonly from: number;
  readonly to: number;
  readonly len: number;
  /** Nhánh rẽ mặt đất: tách khỏi đường chính ở mép bên nào; 0 là đường mây. */
  readonly side: number;
  readonly top: number;
  private readonly pts: { x: number; z: number; yaw: number; y: number }[] = [];

  constructor(from: number, to: number, a: Point, b: Point, bend: number, high: number, side = 0, top = Infinity, roadY: (s: number) => number = () => 0) {
    this.from = from;
    this.to = to;
    this.side = side;
    this.top = top;
    // Nhánh mặt đất tách ra chếch chừng 20 độ rồi nhập lại cũng chếch như vậy.
    const [ya, yb] = [a.yaw - side * 0.35, b.yaw + side * 0.35];
    const px = [a.x, a.x + Math.sin(ya) * bend, b.x - Math.sin(yb) * bend, b.x];
    const pz = [a.z, a.z + Math.cos(ya) * bend, b.z - Math.cos(yb) * bend, b.z];
    const at = (t: number): [number, number] => {
      const u = 1 - t;
      const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      return [k.reduce((n, q, i) => n + q * px[i]!, 0), k.reduce((n, q, i) => n + q * pz[i]!, 0)];
    };
    // Chia đều theo chiều dài để đi hết đoạn nào cũng tốn thời gian như nhau.
    const fine = Array.from({ length: 401 }, (_, i) => at(i / 400));
    const run = [0];
    for (let i = 1; i < fine.length; i++) run.push(run[i - 1]! + Math.hypot(fine[i]![0] - fine[i - 1]![0], fine[i]![1] - fine[i - 1]![1]));
    this.len = run.at(-1)!;
    const n = Math.round(this.len);
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const want = (i / n) * this.len;
      while (j < 399 && run[j + 1]! < want) j++;
      const k = (want - run[j]!) / (run[j + 1]! - run[j]!);
      const [p, q] = [fine[j]!, fine[j + 1]!];
      const t = i / n;
      // Về cuối thì hạ xuống sát mặt đường.
      const drop = Math.max(0, (t - 0.55) / 0.45);
      let y = a.y + (b.y - a.y) * t + high * (1 - drop * drop * (3 - 2 * drop)) + 0.25;
      if (side) {
        // Hai đầu bám đúng mặt đường chính để chỗ tách và chỗ nhập không có bậc.
        const u = Math.min(1, Math.max(0, (t - 0.25) / 0.5));
        const w = u * u * (3 - 2 * u);
        y = roadY(from + want) * (1 - w) + roadY(to - this.len + want) * w + high * Math.sin(t * Math.PI) ** 2;
      }
      this.pts.push({ x: p[0] + (q[0] - p[0]) * k, z: p[1] + (q[1] - p[1]) * k, yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), y });
    }
  }
  /** t từ 0 tới 1 dọc đường tắt. */
  at(t: number, d = 0): Point {
    const n = this.pts.length - 1;
    const u = Math.min(n - 1e-6, Math.max(0, t * n));
    const i = Math.floor(u);
    const [a, b] = [this.pts[i]!, this.pts[i + 1]!];
    const k = u - i;
    const turn = b.yaw - a.yaw;
    const yaw = a.yaw + (turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI) * k;
    return { x: a.x + (b.x - a.x) * k - Math.cos(yaw) * d, z: a.z + (b.z - a.z) * k + Math.sin(yaw) * d, y: a.y + (b.y - a.y) * k, yaw, k: 0 };
  }
  /** t có thể ra ngoài 0..1 khi xe đã qua đầu bên kia. */
  locate(x: number, z: number): { t: number; d: number } {
    const n = this.pts.length - 1;
    let best = Infinity;
    let i = 0;
    this.pts.forEach((p, j) => {
      const q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < best) [best, i] = [q, j];
    });
    const p = this.pts[i]!;
    const dx = x - p.x;
    const dz = z - p.z;
    return { t: (i + dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / n, d: -dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw) };
  }
}
interface Sample {
  x: number;
  z: number;
  yaw: number;
  /** Độ cong, dương là rẽ phải. */
  k: number;
}
/** Khung ba trục trên mặt đường thật: phải, lên, tới. */
type V3 = [number, number, number];
interface Frame {
  p: V3;
  r: V3;
  u: V3;
  f: V3;
}
const mix = (a: V3, ka: number, b: V3, kb: number): V3 => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
/** Đi tiếp t mét trong một đoạn: thẳng thì có thể lật nghiêng, cua thì quay quanh trục đứng của mặt đường. */
function advance(a: Frame, g: Seg, t: number): Frame {
  if (!g.r) {
    const k = t / g.len;
    const e = (g.roll ?? 0) * k * k * (3 - 2 * k);
    const [c, s] = [Math.cos(e), Math.sin(e)];
    return { p: mix(a.p, 1, a.f, t), r: mix(a.r, c, a.u, -s), u: mix(a.u, c, a.r, s), f: a.f };
  }
  const side = Math.sign(g.turn);
  const e = (t / g.r) * side;
  const [c, s] = [Math.cos(e), Math.sin(e)];
  return { p: mix(mix(a.p, 1, a.r, g.r * side * (1 - c)), 1, a.f, g.r * side * s), r: mix(a.r, c, a.f, -s), u: a.u, f: mix(a.f, c, a.r, s) };
}
/** Chỗ bắt đầu lật mặt đường; lean là độ nghiêng sau khi lật xong, tính bằng độ. */
export interface Shift {
  s: number;
  end: number;
  lean: number;
}
export type Placed<T> = T & { s: number };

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

function close(plan: (Seg | null)[]): Seg[] {
  const first = plan.indexOf(null);
  const fill = (a: number, b: number): Seg[] => plan.map((s, i) => s ?? line(i === first ? a : b));
  const o = walk(fill(0, 0));
  const p = walk(fill(1, 0));
  const q = walk(fill(0, 1));
  const [ax, az, bx, bz] = [p[0] - o[0], p[1] - o[1], q[0] - o[0], q[1] - o[1]];
  const det = ax * bz - az * bx;
  return fill((-o[0] * bz + o[1] * bx) / det, (-ax * o[1] + az * o[0]) / det);
}

export class Track {
  readonly id: MapId;
  readonly def: MapDef;
  readonly segs: Seg[];
  /** Sân mở: không có đường, s là tọa độ dọc sân, d là tọa độ ngang. */
  readonly field: boolean = false;
  readonly length: number;
  readonly gaps: Gap[] = [];
  readonly anchors: Anchor[] = [];
  readonly crates: Crate[];
  readonly hazards: Placed<Hazard>[];
  readonly zones: Placed<Zone>[];
  readonly cuts: Cut[];
  /** Các cổng trọng lực. */
  readonly shifts: Shift[] = [];
  /** Những đoạn mà mặt đường không nằm ngang, kèm khung ở đầu đoạn. */
  private readonly rolled: { s: number; g: Seg; at: Frame }[] = [];
  /** Tổng thời gian một vòng thời tiết, tính bằng tick. */
  readonly cycle: number;
  private readonly samples: Sample[] = [];
  private readonly pitch: number;

  constructor(id: MapId) {
    const def = MAPS[id];
    this.id = id;
    this.def = def;
    this.segs = def.plan.includes(null) ? close(def.plan) : (def.plan as Seg[]);
    this.length = this.segs.reduce((n, s) => n + s.len, 0);
    const L = this.length;
    const n = Math.round(L / 2);
    this.pitch = L / n;
    let x = 0;
    let z = 0;
    let yaw = 0;
    let s0 = 0;
    let next = 0;
    for (const g of this.segs) {
      const side = Math.sign(g.turn);
      const cx = x - Math.cos(yaw) * g.r * side;
      const cz = z + Math.sin(yaw) * g.r * side;
      const put = (t: number): Sample => {
        if (!g.r) return { x: x + Math.sin(yaw) * t, z: z + Math.cos(yaw) * t, yaw, k: 0 };
        const a = yaw - (t / g.r) * side;
        return { x: cx + Math.cos(a) * g.r * side, z: cz - Math.sin(a) * g.r * side, yaw: a, k: side / g.r };
      };
      for (; next < n && next * this.pitch < s0 + g.len; next++) this.samples.push(put(next * this.pitch - s0));
      if (g.gap) this.gaps.push({ from: s0 + RUN_UP, to: s0 + RUN_UP + def.hole!, mid: s0 + RUN_UP + def.hole! / 2 });
      // Cua gắt và dài thì có bóng bay ở tâm để móc.
      if (g.r && g.r <= 28 && Math.abs(g.turn) > 2.3) this.anchors.push({ x: cx, y: this.hill(s0 + g.len / 2) + 7, z: cz, kind: 'corner', from: s0 - 12, to: s0 + g.len - 3, r: g.r });
      const e = put(g.len);
      x = e.x;
      z = e.z;
      yaw = e.yaw;
      s0 += g.len;
    }
    let lean = 0;
    let at: Frame | null = null;
    s0 = 0;
    for (const g of this.segs) {
      if (g.roll && !at) {
        const p = this.pointAt(s0);
        at = { p: [p.x, p.y, p.z], r: [-Math.cos(p.yaw), 0, Math.sin(p.yaw)], u: [0, 1, 0], f: [Math.sin(p.yaw), 0, Math.cos(p.yaw)] };
      }
      if (at) {
        this.rolled.push({ s: s0, g, at });
        at = advance(at, g, g.len);
      }
      s0 += g.len;
      if (!g.roll) continue;
      lean = Math.round(lean + (g.roll * 180) / Math.PI) % 360;
      this.shifts.push({ s: s0 - g.len, end: s0, lean });
      if (!lean) at = null;
    }
    for (const g of this.gaps) {
      const m = this.pointAt(g.mid);
      this.anchors.push({ x: m.x, y: this.hill(g.mid) + 12, z: m.z, kind: 'sky', from: def.leap ? g.mid - 11 : g.from - 24, to: g.to + 1, r: 0 });
    }
    this.crates = [
      ...def.crates.flatMap((u) => [-5, -2.5, 0, 2.5, 5].map((d) => ({ s: u * L, d, treat: false }))),
      ...(def.treats?.at ?? []).map(([u, d]) => ({ s: u * L, d, treat: true })),
    ];
    this.hazards = def.hazards.map((h) => ({ ...h, s: h.u * L }));
    this.zones = def.zones.map((h) => ({ ...h, s: h.u * L }));
    this.cuts = (def.cuts ?? []).map((c) => new Cut(c.from * L, c.to * L, this.pointAt(c.from * L, (c.side ?? 0) * 4.5), this.pointAt(c.to * L, (c.side ?? 0) * 4.5), c.bend, c.high, c.side, c.top, (s) => this.roadY(s)));
    this.cycle = def.phases.reduce((t, p) => t + p.sec * 60, 0);
  }

  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }
  /** Hiệu hai vị trí trên vòng, trong khoảng nửa vòng. */
  along(a: number, b: number): number {
    const d = this.wrap(a - b);
    return d > this.length / 2 ? d - this.length : d;
  }
  private hill(s: number): number {
    const hills = this.def.hills;
    const u = this.wrap(s) / this.length;
    let i = 1;
    while (i < hills.length - 1 && hills[i]![0] < u) i++;
    const [a, ya] = hills[i - 1]!;
    const [b, yb] = hills[i]!;
    const k = (u - a) / (b - a);
    return ya + (yb - ya) * k * k * (3 - 2 * k);
  }
  /**
   * Luật đua tính trên đường trải phẳng, nên lái trên tường hay dưới đảo vẫn y như thường.
   * Hàm này cho ma trận 4x4 (xếp theo cột) đưa điểm trên đường phẳng ở s tới chỗ vẽ thật; null là chỗ đó vốn nằm ngang.
   */
  twist(s: number): number[] | null {
    const q = this.wrap(s);
    const e = this.rolled.find((o) => q >= o.s && q < o.s + o.g.len);
    if (!e) return null;
    const v = advance(e.at, e.g, q - e.s);
    const o = this.pointAt(q);
    const [sin, cos] = [Math.sin(o.yaw), Math.cos(o.yaw)];
    // Mỗi cột là ảnh của một trục: trục x phẳng = -cos·phải + sin·tới, trục z phẳng = sin·phải + cos·tới.
    const x = mix(v.r, -cos, v.f, sin);
    const z = mix(v.r, sin, v.f, cos);
    const y = v.u;
    const to = [0, 1, 2].map((i) => v.p[i]! - x[i]! * o.x - y[i]! * o.y - z[i]! * o.z);
    return [...x, 0, ...y, 0, ...z, 0, ...to, 1];
  }
  /** Hệ số trọng lực tại s. */
  pull(s: number): number {
    const low = this.def.low;
    const u = this.wrap(s) / this.length;
    return (this.def.gravity ?? 1) * (low && u > low.at[0] && u < low.at[1] ? low.pull : 1);
  }
  inGap(s: number): boolean {
    return this.gaps.some((g) => s > g.from && s < g.to);
  }
  /** Vực mà vị trí s nằm trong hoặc sát mép. */
  gapNear(s: number): Gap | null {
    return this.gaps.find((g) => s > g.from - 2 && s < g.to + 3) ?? null;
  }
  /** Vực kế tiếp phía trước và khoảng cách tới nó. */
  gapAhead(s: number): number {
    return Math.min(Infinity, ...this.gaps.map((g) => this.along(g.from, s)).filter((d) => d > 0));
  }
  /** Nửa bề ngang mặt đường; quãng hẹp thì thu dần trong 9 mét. */
  half(s: number): number {
    const u = this.wrap(s) / this.length;
    const n = this.def.narrow?.find(({ at }) => u > at[0] && u < at[1]);
    if (!n) return HALF_WIDTH;
    const k = Math.min(1, (Math.min(u - n.at[0], n.at[1] - u) * this.length) / 9);
    return HALF_WIDTH + (n.wide - HALF_WIDTH) * k * k * (3 - 2 * k);
  }
  /** Quãng đường không có rào. */
  isOpen(s: number): boolean {
    const u = s / this.length;
    return this.def.open?.some(([a, b]) => u > a && u < b) ?? false;
  }
  /** Độ cao mặt đường, kể cả dốc nhảy trước vực. */
  roadY(s: number): number {
    const q = this.wrap(s);
    let y = this.hill(q);
    for (const g of this.gaps) {
      const k = (q - g.from + RAMP.len) / RAMP.len;
      if (k > 0 && k <= 1) y += RAMP.h * k * k;
    }
    return y;
  }
  bridgeAt(s: number): NonNullable<MapDef['bridges']>[number] | undefined {
    const u = this.wrap(s) / this.length;
    return this.def.bridges?.find(({ at }) => u > at[0] && u < at[1]);
  }
  /** Vị trí s nằm ở miệng nhánh rẽ, bên side: chỗ đó không có rào. */
  mouth(s: number, d: number): boolean {
    if (!this.def.cuts) return false;
    const p = this.pointAt(s, d);
    return this.cuts.some((q) => {
      if (!q.side || q.side !== Math.sign(d) || (Math.abs(this.along(s, q.from)) > 45 && Math.abs(this.along(s, q.to)) > 45)) return false;
      const u = q.locate(p.x, p.z);
      return u.t > 0 && u.t < 1 && Math.abs(u.d) < Cut.WIDE + 0.4;
    });
  }
  /** Cầu phao, cầu treo: độ nhấp nhô (mét) và sức đung đưa ngang (0..1) lúc này; 0 ở đường thường. */
  bob(s: number, tick: number): { y: number; sway: number } {
    const f = this.bridgeAt(s);
    if (!f || !(f.bob || f.sway)) return { y: 0, sway: 0 };
    const u = this.wrap(s) / this.length;
    const k = Math.min(1, (Math.min(u - f.at[0], f.at[1] - u) * this.length) / 9);
    return { y: Math.sin(s * 0.21 - tick * 0.045) * f.bob * k, sway: Math.sin(tick * 0.032) * f.sway * k };
  }
  /** Đảo trôi trong vực. */
  isleAt(i: number, tick: number): { s: number; d: number; y: number; len: number; wide: number } {
    const q = this.def.isles![i]!;
    const g = this.gaps[q.gap]!;
    return { s: g.from + q.at, d: Math.sin((tick / 60 / q.every) * 2 * Math.PI) * q.sway, y: this.roadY(g.to + 1) + 0.8, len: q.len, wide: q.wide };
  }
  /** Điểm trên đường, lệch d mét sang phải tim đường. */
  pointAt(s: number, d = 0): Point {
    const n = this.samples.length;
    const u = this.wrap(s) / this.pitch;
    const i = Math.floor(u) % n;
    const a = this.samples[i]!;
    const b = this.samples[(i + 1) % n]!;
    const t = u - Math.floor(u);
    let dy = b.yaw - a.yaw;
    dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
    const yaw = a.yaw + dy * t;
    return { x: a.x + (b.x - a.x) * t - Math.cos(yaw) * d, z: a.z + (b.z - a.z) * t + Math.sin(yaw) * d, y: this.roadY(s), yaw, k: a.k };
  }
  /** Tìm vị trí trên đường gần điểm (x, z), chỉ dò quanh vị trí cũ. */
  locate(x: number, z: number, near: number): { s: number; d: number } {
    const n = this.samples.length;
    const c = Math.round(this.wrap(near) / this.pitch);
    let best = Infinity;
    let bi = 0;
    for (let j = -6; j <= 6; j++) {
      const i = (c + j + n) % n;
      const p = this.samples[i]!;
      const q = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (q < best) {
        best = q;
        bi = i;
      }
    }
    const p = this.samples[bi]!;
    const dx = x - p.x;
    const dz = z - p.z;
    const d = -dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw);
    const t = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
    const s = this.wrap(bi * this.pitch + t / Math.max(0.4, 1 - p.k * d));
    return { s, d: d + (p.k * t * t) / 2 };
  }
}

/** Sân mở, khoác áo đường đua để dùng chung phần lái và phần vẽ. */
class Field extends Track {
  override readonly field = true;
  override wrap(s: number): number {
    return s;
  }
  override along(a: number, b: number): number {
    return a - b;
  }
  override half(): number {
    return HAUL.halfZ;
  }
  override roadY(): number {
    return 0;
  }
  override pointAt(s: number, d = 0): Point {
    return { x: s - HAUL.halfX, y: 0, z: d, yaw: Math.PI / 2, k: 0 };
  }
  override locate(x: number, z: number): { s: number; d: number } {
    return { s: x + HAUL.halfX, d: z };
  }
}

const made = new Map<MapId, Track>();
export function trackOf(id: MapId): Track {
  let t = made.get(id);
  if (!t) made.set(id, (t = isYard(id) ? new Field(id) : new Track(id)));
  return t;
}
