import { pitAt, roll, spotAt, touches, weatherAt, windAt, type Spot } from './hazards.ts';
import { createHaul, depotX, grab, HAUL, loadOf, boxNear, settleHaul, startAt, trail, yardOf, type Haul } from './haul.ts';
import { isYard, type MapId, type Phase } from './maps.ts';
import { Cut, HALF_WIDTH, trackOf, type Track } from './track.ts';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const LAPS = 3;
/** Giới thiệu đường và dàn xe 4,5 giây, rồi đếm 3-2-1. */
export const COUNTDOWN = 7.5 * TICK_RATE;
export const MAX_FLUX = 100;

export const GAS = 1;
export const BRAKE = 2;
export const DRIFT = 4;
export const BOOST = 8;
export const HOOK = 16;
export const ITEM = 32;

/** Đồ nhặt từ hộp quà; 0 là tay không. */
export const TURBO = 1;
export const SHIELD = 2;
export const WALL = 3;
export const TRAP = 4;
export const BALL = 5;
export const BEE = 6;
export const QUAKE = 7;
export const BOLT = 8;
/** Độ dễ ra của từng món khi đang dẫn đầu và khi bị bỏ xa. Dẫn đầu nhận đồ giữ chỗ, đi sau nhận đồ để đuổi. */
const ODDS: Record<number, [number, number]> = {
  [TURBO]: [1, 4],
  [SHIELD]: [3, 1],
  [WALL]: [2.2, 0.5],
  [TRAP]: [3, 0.5],
  [BALL]: [2, 2.5],
  [BEE]: [0.4, 3],
  [QUAKE]: [0.7, 1.2],
  [BOLT]: [0, 1.4],
};

/** Mọi số chỉnh cảm giác lái nằm ở đây. */
export const TUNE = {
  top: 30,
  boostTop: 41,
  accel: 21,
  boostAccel: 34,
  brake: 38,
  reverse: 8,
  steer: 1.35,
  /** Tay lái đi hết cỡ trong 1/steerIn giây; đầu xe bám theo tay lái với tốc độ yawIn. Thấp quá thì thấy trễ phím. */
  steerIn: 22,
  yawIn: 28,
  grip: 11,
  driftGrip: 2.6,
  driftTurn: 1.0,
  driftBend: 0.85,
  driftLoss: 0.22,
  gravity: 24,
  driftFlux: 17,
  swingFlux: 13,
  boostCost: 27,
  hookCost: 15,
  hookRange: 34,
  /** Nghỉ sau khi móc xe khác, để không ai bị móc liên tục. */
  towRest: 150,
  /** Trúng đòn: quay tròn rồi được miễn đòn một lúc. */
  spin: 50,
  safe: 170,
  hitKeep: 0.35,
  turboTime: 1.4,
  shieldLife: 6 * TICK_RATE,
  slowTime: 150,
  slowTop: 8,
  quakeRange: 11,
  ballSpeed: 58,
  beeSpeed: 47,
  beeTurn: 8,
  roll: 40,
  crateRest: 3 * TICK_RATE,
  /** Riêng từng bản đồ. */
  treatRest: 5 * TICK_RATE,
  treatFlux: 28,
  /** Lì xì cho Flux ngẫu nhiên trong khoảng này. */
  moneyFlux: [10, 50],
  padTime: 0.75,
  bloomFlux: 30,
  mudTop: 9,
  /** Băng: đầu xe quay chậm hơn, phanh và ga yếu, xe trôi theo đà; drift thì bám lại và ôm cua gắt hơn. */
  iceGrip: 0.22,
  iceTop: 3,
  iceYaw: 0.16,
  iceBrake: 0.3,
  iceGas: 0.6,
  iceDrift: 1.25,
  /** Vũng nước lớn: tay lái nhẹ hẳn đi và xe lắc nhẹ. */
  poolGrip: 0.3,
  poolTurn: 0.55,
  poolSway: 1.6,
  poolTop: 2,
  slickGrip: 0.36,
  hauntPull: 3,
  bounceUp: 9.5,
  bounceFlux: 6,
  /**
   * Giới hạn chung để các lợi thế không cộng dồn vô hạn: hệ số nạp khi drift, Flux nạp mỗi giây từ mọi nguồn,
   * phần cộng thêm của địa hình và gió, và tốc độ tối đa của mọi thứ gộp lại.
   */
  chargeMax: 2,
  fluxRate: 45,
  extraMax: 8,
  maxTop: 48,
  /** Dòng nước: đẩy dọc đường, khác hẳn sóng chỉ xô ngang. */
  flowTop: 7,
  flowPush: 10,
  /** Dòng xoáy: hút vào tâm, quay theo dòng thì được văng đi; lọt vào tâm thì quay xe. */
  swirlPull: 3.5,
  swirlTop: 9,
  swirlEye: 0.9,
  swayPush: 2.4,
  /** Tốc độ giữ được trên đường mây. */
  cloudTop: 32,
  /** Bấm tăng tốc trong chừng này mét trước mép vực là nhảy chuẩn. */
  leapZone: 9,
  leapUp: 4,
  leapFlux: 18,
  windTop: 1.3,
};
/** Thời gian tồn tại của vật trên đường, tính bằng tick. */
export const LIFE: Record<number, number> = { [WALL]: 7 * TICK_RATE, [TRAP]: 20 * TICK_RATE, [BALL]: 2.4 * TICK_RATE, [BEE]: 5 * TICK_RATE };
export const WALL_HALF = 2.9;

