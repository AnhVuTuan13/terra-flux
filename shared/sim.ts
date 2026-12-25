import { ANCHORS, GAP, HALF_WIDTH, LENGTH, along, inGap, locate, pointAt, roadY, wrap } from './track.ts';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const LAPS = 3;
export const COUNTDOWN = 4 * TICK_RATE;
export const MAX_FLUX = 100;

export const GAS = 1;
export const BRAKE = 2;
export const DRIFT = 4;
export const BOOST = 8;
export const HOOK = 16;
export const WALL = 32;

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
  wallCost: 30,
  hookCost: 12,
  hookRange: 34,
  wallLife: 7 * TICK_RATE,
};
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
  wallCd: number;
  /** Tick và độ mạnh của cú va gần nhất. */
  bumpAt: number;
  bump: number;
  dead: number;
  ground: number;
  done: number;
  slip: number;
  boosting: number;
  team: number;
}
export interface Wall {
  id: number;
  s: number;
  d: number;
  born: number;
  slot: number;
  team: number;
}
export interface World {
  tick: number;
  go: number;
  nextWall: number;
  cars: Car[];
  walls: Wall[];
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const angle = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

export function createWorld(teams: number[]): World {
  const cars = teams.map((team, i): Car => {
    const s = wrap(-7 - i * 4.2);
    const d = i % 2 ? 3.2 : -3.2;
    const p = pointAt(s, d);
    return {
      x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, yaw: p.yaw, yawV: 0, s, d, prog: s - LENGTH,
      flux: 30, steer: 0, btn: 0, prev: 0, st: 0, drift: 0, driftT: 0, mini: 0,
      hook: 0, hookId: 0, hookL: 0, hookT: 0, hookCd: 0, wallCd: 0,
      bumpAt: -99, bump: 0, dead: 0, ground: 1, done: 0, slip: 0, boosting: 0, team,
    };
  });
  return { tick: 0, go: COUNTDOWN, nextWall: 1, cars, walls: [] };
}

/** Chỉ số xe theo thứ hạng, đầu bảng trước. */
export function order(w: World): number[] {
  return w.cars.map((_, i) => i).sort((a, b) => {
    const p = w.cars[a]!;
    const q = w.cars[b]!;
    if (p.done || q.done) return (p.done || Infinity) - (q.done || Infinity) || a - b;
    return q.prog - p.prog || a - b;
  });
}

export const speedOf = (c: Car): number => c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);

