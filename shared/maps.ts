/**
 * Dữ liệu của từng bản đồ: hình vòng đua, độ cao, chướng ngại, lợi thế, thời tiết.
 * Vị trí u là tỉ lệ vòng 0..1, d là mét lệch phải tim đường (đường rộng từ -8 đến 8).
 */
export const MAP_IDS = ['xuan', 'ha', 'thu', 'dong', 'nui', 'bien', 'troi', 'rung', 'cat', 'tet', 'ma', 'pho', 'dao'] as const;
/** Bản đồ đua, chọn được trong bảng. */
export type RaceMap = (typeof MAP_IDS)[number];
/** Sân mở của Tranh hàng, không phải đường đua nên không nằm trong MAP_IDS. Hình sân ở YARDS trong haul.ts. */
export const YARD_IDS = ['san', 'cang'] as const;
export type YardId = (typeof YARD_IDS)[number];
export type YardPick = YardId | 'any';
export const isYard = (m: unknown): m is YardId => YARD_IDS.includes(m as YardId);
export type MapId = RaceMap | YardId;
/** any: mỗi trận một bản đồ ngẫu nhiên. */
export type MapPick = RaceMap | 'any';
/** Ba nhóm trong bảng chọn bản đồ. */
export const MAP_GROUPS: { name: string; note: string; maps: RaceMap[] }[] = [
  { name: 'Bốn mùa', note: 'Thời tiết đổi liên tục', maps: ['xuan', 'ha', 'thu', 'dong'] },
  { name: 'Địa hình', note: 'Thử tay lái', maps: ['nui', 'bien', 'troi', 'rung', 'cat'] },
  { name: 'Lễ hội và tương lai', note: 'Nhiều bất ngờ', maps: ['tet', 'ma', 'pho', 'dao'] },
];

export interface Seg {
  len: number;
  /** Bán kính cung, 0 là đoạn thẳng. */
  r: number;
  /** Góc quay, dương là rẽ phải (radian). */
  turn: number;
  /** Đoạn thẳng có vực ở giữa. */
  gap?: boolean;
  /** Đoạn thẳng lật nghiêng dần chừng này (radian), dương là nghiêng sang phải; cộng dồn cả vòng phải tròn 360 độ. */
  roll?: number;
}
const deg = Math.PI / 180;
export const line = (len: number): Seg => ({ len, r: 0, turn: 0 });
const arc = (r: number, a: number): Seg => ({ len: r * Math.abs(a) * deg, r, turn: a * deg });
/** Đoạn thẳng lật dần mặt đường đi a độ. */
const roll = (len: number, a: number): Seg => ({ ...line(len), roll: a * deg });
const gap = (len: number): Seg => ({ len, r: 0, turn: 0, gap: true });

export type Look = 'duck' | 'fist' | 'rock' | 'wave' | 'surge' | 'draft' | 'crab' | 'cloud' | 'bolt' | 'leaf' | 'snow' | 'lion' | 'cracker' | 'ghost' | 'pumpkin' | 'crack' | 'sink' | 'laser' | 'gate' | 'vine' | 'log' | 'cactus' | 'meteor' | 'pylon' | 'pulse';
/**
 * Chướng ngại tự chạy theo đồng hồ của trận, nên máy chủ và máy người chơi luôn thấy như nhau mà không tốn mạng.
 * cross: qua lại ngang đường; roll: lăn dọc đường; blast: báo trước rồi nổ tại chỗ; stand: đứng yên.
 */