export interface Car {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawV: number;
  s: number;
  d: number;
  prog: number;
  flux: number;
  steer: number;
  btn: number;
  prev: number;
  /** Tay lái đã làm mượt. */
  st: number;
  drift: number;
  driftT: number;
  mini: number;
  /** 0 không móc, 1 móc bóng bay, 2 móc xe. */
  hook: number;
  hookId: number;
  hookL: number;
  hookT: number;
  hookCd: number;
  item: number;
  /** Từ tick này mới dùng được món đang cầm. */
  itemAt: number;
  /** Món vừa dùng và tick dùng, để vẽ hiệu ứng. */
  used: number;
  usedAt: number;
  /** Số tick còn lại của từng trạng thái. */
  spin: number;
  safe: number;
  shield: number;
  slow: number;
  /** Tick và độ mạnh của cú va gần nhất. */
  bumpAt: number;
  bump: number;
  dead: number;
  ground: number;
  done: number;
  slip: number;
  boosting: number;
  team: number;
  /** Đường tắt mây đang đi (từ 1); số âm là đã trượt khỏi nó và đang rơi. */
  cut: number;
  /** Tick của lần bấm nhảy chuẩn gần nhất. */
  leap: number;
  /** Tick bị loại ở chế độ Loại dần; 0 là chưa. */
  out: number;
}
/** Vật trên đường: gờ chắn, vũng nhớt, bóng, ong. */
export interface Thing {
  id: number;
  kind: number;
  s: number;
  d: number;
  /** Tốc độ ngang của bóng. */
  v: number;
  /** Xe ong đang đuổi, -1 là không có. */
  aim: number;
  born: number;
  slot: number;
  team: number;
}
export interface World {
  map: MapId;
  tick: number;
  go: number;
  next: number;
  cars: Car[];
  things: Thing[];
  /** Tick mà từng hộp quà hiện lại. */
  crates: number[];
  /** Loại dần: cứ chừng này tick thì loại một xe; 0 là đua thường, đủ vòng thì về đích. */
  every: number;
  /** Tranh hàng; null là trận đua. */
  haul: Haul | null;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const angle = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

export function createWorld(teams: number[], map: MapId = 'xuan', every = 0): World {
  const T = trackOf(map);
  const cars = teams.map((team, i): Car => {
    let s = T.wrap(-7 - i * 4.2);
    let d = i % 2 ? 3.2 : -3.2;
    let p: { x: number; y: number; z: number; yaw: number } = T.pointAt(s, d);
    if (T.field) {
      const mates = teams.flatMap((t, k) => (t === team ? [k] : []));
      p = { y: 0, ...startAt(team, mates.indexOf(i), mates.length) };
      ({ s, d } = T.locate(p.x, p.z, 0));
    }
    return {
      x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, yaw: p.yaw, yawV: 0, s, d, prog: s - T.length,
      flux: 30, steer: 0, btn: 0, prev: 0, st: 0, drift: 0, driftT: 0, mini: 0,
      hook: 0, hookId: 0, hookL: 0, hookT: 0, hookCd: 0,
      item: 0, itemAt: 0, used: 0, usedAt: -99, spin: 0, safe: 0, shield: 0, slow: 0,
      bumpAt: -99, bump: 0, dead: 0, ground: 1, done: 0, slip: 0, boosting: 0, team, cut: 0, leap: -99, out: 0,
    };
  });
  return { map, tick: 0, go: COUNTDOWN, next: 1, cars, things: [], crates: T.crates.map(() => 0), every, haul: isYard(map) ? createHaul(cars.length, map) : null };
}

/** Bỏ cuộc hoặc bị loại: xe biến khỏi đường, giữ quãng đường đã đi để xếp hạng. out: tick bị loại, chỉ dùng ở Loại dần. */
export function retire(c: Car, out = 0): void {
  c.dead = 1e9;
  c.out = out;
}
export const retired = (c: Car): boolean => c.dead > 1e6;

/** Các xe sau còn chừng này tick từ khi xe đầu tiên về đích. */
export const GRACE = 40 * 60;
/** Tick cuối còn được tính về đích; vô hạn khi chưa xe nào về. */
export const deadline = (w: World): number => Math.min(...w.cars.map((c) => c.done || Infinity)) + GRACE;
export const timeUp = (w: World): boolean => w.tick > deadline(w);
/** Thứ hạng không đổi nữa: xe nào cũng về đích hoặc bỏ cuộc, hoặc đã hết giờ. */
export const settled = (w: World): boolean => timeUp(w) || w.cars.every((c) => c.done || retired(c));

/** Chỉ số xe theo thứ hạng: xe về đích theo giờ, rồi xe còn đua, rồi xe bỏ cuộc; hai nhóm sau theo quãng đường. Loại dần thì bị loại càng muộn càng đứng trên. */
export function order(w: World): number[] {
  const men = w.haul?.men;
  // Tranh hàng: ai mang về nhiều điểm hơn đứng trên.
  if (men) return men.map((_, i) => i).sort((a, b) => men[b]!.points - men[a]!.points || men[b]!.knocks - men[a]!.knocks || a - b);
  return w.cars.map((_, i) => i).sort((a, b) => {
    const p = w.cars[a]!;
    const q = w.cars[b]!;
    if (p.done || q.done) return (p.done || Infinity) - (q.done || Infinity) || a - b;
    return Number(retired(p)) - Number(retired(q)) || q.out - p.out || q.prog - p.prog || a - b;
  });
}

/** Loại dần: 20 giây một xe. */
export const CULL = 20 * TICK_RATE;
/** Số tick tới lần loại kế tiếp. */
export const nextCull = (w: World): number => w.every - (Math.max(0, w.tick - w.go) % w.every);
/** Loại dần, gọi sau mỗi step và chỉ ở máy chủ: máy người chơi chạy trước vài tick nên tự loại thì có lúc nhầm xe. */
export function cull(w: World): void {
  if (!w.every || w.tick <= w.go) return;
  const alive = order(w).filter((i) => !retired(w.cars[i]!) && !w.cars[i]!.done);
  const last = (): boolean => new Set(alive.map((i) => w.cars[i]!.team)).size < 2;
  if (!last() && (w.tick - w.go) % w.every === 0) {
    const c = w.cars[alive.pop()!]!;
    retire(c, w.tick);
    c.item = c.hook = c.shield = 0;
  }
  // Còn đúng một đội thì các xe của đội đó thắng, giữ nguyên thứ tự đang chạy.
  if (last()) alive.forEach((i, r) => (w.cars[i]!.done = w.tick + r));
}

export const speedOf = (c: Car): number => c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);

/** Thứ sẽ bị móc nếu bấm ngay lúc này. */
export function hookTarget(w: World, slot: number): { hook: 1 | 2; id: number } | null {
  const c = w.cars[slot]!;
  if (c.dead || c.done || c.cut) return null;
  // Đang chở hàng, hoặc có hàng trong tầm: phím móc dành cho hàng.
  if (w.haul && (loadOf(w, slot) || boxNear(w, slot) >= 0)) return null;
  const T = trackOf(w.map);
  for (let i = 0; i < T.anchors.length; i++) {
    const a = T.anchors[i]!;
    if (T.along(c.s, a.from) >= 0 && T.along(a.to, c.s) > 4) return { hook: 1, id: i };
  }
  const fx = Math.sin(c.yaw);
  const fz = Math.cos(c.yaw);
  let best = TUNE.hookRange;
  let id = -1;
  w.cars.forEach((o, i) => {
    if (i === slot || o.dead || o.done || (o.team !== c.team && (o.shield || o.safe))) return;
    const dx = o.x - c.x;
    const dz = o.z - c.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 6 || dist >= best || (dx * fx + dz * fz) / dist < 0.88) return;
    best = dist;
    id = i;
  });
  return id < 0 || c.flux < TUNE.hookCost ? null : { hook: 2, id };
}

