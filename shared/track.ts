import { line, MAPS, type Hazard, type MapDef, type MapId, type Seg, type Zone } from './maps.ts';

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
interface Sample {
  x: number;
  z: number;
  yaw: number;
  /** Độ cong, dương là rẽ phải. */
  k: number;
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
  readonly length: number;
  readonly gaps: Gap[] = [];
  readonly anchors: Anchor[] = [];
  readonly crates: Crate[];
  readonly hazards: Placed<Hazard>[];
  readonly zones: Placed<Zone>[];
  /** Tổng thời gian một vòng thời tiết, tính bằng tick. */
  readonly cycle: number;
  private readonly samples: Sample[] = [];
  private readonly pitch: number;

  constructor(id: MapId) {
    const def = MAPS[id];
    this.id = id;
    this.def = def;
    this.segs = close(def.plan);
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
    for (const g of this.gaps) {
      const m = this.pointAt(g.mid);
      this.anchors.push({ x: m.x, y: this.hill(g.mid) + 12, z: m.z, kind: 'sky', from: g.from - 24, to: g.to + 1, r: 0 });
    }
    this.crates = [
      ...def.crates.flatMap((u) => [-5, -2.5, 0, 2.5, 5].map((d) => ({ s: u * L, d, treat: false }))),
      ...(def.treats?.at ?? []).map(([u, d]) => ({ s: u * L, d, treat: true })),
    ];
    this.hazards = def.hazards.map((h) => ({ ...h, s: h.u * L }));
    this.zones = def.zones.map((h) => ({ ...h, s: h.u * L }));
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

const made = new Map<MapId, Track>();
export function trackOf(id: MapId): Track {
  let t = made.get(id);
  if (!t) made.set(id, (t = new Track(id)));
  return t;
}