export interface Hazard {
  kind: 'cross' | 'roll' | 'blast' | 'stand';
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
  /** cross: số giây đứng chờ bên lề, biển báo nhấp nháy, rồi mới sang đường. */
  wait?: number;
  /** cross: cả đàn dài chừng này mét, con sau nối con trước. */
  trail?: number;
  /** cross: đi theo nhịp trống, mỗi lượt sang đường chừng này bước. */
  beat?: number;
  /** cross: đung đưa như quả lắc. */
  swing?: boolean;
  /** Xe bay cao hơn chừng này mét là qua được; thiếu thì là 2. */
  high?: number;
  /** push: sóng xô ngang; lift: luồng khí nâng xe lên, có lợi; fall: mặt đường sụp thành hố. */
  hit: 'spin' | 'push' | 'slow' | 'lift' | 'fall';
  /** push: mét/giây bị xô; lift: mét/giây bay lên. */
  power?: number;
  /** Chỉ có trong những pha thời tiết này. */
  when?: number[];
}
export interface Zone {
  /**
   * pad: phóng nhanh; ice: trơn; mud: lội chậm; bloom: nạp Flux;
   * flow: đẩy dọc đường, way -1 là đẩy ngược; swirl: dòng xoáy tròn, len là bán kính, wide bằng len;
   * pool: vũng nước lớn, bánh xe trượt; slick: lá khô trơn; haunt: đường ma ám, xe bị kéo qua kéo lại;
   * bounce: nấm bật xe lên.
   */
  kind: 'pad' | 'ice' | 'mud' | 'bloom' | 'flow' | 'swirl' | 'pool' | 'slick' | 'haunt' | 'bounce';
  way?: -1;
  look?: 'web' | 'oasis' | 'neon' | 'sand';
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
  treats?: { look: 'star' | 'money' | 'candy' | 'crystal'; at: [number, number][]; when?: number[] };
  hazards: Hazard[];
  zones: Zone[];
  phases: Phase[];
  gravity?: number;
  /** Quãng trọng lực thấp: hệ số nhân thêm vào trọng lực. */
  low?: { at: [number, number]; pull: number };
  /** Xuống dốc nhanh hơn, lên dốc chậm hơn. */
  slope?: number;
  /** Những quãng không có rào. */
  open?: [number, number][];
  /** Cầu: bob là độ nhấp nhô (mét), sway là sức đung đưa ngang (0..1). */
  bridges?: { at: [number, number]; look: 'pontoon' | 'wood' | 'rope' | 'ice'; bob: number; sway: number }[];
  /** Quãng đường hẹp, wide là nửa bề ngang. */
  narrow?: { at: [number, number]; wide: number }[];
  /** Cổng dựng ngang đường, chỉ để trang trí. */
  gates?: number[];
  /** Đảo trôi ngang trong vực: vực thứ mấy, cách mép bao nhiêu mét, nửa dài, nửa rộng, độ trôi, chu kỳ giây. */
  isles?: { gap: number; at: number; len: number; wide: number; sway: number; every: number }[];
  /**
   * Đường tắt nối hai điểm của đường chính bằng một cung mềm; bend là độ dài tay cong, top là tốc độ giữ được.
   * Có side thì là nhánh rẽ trên mặt đất, tách và nhập ở mép bên đó, có rào; không có thì là đường mây.
   */
  cuts?: { from: number; to: number; bend: number; high: number; side?: -1 | 1; top?: number }[];
  /** Bấm tăng tốc đúng vạch trước mép vực thì nhảy xa hơn; bóng bay chỉ móc được khi đang bay. */
  leap?: boolean;
}

const calm: Phase[] = [{ name: '', sec: 60, note: '' }];