function release(c: Car, bonus: number): void {
  if (c.hook) c.hookCd = c.hook === 2 ? TUNE.towRest : 45;
  c.hook = 0;
  if (bonus) c.mini = Math.max(c.mini, bonus);
}

function hit(w: World, c: Car, power: number): void {
  if (power < 3) return;
  if (w.tick - c.bumpAt > 24) c.flux = Math.min(MAX_FLUX, c.flux + Math.min(8, power));
  c.bumpAt = w.tick;
  c.bump = power;
}

/** Tranh hàng, gọi sau mỗi step và chỉ ở máy chủ. */
export const settleCargo = (w: World): void => settleHaul(w, guard);

/** Trúng đòn. Khiên đỡ được một đòn; vừa trúng xong thì được miễn. */
function strike(w: World, c: Car): void {
  if (guard(c)) return;
  c.vx *= TUNE.hitKeep;
  c.vz *= TUNE.hitKeep;
  if (c.ground) c.vy = 5;
  c.ground = 0;
  c.drift = 0;
  c.mini = 0;
  c.spin = TUNE.spin;
  c.safe = TUNE.safe;
  release(c, 0);
  c.bumpAt = w.tick;
  c.bump = 14;
  w.haul?.hits.push({ slot: w.cars.indexOf(c), from: -1, x: Math.sin(c.yaw), z: Math.cos(c.yaw), sure: true });
}
function guard(c: Car): boolean {
  if (c.safe || c.done || c.dead) return true;
  if (!c.shield) return false;
  c.shield = 0;
  c.safe = 40;
  return true;
}

/** Đối thủ gần nhất phía trước trong tầm range mét, -1 là không có. */
export function foeAhead(w: World, slot: number, range: number): number {
  const c = w.cars[slot]!;
  const T = trackOf(w.map);
  let best = range;
  let id = -1;
  w.cars.forEach((o, i) => {
    const gap = T.along(o.s, c.s);
    if (o.team === c.team || o.dead || o.done || gap <= 2 || gap >= best) return;
    best = gap;
    id = i;
  });
  return id;
}

/** Dùng món đang cầm; trả về false nếu lúc này chưa dùng được. */
function use(w: World, slot: number): boolean {
  const T = trackOf(w.map);
  const c = w.cars[slot]!;
  const put = (kind: number, ahead: number, v = 0, aim = -1): void => {
    const edge = kind === WALL ? HALF_WIDTH - WALL_HALF : HALF_WIDTH - 1.2;
    w.things.push({ id: w.next++, kind, s: T.wrap(c.s + ahead), d: clamp(c.d, -edge, edge), v, aim, born: w.tick, slot, team: c.team });
  };
  switch (c.item) {
    case TURBO:
      c.mini = TUNE.turboTime;
      break;
    case SHIELD:
      c.shield = TUNE.shieldLife;
      break;
    case WALL:
    case TRAP: {
      const back = c.item === WALL ? -5.5 : -3.6;
      if (!c.ground || c.cut || T.inGap(T.wrap(c.s + back))) return false;
      if (Math.abs(c.d) > T.half(c.s) - 0.5) return false;
      put(c.item, back);
      break;
    }
    case BALL:
      // Bóng bay theo hướng đầu xe và nảy vào rào.
      put(BALL, 2.6, clamp(Math.sin(T.pointAt(c.s).yaw - c.yaw), -0.6, 0.6) * TUNE.ballSpeed);
      break;
    case BEE:
      put(BEE, 2.6, 0, foeAhead(w, slot, 150));
      break;
    case QUAKE:
      for (const o of w.cars) if (o.team !== c.team && Math.hypot(o.x - c.x, o.z - c.z) < TUNE.quakeRange && Math.abs(o.y - c.y) < 2) strike(w, o);
      break;
    case BOLT:
      for (const o of w.cars) {
        if (o.team === c.team || o.prog <= c.prog || guard(o)) continue;
        o.slow = TUNE.slowTime;
        o.safe = TUNE.slowTime;
      }
      break;
  }
  c.used = c.item;
  c.usedAt = w.tick;
  c.item = 0;
  return true;
}

/** Xe đã về đích tự chạy chậm theo tim đường. */
function cruise(T: Track, c: Car): void {
  if (T.field) {
    c.steer = 0;
    c.btn = speedOf(c) > 1 ? BRAKE : 0;
    return;
  }
  const p = T.pointAt(c.s + 12, c.d * 0.8);
  const want = angle(Math.atan2(p.x - c.x, p.z - c.z) - c.yaw);
  c.steer = clamp(-want * 2.5, -1, 1);
  c.btn = speedOf(c) < 16 ? GAS : 0;
}

/** Vùng đặc biệt dưới bánh xe và thời tiết, gộp thành các hệ số cho nhịp này. */
interface Air {
  phase: Phase;
  index: number;
  wind: [number, number];
  spots: (Spot | null)[];
}
function airOf(T: Track, tick: number): Air {
  const q = weatherAt(T, tick);
  return { phase: T.def.phases[q.i]!, index: q.i, wind: windAt(T, q), spots: T.hazards.map((h, i) => spotAt(T, h, i, tick)) };
}

