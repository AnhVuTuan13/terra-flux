/**
 * Dữ liệu của từng bản đồ: hình vòng đua, độ cao, chướng ngại, lợi thế, thời tiết.
 * Vị trí u là tỉ lệ vòng 0..1, d là mét lệch phải tim đường (đường rộng từ -8 đến 8).
 */
export const MAP_IDS = ['xuan', 'ha', 'thu', 'dong', 'nui', 'bien', 'troi', 'tet', 'ma'] as const;
export type MapId = (typeof MAP_IDS)[number];
/** any: mỗi trận một bản đồ ngẫu nhiên. */
export type MapPick = MapId | 'any';

export interface Seg {
  len: number;
  /** Bán kính cung, 0 là đoạn thẳng. */
  r: number;
  /** Góc quay, dương là rẽ phải (radian). */
  turn: number;
  /** Đoạn thẳng có vực ở giữa. */
  gap?: boolean;
}
const deg = Math.PI / 180;
export const line = (len: number): Seg => ({ len, r: 0, turn: 0 });
const arc = (r: number, a: number): Seg => ({ len: r * Math.abs(a) * deg, r, turn: a * deg });
const gap = (len: number): Seg => ({ len, r: 0, turn: 0, gap: true });

export type Look = 'duck' | 'fist' | 'rock' | 'wave' | 'surge' | 'draft' | 'crab' | 'cloud' | 'bolt' | 'leaf' | 'snow' | 'lion' | 'cracker' | 'ghost' | 'pumpkin';
/**
 * Chướng ngại tự chạy theo đồng hồ của trận, nên máy chủ và máy người chơi luôn thấy như nhau mà không tốn mạng.
 * cross: qua lại ngang đường; roll: lăn dọc đường; blast: báo trước rồi nổ tại chỗ.
 */
export interface Hazard {
  kind: 'cross' | 'roll' | 'blast';
  look: Look;
  u: number;
  /** Bán kính trúng; với blast là nửa bề ngang. */
  r: number;
  /** Chu kỳ, giây. */
  every: number;
  shift?: number;
  /** roll: quãng lăn, âm là lăn ngược chiều đua; speed mét/giây. */
  run?: number;
  speed?: number;
  /** blast: nửa chiều dài, giây báo trước, giây nổ; thiếu d thì mỗi lần nổ một làn. */
  len?: number;
  warn?: number;
  live?: number;
  d?: number;
  /** push: sóng xô ngang; lift: luồng khí nâng xe lên, có lợi. */
  hit: 'spin' | 'push' | 'slow' | 'lift';
  /** push: mét/giây bị xô; lift: mét/giây bay lên. */
  power?: number;
  /** Chỉ có trong những pha thời tiết này. */
  when?: number[];
}
export interface Zone {
  /**
   * pad: phóng nhanh; ice: trơn; mud: lội chậm; bloom: nạp Flux;
   * flow: dòng nước đẩy dọc đường; swirl: dòng xoáy tròn, len là bán kính, wide bằng len.
   */
  kind: 'pad' | 'ice' | 'mud' | 'bloom' | 'flow' | 'swirl';
  u: number;
  d: number;
  /** Nửa dài, nửa rộng. */
  len: number;
  wide: number;
  when?: number[];
}
export interface Phase {
  name: string;
  sec: number;
  /** Lời nhắc khi pha này bắt đầu. */
  note: string;
  grip?: number;
  /** Hệ số nạp Flux khi drift. */
  flux?: number;
  /** Tốc độ gió, m/s; hướng đổi sau mỗi chu kỳ. */
  wind?: number;
}
export interface MapDef {
  name: string;
  /** Hai dòng giới thiệu trong bảng chọn. */
  threat: string;
  boon: string;
  /** Hai đoạn thẳng `null` được tính ra để vòng đua khép kín. */
  plan: (Seg | null)[];
  /** Chiều dài miệng vực. */
  hole?: number;
  hills: [number, number][];
  crates: number[];
  /** Quà riêng của bản đồ: sao, lì xì, kẹo. */
  treats?: { look: 'star' | 'money' | 'candy'; at: [number, number][]; when?: number[] };
  hazards: Hazard[];
  zones: Zone[];
  phases: Phase[];
  gravity?: number;
  /** Xuống dốc nhanh hơn, lên dốc chậm hơn. */
  slope?: number;
  /** Những quãng không có rào. */
  open?: [number, number][];
  /** Đường phao: nhấp nhô, đung đưa theo sóng. */
  float?: [number, number][];
  /** Đảo trôi ngang trong vực: vực thứ mấy, cách mép bao nhiêu mét, nửa dài, nửa rộng, độ trôi, chu kỳ giây. */
  isles?: { gap: number; at: number; len: number; wide: number; sway: number; every: number }[];
  /** Đường tắt trên mây, nối hai điểm của đường chính bằng một cung mềm; bend là độ dài tay cong. */
  cuts?: { from: number; to: number; bend: number; high: number }[];
  /** Bấm tăng tốc đúng vạch trước mép vực thì nhảy xa hơn; bóng bay chỉ móc được khi đang bay. */
  leap?: boolean;
}