export const MAPS: Record<MapId, MapDef> = {
  san: {
    name: 'Sân kho hàng',
    threat: 'Hàng ở giữa sân, đối phương lao vào là rơi',
    boon: 'Sân rộng, chạy hướng nào cũng được',
    plan: [line(220)],
    hills: [[0, 0], [1, 0]],
    crates: [],
    hazards: [],
    zones: [],
    phases: calm,
  },
  cang: {
    name: 'Cảng Container',
    threat: 'Ba lối giữa các dãy container, dễ bị chặn đầu',
    boon: 'Nhiều đường về kho, vòng ra sau container để cắt đuôi',
    plan: [line(220)],
    hills: [[0, 0], [1, 0]],
    crates: [],
    hazards: [],
    zones: [],
    phases: calm,
  },
  xuan: {
    name: 'Mùa xuân',
    threat: 'Đàn vịt qua đường, cầu gỗ nhỏ, cánh hoa bay che mắt, một cái vực',
    boon: 'Chạy qua thảm hoa để nạp Flux',
    plan: [null, arc(58, 32), arc(58, -32), line(52), arc(38, 90), line(46), arc(25, 135), line(34), arc(30, -90), gap(118), arc(36, 90), arc(44, -45), arc(44, 45), null, arc(27, 135), line(42)],
    hole: 27,
    hills: [[0, 0], [0.1, 0], [0.2, 5], [0.32, 7], [0.42, 6], [0.56, 6], [0.64, 2.5], [0.76, 4], [0.88, 0], [1, 0]],
    crates: [0.095, 0.274, 0.469, 0.85],
    hazards: [
      { kind: 'cross', look: 'duck', u: 0.236, r: 1.3, every: 14, wait: 2, trail: 4.6, hit: 'spin' },
      { kind: 'cross', look: 'duck', u: 0.7, r: 1.3, every: 12, shift: 3, wait: 2, trail: 4.6, hit: 'spin' },
      { kind: 'cross', look: 'duck', u: 0.888, r: 1.3, every: 14, shift: 6, wait: 2, trail: 4.6, hit: 'spin' },
    ],
    zones: [
      { kind: 'bloom', u: 0.15, d: -4.5, len: 13, wide: 2.2 },
      { kind: 'bloom', u: 0.38, d: 4.5, len: 9, wide: 2.2 },
      { kind: 'bloom', u: 0.63, d: -4.5, len: 12, wide: 2.2 },
      { kind: 'bloom', u: 0.765, d: 4.5, len: 12, wide: 2.2 },
    ],
    phases: [
      { name: 'Trời trong', sec: 17, note: 'Trời trong: nhìn rõ đường' },
      { name: 'Mưa cánh hoa', sec: 11, note: 'Mưa cánh hoa: hơi khó nhìn, để ý biển báo vịt' },
    ],
    bridges: [{ at: [0.794, 0.832], look: 'wood', bob: 0, sway: 0 }],
    narrow: [{ at: [0.786, 0.84], wide: 4.8 }],
  },
  ha: {
    name: 'Mùa hạ',
    threat: 'Mưa làm đường trơn, vũng nước lớn làm trượt bánh, dông thì sét đánh',
    boon: 'Nắng: ô nhựa nóng phóng nhanh. Mưa: drift nạp Flux gấp đôi',
    plan: [null, arc(32, -120), line(44), arc(52, 36), arc(52, -36), line(20), arc(24, -120), line(26), arc(36, -45), line(34), arc(26, 180), line(70), arc(52, -28), arc(52, 28), line(20), arc(24, -120), line(44), arc(26, -90), line(26), arc(30, 90), null, arc(28, -135), line(44)],
    hills: [[0, 0], [0.12, 0], [0.25, 4], [0.38, 1], [0.5, 5], [0.62, 5], [0.75, 1], [0.88, 0], [1, 0]],
    crates: [0.12, 0.4, 0.6, 0.875],
    hazards: [0.075, 0.25, 0.445, 0.565, 0.735, 0.87].map((u, i): Hazard => ({ kind: 'blast', look: 'bolt', u, r: 2.6, len: 3, every: 3.2, shift: i * 0.53, warn: 1.6, live: 0.2, hit: 'spin', when: [2] })),
    zones: [
      { kind: 'pad', u: 0.1, d: -3.6, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.45, d: 3.2, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.58, d: 0, len: 5, wide: 1.8, when: [0] },
      { kind: 'pad', u: 0.73, d: -3.4, len: 5, wide: 1.8, when: [0] },
      { kind: 'pool', u: 0.085, d: 3.4, len: 9, wide: 3.6, when: [1, 2] },
      { kind: 'pool', u: 0.245, d: -3.2, len: 8, wide: 3.6, when: [1, 2] },
      { kind: 'pool', u: 0.57, d: -3.4, len: 10, wide: 3.6, when: [1, 2] },
      { kind: 'pool', u: 0.8, d: 3.2, len: 8, wide: 3.6, when: [1, 2] },
    ],
    phases: [
      { name: 'Nắng', sec: 20, note: 'Nắng to: ô nhựa nóng phóng rất nhanh' },
      { name: 'Mưa', sec: 15, note: 'Mưa: đường trơn, drift nạp Flux gấp đôi', grip: 0.5, flux: 2 },
      { name: 'Dông', sec: 13, note: 'Dông: tránh vòng vàng, sét sắp đánh', grip: 0.6, flux: 2 },
    ],
  },
  thu: {
    name: 'Mùa thu',
    threat: 'Gió lạ thổi dạt xe, lốc lá cuốn xe, lá khô phủ đường rất trơn',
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
      { kind: 'slick', u: 0.165, d: 0, len: 15, wide: 5.4 },
      { kind: 'slick', u: 0.425, d: -1.5, len: 12, wide: 5 },
      { kind: 'slick', u: 0.632, d: 1, len: 11, wide: 5 },
      { kind: 'slick', u: 0.91, d: 0, len: 15, wide: 5.4 },
    ],
    phases: [
      { name: 'Lặng gió', sec: 13, note: 'Gió đã lặng' },
      { name: 'Gió lạ', sec: 14, note: 'Gió lạ: vệt gió xanh là xuôi, đỏ là ngược', wind: 3.4 },
    ],
  },
  dong: {
    name: 'Mùa đông',
    threat: 'Cầu tuyết lăn, cầu băng nứt vỡ, đường tuyết hẹp, một cái vực',
    boon: 'Trên băng xe lướt nhanh, phải drift mới ôm được cua; drift nạp Flux gấp đôi',
    plan: [null, arc(56, -90), line(34), arc(44, -90), line(26), arc(36, 60), line(34), arc(56, 45), null, arc(32, -120), line(70), arc(52, -36), arc(52, 36), line(20), arc(24, -135), gap(126), arc(26, 90), line(44), arc(52, 28), arc(52, -28), line(20), arc(24, -120), line(44)],
    hole: 27,
    hills: [[0, 0], [0.07, 0], [0.2, 9], [0.33, 12], [0.44, 4], [0.54, 8], [0.66, 6], [0.8, 6], [0.93, 0], [1, 0]],
    crates: [0.085, 0.335, 0.47, 0.805],
    hazards: [
      { kind: 'roll', look: 'snow', u: 0.2, r: 2.3, every: 9, run: -95, speed: 13, hit: 'spin' },
      { kind: 'roll', look: 'snow', u: 0.44, r: 2.3, every: 8, shift: 3, run: -90, speed: 13, hit: 'spin' },
      { kind: 'roll', look: 'snow', u: 0.665, r: 2.3, every: 7, shift: 1, run: -60, speed: 11, hit: 'spin' },
      { kind: 'blast', look: 'crack', u: 0.514, r: 3, len: 4.6, every: 6, warn: 2, live: 2.2, hit: 'fall' },
      { kind: 'blast', look: 'crack', u: 0.529, r: 3, len: 4.6, every: 6, shift: 2.2, warn: 2, live: 2.2, hit: 'fall' },
      { kind: 'blast', look: 'crack', u: 0.544, r: 3, len: 4.6, every: 6, shift: 4.1, warn: 2, live: 2.2, hit: 'fall' },
    ],
    zones: [
      { kind: 'ice', u: 0.14, d: 0, len: 22, wide: 7.1 },
      { kind: 'ice', u: 0.305, d: 0, len: 15, wide: 7.1 },
      { kind: 'ice', u: 0.42, d: 0, len: 18, wide: 7.1 },
      { kind: 'ice', u: 0.587, d: 0, len: 20, wide: 7.1 },
      { kind: 'ice', u: 0.932, d: 0, len: 16, wide: 7.1 },
    ],
    phases: calm,
    bridges: [{ at: [0.505, 0.553], look: 'ice', bob: 0, sway: 0 }],
    narrow: [{ at: [0.828, 0.905], wide: 4.9 }],
  },
  nui: {
    name: 'Đồi núi',
    threat: 'Quái thú đập tay xuống đường, đá lăn, cầu treo đung đưa, dốc đứng, vực sâu',
    boon: 'Đổ dốc nhanh hơn hẳn; nhánh đường đất bên phải ngắn hơn nhưng chậm',
    plan: [null, arc(32, 180), line(70), arc(28, -180), line(26), arc(52, 28), arc(52, -28), line(20), arc(26, 135), line(26), arc(52, -36), arc(52, 36), line(20), arc(32, 180), null, arc(24, -180), line(26), arc(32, 120), gap(126), arc(36, 105), line(44)],
    hole: 27,
    hills: [[0, 0], [0.04, 0], [0.168, 14], [0.232, 14], [0.3, 7], [0.43, 22], [0.55, 11], [0.66, 21], [0.785, 8], [0.905, 8], [0.968, 0], [1, 0]],
    crates: [0.07, 0.32, 0.51, 0.73],
    hazards: [
      { kind: 'blast', look: 'fist', u: 0.533, r: 4.2, len: 5, every: 5.5, warn: 1.8, live: 0.35, hit: 'spin' },
      { kind: 'blast', look: 'fist', u: 0.638, r: 4.2, len: 5, every: 6, shift: 2, warn: 1.8, live: 0.35, hit: 'spin' },
      { kind: 'roll', look: 'rock', u: 0.43, r: 1.7, every: 7, run: -110, speed: 15, hit: 'spin' },
      { kind: 'roll', look: 'rock', u: 0.79, r: 1.7, every: 8, shift: 4, run: -80, speed: 15, hit: 'spin' },
    ],
    zones: [],
    phases: calm,
    slope: 62,
    bridges: [{ at: [0.178, 0.224], look: 'rope', bob: 0.2, sway: 0.7 }],
    narrow: [{ at: [0.17, 0.232], wide: 5 }],
    cuts: [{ from: 0.35, to: 0.49, bend: 25, high: 1.5, side: 1, top: 23 }],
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
    bridges: [{ at: [0.474, 0.536], look: 'pontoon', bob: 0.3, sway: 1 }],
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
    threat: 'Dây pháo nổ trên đường, múa lân nhảy ngang theo nhịp trống',
    boon: 'Lì xì khắp đường: Flux nhiều ít tùy vận may, kèm phóng nhanh',
    plan: [null, arc(30, 90), line(26), arc(44, 90), line(34), arc(52, 28), arc(52, -28), line(20), arc(36, -90), line(34), arc(52, -28), arc(52, 28), line(20), arc(26, 135), line(70), arc(52, 28), arc(52, -28), line(20), arc(36, 60), null, arc(36, 75), line(44)],
    hills: [[0, 0], [0.14, 0], [0.3, 4], [0.42, 1], [0.55, 5], [0.7, 3], [0.82, 0], [1, 0]],
    crates: [0.09, 0.34, 0.505, 0.69],
    treats: { look: 'money', at: [[0.14, -5], [0.14, 0], [0.14, 5], [0.24, 2], [0.29, 4], [0.37, -3], [0.41, 3], [0.46, -4], [0.565, 0], [0.62, 4], [0.66, -4], [0.76, 3], [0.81, 0], [0.85, -5], [0.85, 5], [0.93, 3]] },
    hazards: [
      { kind: 'blast', look: 'cracker', u: 0.115, r: 2.7, len: 11, every: 5, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'blast', look: 'cracker', u: 0.4, r: 2.7, len: 9, every: 5.5, shift: 2, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'blast', look: 'cracker', u: 0.71, r: 2.7, len: 9, every: 5, shift: 3, warn: 1.5, live: 1, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.245, r: 1.8, every: 13, wait: 1.5, trail: 3, beat: 7, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.58, r: 1.8, every: 12, shift: 4, wait: 1.5, trail: 3, beat: 7, hit: 'spin' },
      { kind: 'cross', look: 'lion', u: 0.88, r: 1.8, every: 14, shift: 7, wait: 1.5, trail: 3, beat: 7, hit: 'spin' },
    ],
    zones: [],
    phases: calm,
    gates: [0.06, 0.345, 0.505, 0.69, 0.86],
  },
  ma: {
    name: 'Halloween',
    threat: 'Ma bay ngang trong sương, bí ngô lăn, đường ma ám kéo xe, mạng nhện, một cái vực',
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
    zones: [
      { kind: 'haunt', u: 0.288, d: 0, len: 27, wide: 8 },
      { kind: 'haunt', u: 0.884, d: 0, len: 28, wide: 8 },
      { kind: 'mud', look: 'web', u: 0.18, d: 4.2, len: 4, wide: 3.4 },
      { kind: 'mud', look: 'web', u: 0.4, d: -4.2, len: 4, wide: 3.4 },
      { kind: 'mud', look: 'web', u: 0.625, d: 4.2, len: 4, wide: 3.4 },
    ],
    phases: calm,
  },
  rung: {
    name: 'Rừng nhiệt đới',
    threat: 'Dây leo quật ngang, cây đổ chắn đường, bùn lầy',
    boon: 'Nấm bật nhảy qua mọi thứ; hai đường đất tắt xuyên rừng',
    plan: [null, arc(32, -120), line(58), arc(56, 90), line(34), arc(36, 45), line(58), arc(24, -135), null, arc(44, -90), line(70), arc(52, -28), arc(52, 28), line(20), arc(36, -90), line(34), arc(30, 90), line(26), arc(52, 28), arc(52, -28), line(20), arc(32, -150), line(44)],
    hills: [[0, 0], [0.09, 0], [0.22, 5], [0.34, 2], [0.48, 4], [0.6, 8], [0.72, 4], [0.86, 5], [0.95, 0], [1, 0]],
    crates: [0.062, 0.235, 0.5, 0.692],
    hazards: [
      { kind: 'cross', look: 'vine', u: 0.16, r: 1.1, every: 3.6, swing: true, hit: 'spin' },
      { kind: 'cross', look: 'vine', u: 0.312, r: 1.1, every: 3.2, shift: 1, swing: true, hit: 'spin' },
      { kind: 'cross', look: 'vine', u: 0.561, r: 1.1, every: 3.4, shift: 2, swing: true, hit: 'spin' },
      { kind: 'cross', look: 'vine', u: 0.76, r: 1.1, every: 3.2, shift: 0.5, swing: true, hit: 'spin' },
      { kind: 'blast', look: 'log', u: 0.205, r: 4.1, len: 1, every: 8, warn: 1.8, live: 2.6, high: 1, hit: 'spin' },
      { kind: 'blast', look: 'log', u: 0.592, r: 4.1, len: 1, every: 7, shift: 3, warn: 1.8, live: 2.6, high: 1, hit: 'spin' },
      { kind: 'blast', look: 'log', u: 0.815, r: 4.1, len: 1, every: 8, shift: 5, warn: 1.8, live: 2.6, high: 1, hit: 'spin' },
    ],
    zones: [
      { kind: 'mud', u: 0.285, d: 3.6, len: 9, wide: 3.4 },
      { kind: 'mud', u: 0.4, d: 3.4, len: 11, wide: 3.6 },
      { kind: 'mud', u: 0.54, d: -3.4, len: 11, wide: 3.6 },
      { kind: 'mud', u: 0.855, d: -3.4, len: 10, wide: 3.6 },
      { kind: 'bounce', u: 0.269, d: 3.6, len: 1.9, wide: 1.9 },
      { kind: 'bounce', u: 0.523, d: -3.6, len: 1.9, wide: 1.9 },
      { kind: 'bounce', u: 0.578, d: 0, len: 1.9, wide: 1.9 },
      { kind: 'bounce', u: 0.84, d: -3.6, len: 1.9, wide: 1.9 },
    ],
    phases: calm,
    cuts: [
      { from: 0.35, to: 0.47, bend: 25, high: 0.6, side: -1, top: 24 },
      { from: 0.71, to: 0.89, bend: 25, high: 1.2, side: 1, top: 25 },
    ],
  },
  cat: {
    name: 'Sa mạc',
    threat: 'Bão cát mù mịt, xương rồng giữa đường, cồn cát sụt thành hố',
    boon: 'Trượt dốc cát rất nhanh; ốc đảo nạp Flux',
    plan: [null, arc(36, 90), line(44), arc(52, -36), arc(52, 36), line(20), arc(44, 90), line(58), arc(52, -28), arc(52, 28), line(20), arc(26, 120), line(26), arc(32, -180), null, arc(26, 150), line(70), arc(52, 28), arc(52, -28), line(20), arc(26, 90), line(44)],
    hills: [[0, 0], [0.07, 0], [0.19, 9], [0.29, 1], [0.38, 3], [0.51, 12], [0.61, 3], [0.68, 5], [0.79, 11], [0.89, 1], [0.96, 0], [1, 0]],
    crates: [0.075, 0.31, 0.5, 0.75],
    hazards: [
      { kind: 'stand', look: 'cactus', u: 0.115, r: 0.8, every: 1, d: -3.6, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.13, r: 0.8, every: 1, d: 3.8, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.228, r: 0.8, every: 1, d: 4.2, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.415, r: 0.8, every: 1, d: -4, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.43, r: 0.8, every: 1, d: 4.2, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.572, r: 0.8, every: 1, d: -4.6, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.808, r: 0.8, every: 1, d: -4.6, hit: 'spin' },
      { kind: 'stand', look: 'cactus', u: 0.9, r: 0.8, every: 1, d: 3.8, hit: 'spin' },
      { kind: 'blast', look: 'sink', u: 0.15, r: 3, len: 5, every: 7, warn: 2, live: 2.6, hit: 'fall' },
      { kind: 'blast', look: 'sink', u: 0.345, r: 3, len: 5, every: 6.5, shift: 2, warn: 2, live: 2.6, hit: 'fall' },
      { kind: 'blast', look: 'sink', u: 0.465, r: 3, len: 5, every: 7, shift: 4, warn: 2, live: 2.6, hit: 'fall' },
      { kind: 'blast', look: 'sink', u: 0.71, r: 3, len: 5, every: 6, shift: 1, warn: 2, live: 2.6, hit: 'fall' },
    ],
    zones: [
      { kind: 'flow', look: 'sand', u: 0.248, d: -3.6, len: 16, wide: 2.4 },
      { kind: 'flow', look: 'sand', u: 0.55, d: 4, len: 15, wide: 2.4 },
      { kind: 'flow', look: 'sand', u: 0.835, d: 3.4, len: 18, wide: 2.4 },
      { kind: 'bloom', look: 'oasis', u: 0.38, d: 4.4, len: 11, wide: 2.4 },
      { kind: 'bloom', look: 'oasis', u: 0.635, d: -4.4, len: 12, wide: 2.4 },
    ],
    phases: [
      { name: 'Trời quang', sec: 18, note: 'Trời quang: nhớ chỗ xương rồng trước khi bão tới' },
      { name: 'Bão cát', sec: 12, note: 'Bão cát! Nhìn bản đồ nhỏ, bám giữa đường', wind: 2.2 },
    ],
    slope: 46,
  },
  pho: {
    name: 'Thành phố tương lai',
    threat: 'Tia laser quét ngang, cửa chắn tự động, băng chuyền đổi hướng',
    boon: 'Đường năng lượng nạp Flux, bệ phóng tốc độ',
    plan: [null, arc(24, 120), line(58), arc(56, -45), line(44), arc(30, 45), line(34), arc(52, 28), arc(52, -28), line(20), arc(26, 90), line(34), arc(36, 60), line(70), arc(30, 60), null, arc(26, -135), line(44), arc(52, -28), arc(52, 28), line(20), arc(28, 165), line(44)],
    hills: [[0, 0], [0.15, 0], [0.28, 6], [0.42, 6], [0.52, 2], [0.62, 2], [0.72, 7], [0.85, 3], [0.94, 0], [1, 0]],
    crates: [0.065, 0.285, 0.485, 0.735],
    hazards: [
      { kind: 'cross', look: 'laser', u: 0.135, r: 0.35, every: 5, hit: 'spin' },
      { kind: 'cross', look: 'laser', u: 0.33, r: 0.35, every: 4.6, shift: 2, hit: 'spin' },
      { kind: 'cross', look: 'laser', u: 0.588, r: 0.35, every: 4.4, shift: 1, hit: 'spin' },
      { kind: 'cross', look: 'laser', u: 0.79, r: 0.35, every: 4.6, shift: 3, hit: 'spin' },
      { kind: 'blast', look: 'gate', u: 0.238, r: 2.5, len: 0.9, every: 4.2, warn: 1.6, live: 1.6, hit: 'spin' },
      { kind: 'blast', look: 'gate', u: 0.39, r: 2.5, len: 0.9, every: 4, shift: 1.3, warn: 1.6, live: 1.6, hit: 'spin' },
      { kind: 'blast', look: 'gate', u: 0.523, r: 2.5, len: 0.9, every: 4.4, shift: 2.4, warn: 1.6, live: 1.6, hit: 'spin' },
      { kind: 'blast', look: 'gate', u: 0.692, r: 2.5, len: 0.9, every: 4, shift: 0.6, warn: 1.6, live: 1.6, hit: 'spin' },
    ],
    zones: [
      ...[[0.103, 16], [0.62, 15], [0.85, 16]].flatMap(([u, len]): Zone[] => [
        { kind: 'flow', look: 'neon', u: u!, d: -3.9, len: len!, wide: 3, when: [0] },
        { kind: 'flow', look: 'neon', u: u!, d: 3.9, len: len!, wide: 3, way: -1, when: [0] },
        { kind: 'flow', look: 'neon', u: u!, d: -3.9, len: len!, wide: 3, way: -1, when: [1] },
        { kind: 'flow', look: 'neon', u: u!, d: 3.9, len: len!, wide: 3, when: [1] },
      ]),
      { kind: 'bloom', look: 'neon', u: 0.182, d: 4, len: 15, wide: 1.6 },
      { kind: 'bloom', look: 'neon', u: 0.44, d: -4, len: 14, wide: 1.6 },
      { kind: 'bloom', look: 'neon', u: 0.555, d: 4.2, len: 12, wide: 1.6 },
      { kind: 'pad', look: 'neon', u: 0.31, d: -3.8, len: 4, wide: 1.8 },
      { kind: 'pad', look: 'neon', u: 0.655, d: 0, len: 4, wide: 1.8 },
      { kind: 'pad', look: 'neon', u: 0.77, d: 3.6, len: 4, wide: 1.8 },
    ],
    phases: [
      { name: 'Luồng trái', sec: 12, note: 'Băng chuyền đổi hướng: làn trái chạy tới, làn phải chạy ngược' },
      { name: 'Luồng phải', sec: 12, note: 'Băng chuyền đổi hướng: làn phải chạy tới, làn trái chạy ngược' },
    ],
  },
  dao: {
    name: 'Quần đảo trọng lực',
    threat: 'Đường leo lên tường rồi lộn ngược dưới bụng đảo, đá bay, cột năng lượng, hai vực rộng',
    boon: 'Trọng lực thấp bay rất xa; luồng trọng lực đẩy xe, tinh thể nạp Flux, đường tắt trên đá nổi',
    plan: [null, roll(42, 90), arc(38, -45), arc(38, 90), arc(38, -45), roll(42, 90), line(8), arc(36, 40), arc(36, -80), arc(36, 40), line(8), roll(76, 180), line(16), arc(28, 90), null, arc(28, 90), line(26), gap(120), line(16), arc(36, -60), arc(36, 120), arc(36, -60), line(30), gap(120), line(70), arc(46, 180), line(44)],
    hole: 38,
    hills: [[0, 6], [1, 6]],
    low: { at: [0.476, 0.8], pull: 0.45 },
    crates: [0.04, 0.291, 0.57, 0.83],
    treats: { look: 'crystal', at: [[0.096, -3], [0.13, 0], [0.163, 3], [0.222, 3], [0.25, -3], [0.279, 3], [0.375, 4], [0.56, 4], [0.68, -3], [0.89, 4], [0.92, -4], [0.95, 0]] },
    hazards: [
      { kind: 'cross', look: 'meteor', u: 0.118, r: 1.5, every: 7, hit: 'spin' },
      { kind: 'cross', look: 'meteor', u: 0.24, r: 1.5, every: 6.5, shift: 2, hit: 'spin' },
      { kind: 'cross', look: 'meteor', u: 0.41, r: 1.5, every: 6, shift: 4, hit: 'spin' },
      { kind: 'blast', look: 'pylon', u: 0.147, r: 2.3, len: 1.1, every: 4.6, warn: 1.6, live: 1.5, hit: 'spin' },
      { kind: 'blast', look: 'pylon', u: 0.265, r: 2.3, len: 1.1, every: 4.4, shift: 1.5, warn: 1.6, live: 1.5, hit: 'spin' },
      { kind: 'blast', look: 'pylon', u: 0.635, r: 2.3, len: 1.1, every: 4.8, shift: 3, warn: 1.6, live: 1.5, hit: 'spin' },
      { kind: 'blast', look: 'draft', u: 0.522, r: 3.2, len: 6, d: 0, every: 4, warn: 1.8, live: 2, hit: 'lift', power: 7 },
      { kind: 'blast', look: 'pulse', u: 0.888, r: 8, len: 12, d: 0, every: 6.5, warn: 2, live: 1.3, hit: 'push', power: 8, when: [1] },
      { kind: 'blast', look: 'pulse', u: 0.93, r: 8, len: 12, d: 0, every: 6.5, shift: 3, warn: 2, live: 1.3, hit: 'push', power: 8, when: [1] },
    ],
    zones: [
      { kind: 'bloom', look: 'neon', u: 0.101, d: 4.2, len: 10, wide: 1.6 },
      { kind: 'bloom', look: 'neon', u: 0.222, d: -4, len: 11, wide: 1.6 },
      { kind: 'bloom', look: 'neon', u: 0.385, d: -4, len: 12, wide: 1.6 },
      { kind: 'flow', look: 'neon', u: 0.132, d: -4.2, len: 13, wide: 1.9 },
      { kind: 'flow', look: 'neon', u: 0.252, d: 4.2, len: 13, wide: 1.9 },
      { kind: 'flow', look: 'neon', u: 0.442, d: 4.2, len: 12, wide: 1.9 },
      ...[[0.704, 9], [0.816, 12]].flatMap(([u, len]): Zone[] => [
        { kind: 'flow', look: 'neon', u: u!, d: -3.9, len: len!, wide: 3, when: [0] },
        { kind: 'flow', look: 'neon', u: u!, d: 3.9, len: len!, wide: 3, way: -1, when: [0] },
        { kind: 'flow', look: 'neon', u: u!, d: -3.9, len: len!, wide: 3, way: -1, when: [1] },
        { kind: 'flow', look: 'neon', u: u!, d: 3.9, len: len!, wide: 3, when: [1] },
      ]),
      { kind: 'swirl', u: 0.874, d: 3.4, len: 3.6, wide: 3.6 },
      { kind: 'swirl', u: 0.908, d: -3.4, len: 3.6, wide: 3.6 },
      { kind: 'swirl', u: 0.942, d: 3.4, len: 3.6, wide: 3.6 },
      { kind: 'pad', look: 'neon', u: 0.963, d: 0, len: 4, wide: 2.6 },
    ],
    phases: [
      { name: 'Lõi êm', sec: 18, note: 'Lõi êm: sàn chạy tới ở làn trái' },
      { name: 'Lõi rung', sec: 14, note: 'Lõi rung! Sàn đã đảo chiều' },
    ],
    cuts: [{ from: 0.59, to: 0.68, bend: 25, high: 0.8, side: 1, top: 24.5 }],
  },
};