function drive(w: World, T: Track, air: Air, slot: number, rank: number, used: boolean): void {
  const c = w.cars[slot]!;
  /** Hàng đang chở. */
  const load = loadOf(w, slot);
  const held = c.spin ? 0 : c.btn;
  const wheel = c.spin ? 0 : c.steer;
  const pressed = held & ~c.prev;
  if (c.hookCd) c.hookCd--;
  if (c.spin) c.spin--;
  if (c.safe) c.safe--;
  if (c.shield) c.shield--;
  if (c.slow) c.slow--;
  if (c.mini > 0) c.mini -= DT;

  const flux0 = c.flux;
  let fx = Math.sin(c.yaw);
  let fz = Math.cos(c.yaw);
  const vf0 = c.vx * fx + c.vz * fz;
  c.st += clamp(wheel - c.st, -DT * TUNE.steerIn, DT * TUNE.steerIn);
  c.flux = Math.min(MAX_FLUX, c.flux + (w.haul ? HAUL.flux : 1.2 + rank * 0.8) * DT);

  // Móc kéo.
  if (used) release(c, 0);
  else if (pressed & HOOK && !c.hook && !c.hookCd) {
    const t = hookTarget(w, slot);
    if (t) {
      c.hook = t.hook;
      c.hookId = t.id;
      c.hookT = 0;
      c.drift = 0;
      if (t.hook === 1) {
        const a = T.anchors[t.id]!;
        c.hookL = Math.hypot(a.x - c.x, a.z - c.z);
      } else c.flux -= TUNE.hookCost;
    } else c.hookCd = 12;
  } else if (c.hook && !(held & HOOK)) release(c, c.hook === 1 && c.hookT > 0.5 ? 0.5 : 0);
  if (c.hook) c.hookT += DT;

  if (pressed & ITEM && c.item && w.tick >= c.itemAt) use(w, slot);

  // Luồng gió sau xe trước.
  c.slip = 0;
  for (let i = 0; i < w.cars.length; i++) {
    const o = w.cars[i]!;
    if (i === slot || o.dead || w.haul) continue;
    const gap = T.along(o.s, c.s);
    if (gap > 3 && gap < 15 && o.cut === c.cut && Math.abs(o.d - c.d) < 1.8 && vf0 > 18) c.slip = 1;
  }
  if (c.slip) c.flux = Math.min(MAX_FLUX, c.flux + 4 * DT);

  // Đường của riêng bản đồ.
  let grip = air.phase.grip ?? 1;
  let charge = air.phase.flux ?? 1;
  let extra = 0;
  let shove = 0;
  let stream = 0;
  let ice = false;
  /** Tay lái còn ăn bao nhiêu phần. */
  let hold = load ? HAUL.turn[load.kind]! : 1;
  if (c.ground && !c.cut) {
    for (const z of T.zones) {
      if ((z.when && !z.when.includes(air.index)) || Math.abs(T.along(c.s, z.s)) > z.len || Math.abs(c.d - z.d) > z.wide) continue;
      if (z.kind === 'pad') c.mini = Math.max(c.mini, TUNE.padTime);
      else if (z.kind === 'mud') extra -= TUNE.mudTop;
      else if (z.kind === 'flow') {
        extra += TUNE.flowTop * (z.way ?? 1);
        stream = TUNE.flowPush * (z.way ?? 1);
      } else if (z.kind === 'pool') {
        grip *= TUNE.poolGrip;
        hold = TUNE.poolTurn;
        extra -= TUNE.poolTop;
        shove += Math.sin(w.tick * 0.13 + z.s) * TUNE.poolSway;
      } else if (z.kind === 'slick') grip *= TUNE.slickGrip;
      else if (z.kind === 'haunt') shove += Math.sin(w.tick * 0.03 + z.s) * TUNE.hauntPull;
      else if (z.kind === 'bounce') {
        c.vy = TUNE.bounceUp;
        c.ground = 0;
        c.drift = 0;
        c.mini = Math.max(c.mini, 0.5);
        c.flux = Math.min(MAX_FLUX, c.flux + TUNE.bounceFlux);
        break;
      } else if (z.kind === 'swirl') {
        const a = T.along(c.s, z.s);
        const b = c.d - z.d;
        const r = Math.hypot(a, b);
        if (r > z.len) continue;
        if (r < TUNE.swirlEye) {
          strike(w, c);
          continue;
        }
        // Nước quay sao cho nửa phía tim đường chảy xuôi chiều đua.
        const way = z.d > 0 ? -1 : 1;
        extra += (TUNE.swirlTop * way * b) / r;
        stream = Math.max(0, (TUNE.flowPush * way * b) / r);
        shove += (-b * TUNE.swirlPull - way * a * 3) / r;
      } else if (z.kind === 'bloom') c.flux = Math.min(MAX_FLUX, c.flux + TUNE.bloomFlux * DT);
      else {
        ice = true;
        grip *= TUNE.iceGrip;
        charge *= 2;
        extra += TUNE.iceTop;
      }
    }
    T.hazards.forEach((h, i) => {
      const q = air.spots[i];
      if (h.hit !== 'push' || !q?.hot || Math.abs(T.along(c.s, q.s)) > h.len!) return;
      // Sóng chỉ xô ngang, không làm xe nhanh hay chậm; khiên thì đứng vững.
      if (!c.shield) shove += q.side * h.power!;
    });
    shove += T.bob(c.s, w.tick).sway * TUNE.swayPush;
    if (T.def.slope) extra -= clamp((T.roadY(c.s + 2) - T.roadY(c.s - 2)) / 4, -0.14, 0.14) * T.def.slope;
  }
  if (air.wind[0] || air.wind[1]) {
    const p = T.pointAt(c.s);
    extra += (air.wind[0] * Math.sin(p.yaw) + air.wind[1] * Math.cos(p.yaw)) * TUNE.windTop;
    shove += -air.wind[0] * Math.cos(p.yaw) + air.wind[1] * Math.sin(p.yaw);
  }

  const cut = c.cut > 0 ? T.cuts[c.cut - 1]! : null;
  charge = Math.min(charge, TUNE.chargeMax);
  extra = Math.min(extra, TUNE.extraMax);

  // Nhảy chuẩn: bấm tăng tốc đúng vạch trước mép vực.
  if (T.def.leap && pressed & BOOST && c.ground && !c.cut && c.flux > 4 && T.gapAhead(c.s) <= TUNE.leapZone) c.leap = w.tick;

  // Đang tăng tốc cũng phải đủ Flux cho tick này; so với 0 thì phần tự hồi giữ cho nó chạy mãi.
  c.boosting = held & BOOST && c.flux > (c.boosting ? TUNE.boostCost * DT : 4) && !c.done ? 1 : 0;
  if (c.boosting) c.flux = Math.max(0, c.flux - TUNE.boostCost * DT);
  const push = c.boosting || c.mini > 0;
  const top = Math.min(TUNE.maxTop, cut?.side ? cut.top : Infinity, (push ? TUNE.boostTop : TUNE.top) + (c.slip ? 2.5 : 0) + Math.min(5, rank) * 0.25 + (c.hook === 2 ? 7 : 0) - (c.slow ? TUNE.slowTop : 0) + extra) * (load ? HAUL.top[load.kind]! : 1);

  // Drift.
  if (!c.drift && held & DRIFT && Math.abs(wheel) > 0.3 && vf0 > 14 && c.ground && !c.hook) {
    c.drift = Math.sign(wheel);
    c.driftT = 0;
  }
  if (c.drift && (!(held & DRIFT) || vf0 < 9)) {
    if (c.driftT > 0.7 && vf0 >= 9) c.mini = c.driftT > 1.5 ? 1 : 0.5;
    c.drift = 0;
  }

  // Quay đầu xe.
  let turn: number;
  if (c.drift) turn = -c.drift * (TUNE.driftTurn + TUNE.driftBend * c.st * c.drift);
  else turn = -c.st * TUNE.steer * clamp(vf0 / 9, -1, 1) * (1 - 0.3 * clamp(vf0 / TUNE.boostTop, 0, 1));
  if (!c.ground) turn *= 0.45;
  if (c.hook === 1) {
    const vy = Math.atan2(c.vx, c.vz);
    turn = Math.hypot(c.vx, c.vz) > 5 ? angle(vy - c.yaw) * 9 : 0;
    if (T.anchors[c.hookId]!.kind === 'sky') turn = angle(T.pointAt(c.s).yaw - c.yaw) * 4;
  }
  turn *= hold;
  if (ice && c.drift) turn *= TUNE.iceDrift;
  c.yawV += (turn - c.yawV) * DT * TUNE.yawIn * (ice && !c.drift ? TUNE.iceYaw : 1);
  c.yaw += c.yawV * DT;

  // Lực dọc và độ bám ngang.
  fx = Math.sin(c.yaw);
  fz = Math.cos(c.yaw);
  let vf = c.vx * fx + c.vz * fz;
  let vr = -c.vx * fz + c.vz * fx;
  if (c.ground) {
    const gas = ice ? TUNE.iceGas : 1;
    if (push) vf += (vf < top ? TUNE.boostAccel * gas * (1 - vf / (top * 1.15)) : -12) * DT;
    else if (held & GAS) vf += (vf < top ? TUNE.accel * gas * (1 - (vf / top) * 0.86) : -9) * DT;
    else if (!(held & BRAKE)) vf -= clamp(vf, -1, 1) * 5 * DT;
    if (held & BRAKE) vf = vf > 0 ? Math.max(0, vf - TUNE.brake * (ice ? TUNE.iceBrake : 1) * DT) : Math.max(-TUNE.reverse, vf - 14 * DT);
    const before = Math.hypot(vf, vr);
    vr *= Math.exp(-(c.drift ? TUNE.driftGrip : TUNE.grip * grip) * DT);
    const after = Math.hypot(vf, vr);
    // Giữ gần hết đà khi trượt: đuôi văng nhưng xe không đứng lại.
    if (after > 1 && vf > 0) {
      const slide = Math.abs(vr) / before;
      const keep = (before * (1 - slide * slide * TUNE.driftLoss * 4 * DT)) / after;
      vf *= keep;
      vr *= keep;
    }
  }
  if (c.drift && c.ground) {
    c.driftT += DT;
    c.flux = Math.min(MAX_FLUX, c.flux + TUNE.driftFlux * charge * DT * clamp(Math.abs(vr) / 7, 0.3, 1));
  }
  c.vx = vf * fx - vr * fz;
  c.vz = vf * fz + vr * fx;
  if (stream < 0 ? vf > top : stream && vf < top) {
    const p = T.pointAt(c.s);
    c.vx += Math.sin(p.yaw) * stream * DT;
    c.vz += Math.cos(p.yaw) * stream * DT;
  }
  c.flux = Math.min(c.flux, flux0 + TUNE.fluxRate * DT);
  if (cut && !cut.side) follow(cut, c);
  if (c.ground === 0) c.vy -= TUNE.gravity * T.pull(c.s) * DT;

  if (c.hook === 1) swing(T, c);
  else if (c.hook === 2) tow(w, c);

  c.x += c.vx * DT;
  c.z += c.vz * DT;
  if (shove && c.hook !== 1) {
    // Gió và sóng đẩy ngang, không đổi hướng đầu xe.
    const p = T.pointAt(c.s);
    c.x -= Math.cos(p.yaw) * shove * DT;
    c.z += Math.sin(p.yaw) * shove * DT;
  }
  place(T, c);
  fence(w, T, c);
  floor(w, T, air, c);
  if (!w.every && !w.haul && !c.done && c.prog >= LAPS * T.length && !timeUp(w)) c.done = w.tick;
}