/** Thứ sẽ bị móc nếu bấm ngay lúc này. */
export function hookTarget(w: World, slot: number): { hook: 1 | 2; id: number } | null {
  const c = w.cars[slot]!;
  if (c.dead || c.done) return null;
  for (let i = 0; i < ANCHORS.length; i++) {
    const a = ANCHORS[i]!;
    if (along(c.s, a.from) >= 0 && along(a.to, c.s) > 4) return { hook: 1, id: i };
  }
  const fx = Math.sin(c.yaw);
  const fz = Math.cos(c.yaw);
  let best = TUNE.hookRange;
  let id = -1;
  w.cars.forEach((o, i) => {
    if (i === slot || o.dead || o.done) return;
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
  if (c.hook) c.hookCd = 45;
  c.hook = 0;
  if (bonus) c.mini = Math.max(c.mini, bonus);
}

function hit(w: World, c: Car, power: number): void {
  if (power < 3) return;
  if (w.tick - c.bumpAt > 24) c.flux = Math.min(MAX_FLUX, c.flux + Math.min(8, power));
  c.bumpAt = w.tick;
  c.bump = power;
}

/** Xe đã về đích tự chạy chậm theo tim đường. */
function cruise(c: Car): void {
  const p = pointAt(c.s + 12, c.d * 0.8);
  const want = angle(Math.atan2(p.x - c.x, p.z - c.z) - c.yaw);
  c.steer = clamp(-want * 2.5, -1, 1);
  c.btn = speedOf(c) < 16 ? GAS : 0;
}

function drive(w: World, slot: number, rank: number): void {
  const c = w.cars[slot]!;
  const pressed = c.btn & ~c.prev;
  if (c.hookCd) c.hookCd--;
  if (c.wallCd) c.wallCd--;
  if (c.mini > 0) c.mini -= DT;

  let fx = Math.sin(c.yaw);
  let fz = Math.cos(c.yaw);
  const vf0 = c.vx * fx + c.vz * fz;
  c.st += clamp(c.steer - c.st, -DT * TUNE.steerIn, DT * TUNE.steerIn);
  c.flux = Math.min(MAX_FLUX, c.flux + (1.2 + rank * 0.8) * DT);

  // Móc kéo.
  if (pressed & HOOK && !c.hook && !c.hookCd) {
    const t = hookTarget(w, slot);
    if (t) {
      c.hook = t.hook;
      c.hookId = t.id;
      c.hookT = 0;
      c.drift = 0;
      if (t.hook === 1) {
        const a = ANCHORS[t.id]!;
        c.hookL = Math.hypot(a.x - c.x, a.z - c.z);
      } else c.flux -= TUNE.hookCost;
    } else c.hookCd = 12;
  } else if (c.hook && !(c.btn & HOOK)) release(c, c.hook === 1 && c.hookT > 0.5 ? 0.5 : 0);
  if (c.hook) c.hookT += DT;

  // Dựng gờ chắn phía sau, đổi lại bị khựng một nhịp.
  if (pressed & WALL && !c.wallCd && c.flux >= TUNE.wallCost && c.ground) {
    const s = wrap(c.s - 5.5);
    if (!inGap(s)) {
      c.flux -= TUNE.wallCost;
      c.wallCd = 60;
      w.walls.push({ id: w.nextWall++, s, d: clamp(c.d, -HALF_WIDTH + WALL_HALF, HALF_WIDTH - WALL_HALF), born: w.tick, slot, team: c.team });
      c.vx *= 0.86;
      c.vz *= 0.86;
    }
  }

  // Luồng gió sau xe trước.
  c.slip = 0;
  for (let i = 0; i < w.cars.length; i++) {
    const o = w.cars[i]!;
    if (i === slot || o.dead) continue;
    const gap = along(o.s, c.s);
    if (gap > 3 && gap < 15 && Math.abs(o.d - c.d) < 1.8 && vf0 > 18) c.slip = 1;
  }
  if (c.slip) c.flux = Math.min(MAX_FLUX, c.flux + 4 * DT);

  c.boosting = c.btn & BOOST && c.flux > (c.boosting ? 0 : 4) && !c.done ? 1 : 0;
  if (c.boosting) c.flux = Math.max(0, c.flux - TUNE.boostCost * DT);
  const push = c.boosting || c.mini > 0;
  const top = (push ? TUNE.boostTop : TUNE.top) + (c.slip ? 2.5 : 0) + Math.min(5, rank) * 0.25 + (c.hook === 2 ? 7 : 0);

  // Drift.
  if (!c.drift && c.btn & DRIFT && Math.abs(c.steer) > 0.3 && vf0 > 14 && c.ground && !c.hook) {
    c.drift = Math.sign(c.steer);
    c.driftT = 0;
  }
  if (c.drift && (!(c.btn & DRIFT) || vf0 < 9)) {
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
    if (ANCHORS[c.hookId]!.kind === 'sky') turn = angle(pointAt(c.s).yaw - c.yaw) * 4;
  }
  c.yawV += (turn - c.yawV) * DT * TUNE.yawIn;
  c.yaw += c.yawV * DT;

  // Lực dọc và độ bám ngang.
  fx = Math.sin(c.yaw);
  fz = Math.cos(c.yaw);
  let vf = c.vx * fx + c.vz * fz;
  let vr = -c.vx * fz + c.vz * fx;
  if (c.ground) {
    if (push) vf += (vf < top ? TUNE.boostAccel * (1 - vf / (top * 1.15)) : -12) * DT;
    else if (c.btn & GAS) vf += (vf < top ? TUNE.accel * (1 - (vf / top) * 0.86) : -9) * DT;
    else if (!(c.btn & BRAKE)) vf -= clamp(vf, -1, 1) * 5 * DT;
    if (c.btn & BRAKE) vf = vf > 0 ? Math.max(0, vf - TUNE.brake * DT) : Math.max(-TUNE.reverse, vf - 14 * DT);
    const before = Math.hypot(vf, vr);
    vr *= Math.exp(-(c.drift ? TUNE.driftGrip : TUNE.grip) * DT);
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
    c.flux = Math.min(MAX_FLUX, c.flux + TUNE.driftFlux * DT * clamp(Math.abs(vr) / 7, 0.3, 1));
  }
  c.vx = vf * fx - vr * fz;
  c.vz = vf * fz + vr * fx;
  if (c.ground === 0) c.vy -= TUNE.gravity * DT;

  if (c.hook === 1) swing(c);
  else if (c.hook === 2) tow(w, c);

  c.x += c.vx * DT;
  c.z += c.vz * DT;
  const at = locate(c.x, c.z, c.s);
  c.prog += along(at.s, c.s);
  c.s = at.s;
  c.d = at.d;
  fence(w, c);
  floor(w, c);
  if (!c.done && c.prog >= LAPS * LENGTH) c.done = w.tick;
}

/** Đu quanh bóng bay: dây giữ khoảng cách nhưng không làm mất tốc độ. */
function swing(c: Car): void {
  const a = ANCHORS[c.hookId]!;
  if (along(a.to, c.s) < 0) {
    release(c, 0.7);
    return;
  }
  c.flux = Math.min(MAX_FLUX, c.flux + TUNE.swingFlux * DT);
  if (a.kind === 'sky') {
    const p = pointAt(c.s);
    const lift = roadYSmooth() + 2.6;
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
const roadYSmooth = (): number => roadY(GAP.to + 1);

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

function fence(w: World, c: Car): void {
  const p = pointAt(c.s);
  const rx = -Math.cos(p.yaw);
  const rz = Math.sin(p.yaw);
  const limit = HALF_WIDTH - 1 - 0.42 * Math.abs(Math.sin(c.yaw) * rx + Math.cos(c.yaw) * rz);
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

function floor(w: World, c: Car): void {
  const hole = inGap(c.s);
  const g = roadY(c.s);
  if (hole) c.ground = 0;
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
  } else if (c.y < roadY(GAP.to + 1) - 9) {
    c.dead = 60;
    c.drift = 0;
    release(c, 0);
  } else if (!hole && c.y <= g - 0.9) {
    // Rơi trúng vách vực: dừng lại rồi rơi tiếp.
    c.vx = c.vz = 0;
    c.x = pointAt(GAP.to - 1.2, c.d).x;
    c.z = pointAt(GAP.to - 1.2, c.d).z;
    c.s = GAP.to - 1.2;
  }
}

function respawn(c: Car): void {
  const s = GAP.to + 5;
  const p = pointAt(s, clamp(c.d, -5, 5));
  c.prog += along(s, c.s);
  Object.assign(c, { s, x: p.x, y: p.y, z: p.z, yaw: p.yaw, yawV: 0, vx: Math.sin(p.yaw) * 12, vz: Math.cos(p.yaw) * 12, vy: 0, ground: 1 });
  c.flux = Math.max(0, c.flux - 15);
}

function collide(w: World): void {
  const cs = w.cars;
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i]!;
      const b = cs[j]!;
      if (a.dead || b.dead || Math.abs(a.y - b.y) > 1.5 || Math.abs(a.x - b.x) > 3 || Math.abs(a.z - b.z) > 3) continue;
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
    }
  }
}

function crash(w: World): void {
  w.walls = w.walls.filter((b) => {
    if (w.tick - b.born > TUNE.wallLife) return false;
    if (w.tick - b.born < 10) return true;
    for (const c of w.cars) {
      if (c.team === b.team || c.dead || c.y > roadY(c.s) + 1.5) continue;
      if (Math.abs(along(c.s, b.s)) > 1.9 || Math.abs(c.d - b.d) > WALL_HALF + 0.8) continue;
      c.vx *= 0.3;
      c.vz *= 0.3;
      c.vy = 5;
      c.ground = 0;
      c.drift = 0;
      release(c, 0);
      c.bumpAt = w.tick;
      c.bump = 14;
      return false;
    }
    return true;
  });
}

export function step(w: World): void {
  w.tick++;
  const rank: number[] = [];
  order(w).forEach((slot, r) => (rank[slot] = r));
  w.cars.forEach((c, i) => {
    if (c.done) cruise(c);
    if (c.dead) {
      if (--c.dead === 0) respawn(c);
    } else if (w.tick > w.go) drive(w, i, rank[i]!);
    c.prev = c.btn;
  });
  collide(w);
  crash(w);
}
