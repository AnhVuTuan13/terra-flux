import type { Hazard } from './maps.ts';
import { HALF_WIDTH, type Placed, type Track } from './track.ts';

/** Xe ở s, d có chạm vật không; đàn vịt và lân kéo dài về phía sau lưng con đầu. */
export function touches(T: Track, h: Placed<Hazard>, q: Spot, s: number, d: number): boolean {
  const deep = h.kind === 'blast' ? h.len! : q.r + 0.7;
  if (Math.abs(T.along(s, q.s)) > deep) return false;
  const off = (d - q.d) * q.side;
  return off < q.r + 0.6 && off > -(h.trail ?? 0) - q.r - 0.6;
}
/** Hố đang sụp ngay dưới vị trí này. */
export function pitAt(T: Track, spots: (Spot | null)[], s: number, d: number): boolean {
  return T.hazards.some((h, i) => {
    const q = spots[i];
    return h.hit === 'fall' && !!q?.hot && Math.abs(T.along(s, q.s)) < h.len! && Math.abs(d - q.d) < q.r;
  });
}

/** Số giả ngẫu nhiên 0..1; máy chủ và máy người chơi phải ra cùng một số. */
export const roll = (a: number, b: number): number => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

export interface Weather {
  /** Pha hiện tại, và số thứ tự chu kỳ. */
  i: number;
  round: number;
  /** Tick đã qua và còn lại trong pha. */
  t: number;
  left: number;
}
export function weatherAt(T: Track, tick: number): Weather {
  const round = Math.floor(tick / T.cycle);
  let t = tick - round * T.cycle;
  let i = 0;
  while (t >= T.def.phases[i]!.sec * 60) t -= T.def.phases[i++]!.sec * 60;
  return { i, round, t, left: T.def.phases[i]!.sec * 60 - t };
}
/** Véc-tơ gió (x, z), mạnh dần rồi yếu dần trong pha có gió. */
export function windAt(T: Track, w: Weather): [number, number] {
  const p = T.def.phases[w.i]!;
  if (!p.wind) return [0, 0];
  const k = Math.min(1, w.t / 60, w.left / 60) * p.wind;
  const a = roll(w.round, 3) * 2 * Math.PI;
  return [Math.sin(a) * k, Math.cos(a) * k];
}

/** Trạng thái một chướng ngại tại một thời điểm. */
export interface Spot {
  s: number;
  d: number;
  r: number;
  /** Đang gây hại. */
  hot: boolean;
  /** blast và cross có đứng chờ: 0..1 trong lúc báo trước. */
  warn: number;
  /** 0..1 tiến độ của lượt này; với blast là tiến độ sau khi nổ. */
  k: number;
  /** Chiều đi ngang, hoặc bên mà sóng đánh tới. */
  side: number;
}
export function spotAt(T: Track, h: Placed<Hazard>, i: number, tick: number): Spot | null {
  const every = h.every * 60;
  const t = tick + (h.shift ?? 0) * 60;
  const n = Math.floor(t / every);
  const q = t - n * every;
  // Lượt nào bắt đầu ngoài pha của nó thì bỏ cả lượt.
  if (h.when && !h.when.includes(weatherAt(T, Math.max(0, tick - q)).i)) return null;
  if (h.kind === 'stand') return { s: h.s, d: h.d!, r: h.r, hot: true, warn: 0, k: 0, side: 1 };
  if (h.kind === 'cross' && h.swing) {
    const a = (q / every) * 2 * Math.PI;
    const d = Math.sin(a) * (HALF_WIDTH + 0.6);
    return { s: h.s, d, r: h.r, hot: true, warn: 0, k: q / every, side: Math.cos(a) < 0 ? -1 : 1 };
  }
  if (h.kind === 'cross') {
    const back = q >= every / 2;
    const rest = (h.wait ?? 0) * 60;
    const go = q - (back ? every / 2 : 0) - rest;
    let k = Math.max(0, go / (every / 2 - rest));
    if (h.beat) {
      // Mỗi tiếng trống một cú nhảy, rồi đứng lắc đầu tới tiếng sau.
      const b = k * h.beat;
      const f = Math.min(1, (b - Math.floor(b)) / 0.45);
      k = (Math.floor(b) + f * f * (3 - 2 * f)) / h.beat;
    }
    const side = back ? -1 : 1;
    // Đi quá mép bên kia thêm một đoạn bằng chiều dài cả đàn.
    const d = side * (k * (2 * HALF_WIDTH + 6.8 + (h.trail ?? 0)) - HALF_WIDTH - 3.4);
    return { s: h.s, d, r: h.r, hot: go > 0 && Math.abs(d - (side * (h.trail ?? 0)) / 2) < HALF_WIDTH + 1 + (h.trail ?? 0) / 2, warn: rest ? Math.min(1, (go + rest) / rest) : 0, k, side };
  }
  if (h.kind === 'roll') {
    const k = (q * h.speed!) / 60 / Math.abs(h.run!);
    if (k >= 1) return null;
    const grow = h.look === 'snow' ? 0.45 + 0.55 * k : 1;
    const side = roll(n, i + 7) < 0.5 ? -1 : 1;
    const s = T.wrap(h.s + h.run! * k);
    const d = Math.sin(k * 5 + roll(n, i) * 6.28) * (T.half(s) - 2.4);
    return { s, d, r: h.r * grow, hot: k > 0.03 && k < 0.97, warn: 0, k, side };
  }
  const warn = h.warn! * 60;
  const live = h.live! * 60;
  if (q >= warn + live) return null;
  const edge = HALF_WIDTH - 0.6 - h.r;
  const side = roll(n, i + 5) < 0.5 ? -1 : 1;
  // Cây đổ từ một bên nên chỉ chắn nửa đường bên đó.
  const lane = h.d ?? (h.look === 'log' ? side * edge : (Math.floor(roll(n, i) * 3) - 1) * edge);
  return { s: h.s, d: lane, r: h.r, hot: q >= warn, warn: Math.min(1, q / warn), k: Math.max(0, (q - warn) / live), side };
}