/** Trên đường mây: đang bay thì gió dẫn xe về giữa cung đường; chạm mây thì tự lái, gió chỉ đỡ một phần. */
function follow(q: Cut, c: Car): void {
  const u = q.locate(c.x, c.z);
  const p = q.at(u.t);
  // Đã tụt xuống dưới mặt mây thì gió không cứu nữa.
  if (c.y < p.y - 0.1) return;
  const want = p.yaw + (c.ground ? 0 : clamp(u.d, -6, 6) * 0.08);
  const off = angle(want - Math.atan2(c.vx, c.vz)) * (c.ground ? 2.2 : 7) * DT;
  // Mây xốp: quá nhanh thì bị ghì lại.
  const v = Math.hypot(c.vx, c.vz);
  const keep = v > TUNE.cloudTop ? Math.max(TUNE.cloudTop, v - 16 * DT) / v : 1;
  const [sin, cos] = [Math.sin(off) * keep, Math.cos(off) * keep];
  [c.vx, c.vz] = [c.vx * cos + c.vz * sin, c.vz * cos - c.vx * sin];
  c.yaw += off;
}

/** Cập nhật vị trí của xe theo đường chính hoặc theo đường tắt. */
function place(T: Track, c: Car): void {
  if (c.cut < 0) return;
  let s: number;
  let near = c.s;
  if (!c.cut && !c.ground && !c.hook) {
    // Bay đủ cao đúng chỗ đầu đường tắt thì vào đường mây.
    T.cuts.forEach((q, i) => {
      if (q.side) return;
      const gone = T.along(c.s, q.from);
      if (gone < 0 || gone > 22) return;
      const u = q.locate(c.x, c.z);
      if (Math.abs(u.d) < Cut.WIDE && c.y > q.at(u.t).y - 0.9) c.cut = i + 1;
    });
  }
  if (!c.cut && !c.hook) {
    // Chạy sát mép ngay miệng nhánh rẽ thì vào nhánh.
    T.cuts.forEach((q, i) => {
      if (!q.side || c.d * q.side < T.half(c.s) - 2.3 || Math.abs(T.along(c.s, q.from) - 22) > 24) return;
      const u = q.locate(c.x, c.z);
      if (u.t > 0 && u.t < 0.5 && Math.abs(u.d) < Cut.WIDE - 0.4) c.cut = i + 1;
    });
  }
  if (c.cut) {
    const q = T.cuts[c.cut - 1]!;
    const u = q.locate(c.x, c.z);
    if (q.side) {
      // Còn nằm trên mặt đường chính thì vẫn là đường chính.
      const at = T.locate(c.x, c.z, u.t < 0.5 ? q.from + u.t * q.len : q.to - (1 - u.t) * q.len);
      if (u.t >= 1 || (at.d * q.side < T.half(at.s) - 2.9 && Math.abs(at.d) < T.half(at.s) && (u.t * q.len < 45 || (1 - u.t) * q.len < 45))) {
        c.cut = 0;
        c.prog += T.along(at.s, c.s);
        c.s = at.s;
        c.d = at.d;
        return;
      }
    }
    if (u.t < 1) {
      s = q.from + Math.max(0, u.t) * (q.to - q.from);
      c.prog += T.along(s, c.s);
      c.s = s;
      c.d = u.d;
      return;
    }
    c.cut = 0;
    c.ground = 0;
    c.vy = Math.min(c.vy, 0);
    near = q.to;
  }
  const at = T.locate(c.x, c.z, near);
  c.prog += T.along(at.s, c.s);
  c.s = at.s;
  c.d = at.d;
}