const calm: Phase[] = [{ name: '', sec: 60, note: '' }];

export const MAPS: Record<MapId, MapDef> = {
  xuan: {
    name: 'Mùa xuân',
    threat: 'Đàn vịt qua đường, một cái vực',
    boon: 'Chạy qua thảm hoa để nạp Flux',
    plan: [null, arc(58, 32), arc(58, -32), line(52), arc(38, 90), line(46), arc(25, 135), line(34), arc(30, -90), gap(118), arc(36, 90), arc(44, -45), arc(44, 45), null, arc(27, 135), line(42)],
    hole: 27,
    hills: [[0, 0], [0.1, 0], [0.2, 5], [0.32, 7], [0.42, 6], [0.56, 6], [0.64, 2.5], [0.76, 4], [0.88, 0], [1, 0]],
    crates: [0.095, 0.274, 0.469, 0.81],
    hazards: [
      { kind: 'cross', look: 'duck', u: 0.236, r: 1.5, every: 11, hit: 'spin' },
      { kind: 'cross', look: 'duck', u: 0.7, r: 1.5, every: 9, shift: 3, hit: 'spin' },
      { kind: 'cross', look: 'duck', u: 0.86, r: 1.5, every: 12, shift: 6, hit: 'spin' },
    ],
    zones: [
      { kind: 'bloom', u: 0.15, d: -4.5, len: 13, wide: 2.2 },
      { kind: 'bloom', u: 0.38, d: 4.5, len: 9, wide: 2.2 },
      { kind: 'bloom', u: 0.63, d: -4.5, len: 12, wide: 2.2 },
      { kind: 'bloom', u: 0.77, d: 4.5, len: 14, wide: 2.2 },
    ],
    phases: calm,
  },
  ha: {
    name: 'Mùa hạ',
    threat: 'Mưa làm đường trơn, dông thì sét đánh',
    boon: 'Nắng: ô nhựa nóng phóng nhanh. Mưa: drift nạp Flux gấp đôi',
    plan: [null, arc(32, -120), line(44), arc(52, 36), arc(52, -36), line(20), arc(24, -120), line(26), arc(36, -45), line(34), arc(26, 180), line(70), arc(52, -28), arc(52, 28), line(20), arc(24, -120), line(44), arc(26, -90), line(26), arc(30, 90), null, arc(28, -135), line(44)],
    hills: [[0, 0], [0.12, 0], [0.25, 4], [0.38, 1], [0.5, 5], [0.62, 5], [0.75, 1], [0.88, 0], [1, 0]],
    crates: [0.12, 0.4, 0.6, 0.875],
    hazards: [0.075, 0.25, 0.445, 0.565, 0.735, 0.87].map((u, i): Hazard => ({ kind: 'blast', look: 'bolt', u, r: 2.6, len: 3, every: 3.2, shift: i * 0.53, warn: 1.3, live: 0.2, hit: 'spin', when: [2] })),
    zones: [
      { kind: 'pad', u: 0.1, d: -3.6, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.45, d: 3.2, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.58, d: 0, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.73, d: -3.4, len: 5, wide: 1.8, when: [0] },
      { kind: 'mud', u: 0.085, d: 4, len: 6, wide: 2.6, when: [1, 2] },
      { kind: 'mud', u: 0.245, d: -3.5, len: 5, wide: 2.8, when: [1, 2] },
      { kind: 'mud', u: 0.57, d: -4, len: 7, wide: 2.8, when: [1, 2] },
      { kind: 'mud', u: 0.8, d: 3.4, len: 5, wide: 2.8, when: [1, 2] },
    ],
    phases: [
      { name: 'Nắng', sec: 20, note: 'Nắng to: ô nhựa nóng phóng rất nhanh' },
      { name: 'Mưa', sec: 15, note: 'Mưa: đường trơn, drift nạp Flux gấp đôi', grip: 0.5, flux: 2 },
      { name: 'Dông', sec: 13, note: 'Dông: tránh vòng vàng, sét sắp đánh', grip: 0.6, flux: 2 },
    ],
  },
  thu: {
    name: 'Mùa thu',
    threat: 'Gió lạ thổi dạt xe, lốc lá cuốn xe',
    boon: 'Chạy xuôi gió thì nhanh hơn hẳn',
    plan: [null, arc(56, 90), line(58), arc(52, 28), arc(52, -28), line(20), arc(36, 60), line(58), arc(30, 90), line(58), arc(26, 45), line(26), arc(52, 36), arc(52, -36), line(20), arc(24, -150), null, arc(26, 120), line(58), arc(56, 105), line(44)],
    hills: [[0, 0], [0.08, 0], [0.22, 6], [0.36, 3], [0.46, 8], [0.6, 5], [0.72, 7], [0.85, 2], [0.94, 0], [1, 0]],
    crates: [0.09, 0.225, 0.465, 0.72],
    hazards: [
      { kind: 'roll', look: 'leaf', u: 0.27, r: 1.9, every: 8, run: -70, speed: 9, hit: 'spin', when: [1] },
      { kind: 'roll', look: 'leaf', u: 0.49, r: 1.9, every: 7, shift: 2, run: -70, speed: 10, hit: 'spin', when: [1] },
      { kind: 'roll', look: 'leaf', u: 0.77, r: 1.9, every: 7, shift: 4, run: -90, speed: 13, hit: 'spin', when: [1] },
      { kind: 'roll', look: 'leaf', u: 0.87, r: 1.9, every: 8, shift: 1, run: -50, speed: 8, hit: 'spin', when: [1] },
    ],
    zones: [
      { kind: 'bloom', u: 0.37, d: 4.4, len: 11, wide: 2.2 },
      { kind: 'bloom', u: 0.68, d: -4.4, len: 11, wide: 2.2 },
    ],
    phases: [
      { name: 'Lặng gió', sec: 13, note: 'Gió đã lặng' },
      { name: 'Gió lạ', sec: 14, note: 'Gió lạ: xuôi gió thì nhanh, ngang gió thì bị dạt', wind: 3.4 },
    ],
  },
  dong: {
    name: 'Mùa đông',
    threat: 'Cầu tuyết lăn, đường đóng băng, một cái vực',
    boon: 'Trên băng xe lướt nhanh, drift nạp Flux gấp đôi',
    plan: [null, arc(56, -90), line(34), arc(44, -90), line(26), arc(36, 60), line(34), arc(56, 45), null, arc(32, -120), line(70), arc(52, -36), arc(52, 36), line(20), arc(24, -135), gap(126), arc(26, 90), line(44), arc(52, 28), arc(52, -28), line(20), arc(24, -120), line(44)],
    hole: 27,
    hills: [[0, 0], [0.07, 0], [0.2, 9], [0.33, 12], [0.44, 4], [0.54, 8], [0.66, 6], [0.8, 6], [0.93, 0], [1, 0]],
    crates: [0.085, 0.335, 0.53, 0.84],
    hazards: [
      { kind: 'roll', look: 'snow', u: 0.2, r: 2.3, every: 9, run: -95, speed: 13, hit: 'spin' },
      { kind: 'roll', look: 'snow', u: 0.44, r: 2.3, every: 8, shift: 3, run: -90, speed: 13, hit: 'spin' },
      { kind: 'roll', look: 'snow', u: 0.555, r: 2.3, every: 7, shift: 1, run: -60, speed: 11, hit: 'spin' },
      { kind: 'roll', look: 'snow', u: 0.9, r: 2.3, every: 8, shift: 5, run: -70, speed: 12, hit: 'spin' },
    ],
    zones: [
      { kind: 'ice', u: 0.14, d: 0, len: 22, wide: 7.1 },
      { kind: 'ice', u: 0.305, d: 0, len: 15, wide: 7.1 },
      { kind: 'ice', u: 0.42, d: 0, len: 18, wide: 7.1 },
      { kind: 'ice', u: 0.587, d: 0, len: 20, wide: 7.1 },
      { kind: 'ice', u: 0.88, d: 0, len: 18, wide: 7.1 },
    ],
    phases: calm,
  },
  nui: {
    name: 'Đồi núi',
    threat: 'Quái thú đập tay xuống đường, đá lăn, vực sâu',
    boon: 'Dốc cao: đổ dốc nhanh hơn hẳn',
    plan: [null, arc(32, 180), line(70), arc(28, -180), line(26), arc(52, 28), arc(52, -28), line(20), arc(26, 135), line(26), arc(52, -36), arc(52, 36), line(20), arc(32, 180), null, arc(24, -180), line(26), arc(32, 120), gap(126), arc(36, 105), line(44)],
    hole: 27,
    hills: [[0, 0], [0.04, 0], [0.19, 15], [0.3, 7], [0.43, 22], [0.55, 11], [0.66, 21], [0.785, 8], [0.905, 8], [0.968, 0], [1, 0]],
    crates: [0.07, 0.32, 0.51, 0.73],
    hazards: [
      { kind: 'blast', look: 'fist', u: 0.2, r: 4.2, len: 5, every: 5.5, warn: 1.8, live: 0.35, hit: 'spin' },
      { kind: 'blast', look: 'fist', u: 0.638, r: 4.2, len: 5, every: 6, shift: 2, warn: 1.8, live: 0.35, hit: 'spin' },
      { kind: 'roll', look: 'rock', u: 0.43, r: 1.7, every: 7, run: -110, speed: 15, hit: 'spin' },
      { kind: 'roll', look: 'rock', u: 0.79, r: 1.7, every: 8, shift: 4, run: -80, speed: 15, hit: 'spin' },
    ],
    zones: [],
    phases: calm,
    slope: 62,
  },
  bien: {
    name: 'Biển hồ',
    threat: 'Sóng xô ngang, sóng lớn theo đợt, dòng xoáy, đường phao không rào, cầu gãy',
    boon: 'Dòng nước xanh đẩy xe đi tới; lướt mép dòng xoáy thì được văng đi',
    plan: [null, arc(26, -60), line(44), arc(52, -36), arc(52, 36), line(20), arc(56, -90), line(70), arc(52, 28), arc(52, -28), line(20), arc(28, -135), null, arc(28, 180), line(58), arc(32, -150), line(44), arc(56, -45), gap(126), arc(36, -60), line(44)],
    hole: 27,
    hills: [[0, 0], [0.06, 0], [0.16, 3], [0.27, 0], [0.55, 0], [0.64, 3.5], [0.74, 1.5], [0.82, 3], [0.93, 3], [0.968, 0], [1, 0]],
    crates: [0.075, 0.2, 0.4, 0.755],
    hazards: [
      { kind: 'blast', look: 'wave', u: 0.05, r: 8, len: 13, d: 0, every: 7.5, shift: 3, warn: 1.6, live: 1.3, hit: 'push', power: 9 },
      { kind: 'blast', look: 'wave', u: 0.315, r: 8, len: 17, d: 0, every: 6, warn: 1.6, live: 1.3, hit: 'push', power: 9, when: [0] },
      { kind: 'blast', look: 'surge', u: 0.3, r: 8, len: 30, d: 0, every: 6, warn: 2.4, live: 1.8, hit: 'push', power: 14, when: [1] },
      { kind: 'blast', look: 'surge', u: 0.762, r: 8, len: 18, d: 0, every: 6, shift: 3, warn: 2.4, live: 1.8, hit: 'push', power: 14, when: [1] },
      { kind: 'cross', look: 'crab', u: 0.115, r: 1.3, every: 8, hit: 'spin' },
      { kind: 'cross', look: 'crab', u: 0.65, r: 1.3, every: 7, shift: 2, hit: 'spin' },
      { kind: 'cross', look: 'crab', u: 0.785, r: 1.3, every: 9, shift: 5, hit: 'spin' },
    ],
    zones: [
      { kind: 'flow', u: 0.245, d: 4.2, len: 14, wide: 1.9 },
      { kind: 'flow', u: 0.385, d: -4, len: 9, wide: 1.9 },
      { kind: 'flow', u: 0.505, d: 4.6, len: 24, wide: 1.9 },
      { kind: 'flow', u: 0.6, d: 4, len: 13, wide: 1.9 },
      { kind: 'swirl', u: 0.355, d: 3.4, len: 3.6, wide: 3.6 },
      { kind: 'swirl', u: 0.44, d: -3.4, len: 3.6, wide: 3.6 },
      { kind: 'swirl', u: 0.7, d: 3.4, len: 3.6, wide: 3.6 },
      { kind: 'swirl', u: 0.912, d: -3.2, len: 3.6, wide: 3.6 },
    ],
    phases: [
      { name: 'Biển lặng', sec: 18, note: 'Biển lặng: tranh thủ bám dòng nước xanh' },
      { name: 'Sóng lớn', sec: 13, note: 'Sóng lớn tới! Đánh lái ngược hướng mũi tên cam' },
    ],
    float: [[0.474, 0.536]],
    open: [[0.474, 0.536]],
  },
  troi: {
    name: 'Bầu trời',
    threat: 'Hai vực rất rộng phải căn đúng lúc nhảy, nhiều quãng không rào, tối có mây dông',
    boon: 'Luồng khí đưa lên đường tắt trên mây; đảo bay làm bàn đạp. Sáng có cầu vồng, tối có sao',
    plan: [null, arc(30, 90), gap(126), arc(26, 150), line(44), arc(52, -28), arc(52, 28), line(20), arc(24, -180), line(70), arc(32, 150), gap(126), arc(26, 60), null, arc(28, 150), line(44), arc(36, -60), line(44)],
    hole: 50,
    hills: [[0, 0], [0.09, 0], [0.12, 3], [0.24, 3], [0.36, 9], [0.45, 5], [0.565, 10], [0.685, 10], [0.8, 4], [0.92, 0], [1, 0]],
    crates: [0.075, 0.31, 0.49, 0.72],
    treats: { look: 'star', at: [[0.05, -4], [0.05, 4], [0.27, 0], [0.37, -3], [0.46, 3], [0.47, -3], [0.54, 0], [0.7, 4], [0.745, -4], [0.8, 0], [0.87, 3], [0.91, -3]], when: [1] },
    hazards: [
      { kind: 'blast', look: 'draft', u: 0.191, r: 3.4, len: 7, d: 0, every: 4, warn: 1.8, live: 2, hit: 'lift', power: 8 },
      { kind: 'blast', look: 'draft', u: 0.462, r: 2.6, len: 3, d: 0, every: 4.4, shift: 1, warn: 2.2, live: 2, hit: 'lift', power: 10.5 },
      { kind: 'blast', look: 'draft', u: 0.789, r: 2.6, len: 3, d: 0, every: 4.4, shift: 3, warn: 2.2, live: 2, hit: 'lift', power: 10.5 },
      { kind: 'cross', look: 'cloud', u: 0.355, r: 2.3, every: 9, hit: 'slow', when: [1] },
      { kind: 'cross', look: 'cloud', u: 0.678, r: 2.3, every: 8, shift: 2, hit: 'slow', when: [1] },
      { kind: 'cross', look: 'cloud', u: 0.745, r: 2.3, every: 10, shift: 4, hit: 'slow', when: [1] },
    ],
    zones: [
      { kind: 'pad', u: 0.055, d: 0, len: 6, wide: 2, when: [0] },
      { kind: 'pad', u: 0.305, d: 0, len: 6, wide: 2, when: [0] },
      { kind: 'pad', u: 0.44, d: 0, len: 6, wide: 2, when: [0] },
      { kind: 'pad', u: 0.76, d: 0, len: 6, wide: 2, when: [0] },
    ],
    phases: [
      { name: 'Ban ngày', sec: 24, note: 'Trời sáng: cầu vồng phóng nhanh đã hiện' },
      { name: 'Ban đêm', sec: 22, note: 'Trời tối: nhặt sao nạp Flux, tránh mây dông' },
    ],
    gravity: 0.62,
    leap: true,
    isles: [{ gap: 1, at: 32, len: 8, wide: 3.4, sway: 4.2, every: 5 }],
    cuts: [
      { from: 0.4845, to: 0.592, bend: 35, high: 2.8 },
      { from: 0.8115, to: 0.919, bend: 35, high: 2.8 },
    ],
    open: [[0.292, 0.324], [0.45, 0.502], [0.73, 0.82]],
  },
  tet: {
    name: 'Tết Nguyên Đán',
    threat: 'Dây pháo nổ trên đường, múa lân đi ngang',
    boon: 'Lì xì khắp đường: Flux và phóng nhanh',
    plan: [null, arc(30, 90), line(26), arc(44, 90), line(34), arc(52, 28), arc(52, -28), line(20), arc(36, -90), line(34), arc(52, -28), arc(52, 28), line(20), arc(26, 135), line(70), arc(52, 28), arc(52, -28), line(20), arc(36, 60), null, arc(36, 75), line(44)],
    hills: [[0, 0], [0.14, 0], [0.3, 4], [0.42, 1], [0.55, 5], [0.7, 3], [0.82, 0], [1, 0]],
    crates: [0.09, 0.34, 0.505, 0.69],
    treats: { look: 'money', at: [[0.14, -5], [0.14, 0], [0.14, 5], [0.24, 2], [0.29, 4], [0.37, -3], [0.41, 3], [0.46, -4], [0.565, 0], [0.62, 4], [0.66, -4], [0.76, 3], [0.81, 0], [0.85, -5], [0.85, 5], [0.93, 3]] },
    hazards: [
      { kind: 'blast', look: 'cracker', u: 0.115, r: 2.7, len: 11, every: 5, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'blast', look: 'cracker', u: 0.4, r: 2.7, len: 9, every: 5.5, shift: 2, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'blast', look: 'cracker', u: 0.71, r: 2.7, len: 9, every: 5, shift: 3, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.245, r: 2.1, every: 12, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.58, r: 2.1, every: 11, shift: 4, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.88, r: 2.1, every: 13, shift: 7, hit: 'spin' },
    ],
    zones: [],
    phases: calm,
  },
  ma: {
    name: 'Halloween',
    threat: 'Ma bay ngang trong sương, bí ngô lăn, một cái vực',
    boon: 'Kẹo hay ghẹo: phần lớn được phóng nhanh, đôi khi bị chậm',
    plan: [null, arc(26, 90), line(58), arc(52, 36), arc(52, -36), line(20), arc(32, 150), null, arc(26, -180), line(44), arc(28, 150), gap(126), arc(26, 90), line(26), arc(52, -36), arc(52, 36), line(20), arc(26, 60), line(44)],
    hole: 27,
    hills: [[0, 0], [0.12, 0], [0.24, 7], [0.36, 4], [0.48, 9], [0.6, 6], [0.8, 6], [0.93, 0], [1, 0]],
    crates: [0.11, 0.32, 0.47, 0.81],
    treats: { look: 'candy', at: [[0.07, -4], [0.07, 4], [0.215, 0], [0.24, -4], [0.29, 4], [0.38, 0], [0.43, -4], [0.45, 4], [0.52, 0], [0.585, 3], [0.64, -3], [0.83, 4], [0.87, -3], [0.94, 0]] },
    hazards: [
      { kind: 'cross', look: 'ghost', u: 0.145, r: 1.6, every: 6, hit: 'spin' },
      { kind: 'cross', look: 'ghost', u: 0.34, r: 1.6, every: 5.5, shift: 2, hit: 'spin' },
      { kind: 'cross', look: 'ghost', u: 0.575, r: 1.6, every: 5, shift: 1, hit: 'spin' },
      { kind: 'cross', look: 'ghost', u: 0.915, r: 1.6, every: 6, shift: 3, hit: 'spin' },
      { kind: 'roll', look: 'pumpkin', u: 0.265, r: 1.6, every: 6.5, run: -60, speed: 12, hit: 'spin' },
      { kind: 'roll', look: 'pumpkin', u: 0.485, r: 1.6, every: 7, shift: 3, run: -75, speed: 13, hit: 'spin' },
    ],
    zones: [],
    phases: calm,
  },
};