/** Đu quanh bóng bay: dây giữ khoảng cách nhưng không làm mất tốc độ. */
function swing(T: Track, c: Car): void {
  const a = T.anchors[c.hookId]!;
  if (T.along(a.to, c.s) < 0) {
    release(c, 0.7);
    return;
  }
  c.flux = Math.min(MAX_FLUX, c.flux + TUNE.swingFlux * DT);
  if (a.kind === 'sky') {
    const p = T.pointAt(c.s);
    const lift = T.roadY(a.to) + 2.6;
    c.vy += ((lift - c.y) * 26 - c.vy * 8) * DT;
    const vf = c.vx * Math.sin(p.yaw) + c.vz * Math.cos(p.yaw);
    if (vf < 27) {
      c.vx += Math.sin(p.yaw) * 40 * DT;
      c.vz += Math.cos(p.yaw) * 40 * DT;
    }
    c.ground = 0;
    return;
  }
  const dx = c.x - a.x;
  const dz = c.z - a.z;
  const r = Math.hypot(dx, dz);
  c.hookL = Math.min(c.hookL, r);
  const nx = dx / r;
  const nz = dz / r;
  const out = c.vx * nx + c.vz * nz;
  if (r >= c.hookL - 0.01 && out > 0) {
    const v = Math.hypot(c.vx, c.vz);
    c.vx -= nx * out;
    c.vz -= nz * out;
    const k = v / Math.max(1, Math.hypot(c.vx, c.vz));
    c.vx *= Math.min(k, 1.05);
    c.vz *= Math.min(k, 1.05);
  }
  // Kéo thêm để xe chạy đúng cung dù bước thời gian rời rạc.
  const pull = r + (c.vx * nx + c.vz * nz) * DT - c.hookL;
  if (pull > 0) {
    c.x -= nx * pull;
    c.z -= nz * pull;
  }
}

/** Móc xe trước: mình được kéo lên, xe kia bị ghì và mất Flux; đồng đội thì không bị hại. */
function tow(w: World, c: Car): void {
  const o = w.cars[c.hookId]!;
  const dx = o.x - c.x;
  const dz = o.z - c.z;
  const r = Math.hypot(dx, dz);
  if (r < 4.5 || r > TUNE.hookRange + 14 || c.hookT > 1.6 || o.dead || (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / r < 0.2) {
    release(c, 0);
    return;
  }
  c.vx += (dx / r) * 22 * DT;
  c.vz += (dz / r) * 22 * DT;
  if (o.team === c.team) return;
  o.vx -= (dx / r) * 11 * DT;
  o.vz -= (dz / r) * 11 * DT;
  const take = Math.min(o.flux, 14 * DT);
  o.flux -= take;
  c.flux = Math.min(MAX_FLUX, c.flux + take);
}

function fence(w: World, T: Track, c: Car): void {
  if (T.field) return arena(w, c);
  const q = c.cut > 0 ? T.cuts[c.cut - 1]! : null;
  if (q?.side) return wall(w, c, q.at((c.s - q.from) / (q.to - q.from)), Cut.WIDE);
  if (c.cut) return;
  // Quãng không rào, hoặc đã rơi khỏi mép: không có gì giữ lại.
  if (T.isOpen(c.s) || (c.y < T.roadY(c.s) - 0.9 && !T.gapNear(c.s))) return;
  wall(w, c, T.pointAt(c.s), T.half(c.s));
}
/** Rào quanh sân mở, các vật cản, và kho đối phương đẩy xe lạ ra. */
function arena(w: World, c: Car): void {
  /** (nx, nz) hướng ra xa vật; over là phần xe đã lấn vào. */
  const press = (nx: number, nz: number, over: number, soft = false): void => {
    if (over <= 0) return;
    c.x += nx * over;
    c.z += nz * over;
    const vn = -(c.vx * nx + c.vz * nz);
    // Đầu xe tự xoay dần dọc theo mặt vật về phía đang chạy, không bao giờ kẹt.
    const [fx, fz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
    if (fx * nx + fz * nz < 0) {
      const way = fx * nz - fz * nx >= 0 ? 1 : -1;
      const off = angle(Math.atan2(nz * way, -nx * way) - c.yaw);
      c.yaw += clamp(off, -1, 1) * 2.2 * DT + off * clamp(vn * 0.03, 0, 0.25);
    }
    if (vn <= 0) return;
    const keep = 1 - Math.min(0.3, vn * 0.022);
    c.vx = (c.vx + nx * vn * 1.3) * keep;
    c.vz = (c.vz + nz * vn * 1.3) * keep;
    if (vn > 9) c.drift = 0;
    if (!soft) hit(w, c, vn);
  };
  const round = (x: number, z: number, r: number, soft = false): void => {
    const far = Math.hypot(c.x - x, c.z - z) || 1;
    press((c.x - x) / far, (c.z - z) / far, r + 1.2 - far, soft);
  };
  const yard = yardOf(w);
  for (const [x, z, r] of yard.posts) round(x, z, r);
  for (const [x, z, hx, hz] of yard.stacks) {
    const dx = c.x - clamp(c.x, x - hx, x + hx);
    const dz = c.z - clamp(c.z, z - hz, z + hz);
    const far = Math.hypot(dx, dz);
    if (far > 0) {
      press(dx / far, dz / far, 1.2 - far);
      continue;
    }
    // Tâm xe đã lọt vào trong (bị xe khác ép): ra theo cạnh gần nhất.
    const inX = hx - Math.abs(c.x - x);
    const inZ = hz - Math.abs(c.z - z);
    if (inX < inZ) press(c.x < x ? -1 : 1, 0, inX + 1.2);
    else press(0, c.z < z ? -1 : 1, inZ + 1.2);
  }
  round(depotX(1 - c.team), 0, HAUL.depotR, true);
  press(-Math.sign(c.x), 0, Math.abs(c.x) - HAUL.halfX + 1.3);
  press(0, -Math.sign(c.z), Math.abs(c.z) - HAUL.halfZ + 1.3);
  place(trackOf(w.map), c);
}
/** Rào hai bên, cách tim đường half mét. */
function wall(w: World, c: Car, p: { yaw: number }, half: number): void {
  const rx = -Math.cos(p.yaw);
  const rz = Math.sin(p.yaw);
  const limit = half - 1 - 0.42 * Math.abs(Math.sin(c.yaw) * rx + Math.cos(c.yaw) * rz);
  if (Math.abs(c.d) <= limit) return;
  const side = Math.sign(c.d);
  const over = c.d - side * limit;
  c.x -= rx * over;
  c.z -= rz * over;
  c.d = side * limit;
  // Tì vào rào thì đầu xe tự xoay dần về hướng chạy, không bao giờ kẹt.
  c.yaw += clamp(angle(p.yaw - c.yaw), -1, 1) * 2.2 * DT;
  const vn = (c.vx * rx + c.vz * rz) * side;
  if (vn <= 0) return;
  const keep = 1 - Math.min(0.3, vn * 0.022);
  c.vx = (c.vx - rx * side * vn * 1.3) * keep;
  c.vz = (c.vz - rz * side * vn * 1.3) * keep;
  c.yaw += angle(p.yaw - c.yaw) * Math.min(0.25, vn * 0.03);
  if (vn > 9) c.drift = 0;
  hit(w, c, vn);
}

function floor(w: World, T: Track, air: Air, c: Car): void {
  let hole: boolean;
  let g: number;
  if (c.cut) {
    const q = T.cuts[Math.abs(c.cut) - 1]!;
    g = q.at((c.s - q.from) / (q.to - q.from)).y;
    hole = !q.side && (c.cut < 0 || Math.abs(c.d) > Cut.WIDE + 0.3);
    if (!q.side && c.cut > 0 && c.y < g - 1.2) c.cut = -c.cut;
  } else {
    g = T.roadY(c.s) + T.bob(c.s, w.tick).y;
    hole = T.inGap(c.s) || (T.isOpen(c.s) && Math.abs(c.d) > T.half(c.s) + 0.2) || pitAt(T, air.spots, c.s, c.d);
    if (hole) T.def.isles?.forEach((_, i) => {
      const q = T.isleAt(i, w.tick);
      if (Math.abs(T.along(c.s, q.s)) > q.len || Math.abs(c.d - q.d) > q.wide + 0.4) return;
      hole = false;
      g = q.y;
    });
  }
  if (hole && c.ground) {
    c.ground = 0;
    if (w.tick - c.leap < 45 && T.inGap(c.s)) {
      c.vy += TUNE.leapUp;
      c.mini = Math.max(c.mini, 0.9);
      c.flux = Math.min(MAX_FLUX, c.flux + TUNE.leapFlux);
    }
  }
  if (c.ground) {
    // Bám mặt đường; vy giữ độ dốc để rời dốc là bay lên.
    c.vy = clamp((g - c.y) / DT, -20, 14);
    c.y = g;
    return;
  }
  c.y += c.vy * DT;
  if (!hole && c.y <= g && c.y > g - 0.9) {
    if (c.vy < -6) {
      c.bumpAt = w.tick;
      c.bump = 1;
    }
    c.y = g;
    c.vy = 0;
    if (c.hook !== 1) c.ground = 1;
  } else if (c.y < g - 9) {
    c.dead = 60;
    c.drift = 0;
    release(c, 0);
  } else if (!hole && c.y <= g - 0.9) {
    const gap = T.gapNear(c.s);
    if (!gap) return;
    // Rơi trúng vách vực: dừng lại rồi rơi tiếp.
    const p = T.pointAt(gap.to - 1.2, c.d);
    c.vx = c.vz = 0;
    c.x = p.x;
    c.z = p.z;
    c.s = gap.to - 1.2;
  }
}

function respawn(T: Track, c: Car): void {
  const gap = T.gapNear(c.s);
  const pit = T.hazards.find((h) => h.hit === 'fall' && Math.abs(T.along(c.s, h.s)) < h.len! + 6);
  // Ngã khỏi đường tắt thì về lại đầu đường tắt, mất trọn phần đã đi.
  const s = c.cut ? T.cuts[Math.abs(c.cut) - 1]!.from + 2 : gap ? gap.to + 5 : pit ? T.wrap(pit.s + pit.len! + 6) : c.s;
  c.cut = 0;
  const d = clamp(c.d, 4 - T.half(s), T.half(s) - 4);
  const p = T.pointAt(s, d);
  c.prog += T.along(s, c.s);
  Object.assign(c, { s, d, x: p.x, y: p.y, z: p.z, yaw: p.yaw, yawV: 0, vx: Math.sin(p.yaw) * 12, vz: Math.cos(p.yaw) * 12, vy: 0, ground: 1 });
  c.flux = Math.max(0, c.flux - 15);
}

function collide(w: World): void {
  const cs = w.cars;
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i]!;
      const b = cs[j]!;
      // Xe đang quay vì trúng đòn thì cho xe khác lướt qua, không bị ủi thêm.
      if (a.dead || b.dead || a.spin || b.spin || Math.abs(a.y - b.y) > 1.5 || Math.abs(a.x - b.x) > 3 || Math.abs(a.z - b.z) > 3) continue;
      // Mỗi xe là hai hình tròn trước và sau, khít với khung xe nhìn thấy.
      let deep = 0;
      let nx = 0;
      let nz = 0;
      for (const p of [-0.42, 0.42]) {
        for (const q of [-0.42, 0.42]) {
          const dx = b.x + Math.sin(b.yaw) * q - a.x - Math.sin(a.yaw) * p;
          const dz = b.z + Math.cos(b.yaw) * q - a.z - Math.cos(a.yaw) * p;
          const r = Math.hypot(dx, dz);
          if (2 - r > deep) {
            deep = 2 - r;
            nx = r > 0.01 ? dx / r : 1;
            nz = r > 0.01 ? dz / r : 0;
          }
        }
      }
      if (!deep) continue;
      const ma = a.boosting ? 1.8 : 1;
      const mb = b.boosting ? 1.8 : 1;
      const ka = mb / (ma + mb);
      const kb = 1 - ka;
      a.x -= nx * deep * ka;
      a.z -= nz * deep * ka;
      b.x += nx * deep * kb;
      b.z += nz * deep * kb;
      const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (vn <= 0) continue;
      const imp = vn * 1.55 + 1;
      a.vx -= nx * imp * ka;
      a.vz -= nz * imp * ka;
      b.vx += nx * imp * kb;
      b.vz += nz * imp * kb;
      hit(w, a, vn);
      hit(w, b, vn);
      if (w.haul && a.team !== b.team && vn >= HAUL.knock) w.haul.hits.push({ slot: i, from: j, x: -nx, z: -nz, sure: false }, { slot: j, from: i, x: nx, z: nz, sure: false });
    }
  }
}

/** Vật trên đường: bay, chặn nhau, trúng xe. */
function things(w: World, T: Track): void {
  const gone = new Set<Thing>();
  for (const t of w.things) {
    if (w.tick - t.born > LIFE[t.kind]!) gone.add(t);
    if (t.kind !== BALL && t.kind !== BEE) continue;
    if (t.kind === BALL) {
      t.s = T.wrap(t.s + TUNE.ballSpeed * DT);
      t.d += t.v * DT;
      const edge = HALF_WIDTH - 0.9;
      if (Math.abs(t.d) > edge) {
        t.d = clamp(t.d, -edge, edge);
        t.v = -t.v;
      }
    } else {
      t.s = T.wrap(t.s + TUNE.beeSpeed * DT);
      const o = w.cars[t.aim];
      if (o && !o.dead && T.along(o.s, t.s) > 0) t.d += clamp(o.d - t.d, -TUNE.beeTurn * DT, TUNE.beeTurn * DT);
    }
    // Gờ chắn và vũng nhớt của đội khác cản được đồ bắn tới.
    for (const q of w.things) {
      if (gone.has(q) || q.team === t.team || (q.kind !== WALL && q.kind !== TRAP)) continue;
      if (Math.abs(T.along(q.s, t.s)) > 1.4 || Math.abs(q.d - t.d) > (q.kind === WALL ? WALL_HALF + 0.4 : 1.4)) continue;
      gone.add(t);
      if (q.kind === TRAP) gone.add(q);
    }
  }
  for (const t of w.things) {
    if (gone.has(t) || (t.kind === WALL && w.tick - t.born < 10)) continue;
    const wide = t.kind === WALL ? WALL_HALF + 0.8 : 1.75;
    for (const c of w.cars) {
      if (c.team === t.team || c.dead || c.done || c.cut || c.y > T.roadY(c.s) + 1.5) continue;
      if (Math.abs(T.along(c.s, t.s)) > 1.9 || Math.abs(c.d - t.d) > wide) continue;
      strike(w, c);
      gone.add(t);
      break;
    }
  }
  if (gone.size) w.things = w.things.filter((t) => !gone.has(t));
}

/** Chướng ngại của bản đồ chạm xe. */
function nature(w: World, T: Track, air: Air): void {
  T.hazards.forEach((h, i) => {
    const q = air.spots[i];
    if (!q?.hot || h.hit === 'push' || h.hit === 'fall') return;
    if (h.hit === 'lift') {
      for (const c of w.cars) {
        const up = c.y - T.roadY(c.s);
        if (c.dead || c.done || c.cut || c.hook || c.spin || up < -4 || up > 5 || Math.abs(T.along(c.s, q.s)) > h.len! || Math.abs(c.d - q.d) > q.r + 0.4 || c.vy >= h.power!) continue;
        c.vy = h.power!;
        c.ground = 0;
        c.drift = 0;
      }
      return;
    }
    for (const c of w.cars) {
      if (c.dead || c.done || c.cut || c.hook === 1 || c.y > T.roadY(c.s) + (h.high ?? 2) || !touches(T, h, q, c.s, c.d)) continue;
      if (h.hit === 'spin') strike(w, c);
      else if (!guard(c)) {
        c.slow = 100;
        c.safe = 150;
      }
    }
  });
}

/** Quà riêng của bản đồ. */
function treat(w: World, T: Track, slot: number): void {
  const c = w.cars[slot]!;
  if (T.def.treats!.look === 'candy' && roll(w.tick, slot + 31) < 0.3 && !c.safe) {
    if (c.shield) c.shield = 0;
    else c.slow = 75;
    return;
  }
  const [low, high] = TUNE.moneyFlux as [number, number];
  c.flux = Math.min(MAX_FLUX, c.flux + (T.def.treats!.look === 'money' ? low + (high - low) * roll(w.tick, slot + 17) : TUNE.treatFlux));
  if (T.def.treats!.look !== 'star' && T.def.treats!.look !== 'crystal') c.mini = Math.max(c.mini, 0.6);
}
function pick(w: World, slot: number, rank: number, lead: number): number {
  const c = w.cars[slot]!;
  if (!w.cars.some((o) => o.team !== c.team && !retired(o))) return TURBO;
  const back = 0.5 * (rank / (w.cars.length - 1)) + 0.5 * Math.min(1, (lead - c.prog) / 150);
  const odds = Object.entries(ODDS).map(([id, [a, b]]) => [Number(id), a + (b - a) * back] as const);
  let left = roll(w.tick, slot + 1) * odds.reduce((n, o) => n + o[1], 0);
  for (const [id, n] of odds) if ((left -= n) < 0) return id;
  return BALL;
}
function crates(w: World, T: Track, air: Air, rank: number[]): void {
  const lead = Math.max(...w.cars.map((c) => (retired(c) ? -Infinity : c.prog)));
  const off = T.def.treats?.when && !T.def.treats.when.includes(air.index);
  T.crates.forEach((q, i) => {
    if (w.tick < w.crates[i]! || (q.treat && off)) return;
    const slot = w.cars.findIndex((c) => !c.dead && !c.done && !c.cut && Math.abs(T.along(c.s, q.s)) < 1.7 && Math.abs(c.d - q.d) < 1.6 && c.y < T.roadY(c.s) + 2);
    if (slot < 0) return;
    w.crates[i] = w.tick + (q.treat ? TUNE.treatRest : TUNE.crateRest);
    if (q.treat) return treat(w, T, slot);
    const c = w.cars[slot]!;
    if (c.item) c.flux = Math.min(MAX_FLUX, c.flux + 10);
    else {
      c.item = pick(w, slot, rank[slot]!, lead);
      c.itemAt = w.tick + TUNE.roll;
    }
  });
}

export function step(w: World): void {
  w.tick++;
  const T = trackOf(w.map);
  const air = airOf(T, w.tick);
  const rank: number[] = [];
  order(w).forEach((slot, r) => (rank[slot] = r));
  const late = timeUp(w);
  if (w.haul) w.haul.hits = [];
  const used = w.haul && w.tick > w.go ? grab(w, HOOK) : null;
  w.cars.forEach((c, i) => {
    const gone = c.prog;
    if (c.done || late) cruise(T, c);
    if (c.dead) {
      if (--c.dead === 0) respawn(T, c);
    } else if (w.tick > w.go) drive(w, T, air, i, w.haul ? 0 : rank[i]!, used?.has(i) ?? false);
    // Hết giờ thì xe chỉ chạy cho vui, quãng đường chốt lại.
    if (late) c.prog = gone;
    c.prev = c.btn;
  });
  collide(w);
  things(w, T);
  nature(w, T, air);
  crates(w, T, air, rank);
  if (w.haul) trail(w);
}
