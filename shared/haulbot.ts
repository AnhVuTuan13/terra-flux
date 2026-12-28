import { BLOCKS, boxNear, CARRIED, depotX, HAUL, loadOf, LYING, WAITING, type Box } from './haul.ts';
import { angle, BOOST, BRAKE, DRIFT, GAS, HOOK, speedOf, type Car, type World } from './sim.ts';

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const dice = (slot: number, t: number): number => {
  const v = Math.sin(slot * 127.1 + t * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Xe đối phương chở hàng gần hơn chừng này thì đáng đuổi. */
const HUNT = 50;
/** Kẹt quá chừng này tick thì lùi, lùi trong chừng này tick. */
const STUCK = 90;
const BACK = 45;
/** Trí nhớ của máy lái, chỉ có ở máy chủ. */
const memory = new WeakMap<World, { still: number; back: number }[]>();

type Aim = { x: number; z: number; box?: Box; foe?: Car };

/** Giây để xe tới (x, z), tính cả quay đầu. */
function reach(c: Car, x: number, z: number): number {
  const turn = Math.abs(angle(Math.atan2(x - c.x, z - c.z) - c.yaw));
  return Math.hypot(x - c.x, z - c.z) / 28 + turn * 0.6;
}
const home = (team: number, x: number, z: number, kind: number): number => Math.hypot(depotX(team) - x, z) / (30 * HAUL.top[kind]!);

/** Chia việc cho cả đội: tối đa nửa đội đi cản, mỗi kiện một xe. Xe nào tự tính cũng ra cùng một kết quả. */
export function jobs(w: World, team: number): Map<number, Aim> {
  const h = w.haul!;
  const out = new Map<number, Aim>();
  const mates = w.cars.flatMap((c, i) => (c.team === team && !c.dead ? [i] : []));
  const free = new Set(mates.filter((i) => !loadOf(w, i)));
  const hunts = h.boxes
    .filter((b) => b.state === CARRIED && w.cars[b.by]!.team !== team)
    .flatMap((b) => {
      const foe = w.cars[b.by]!;
      const left = home(foe.team, foe.x, foe.z, b.kind);
      return [...free].flatMap((i) => {
        const c = w.cars[i]!;
        const far = Math.hypot(foe.x - c.x, foe.z - c.z);
        const t = Math.min(1.2, far / 34);
        const [x, z] = [foe.x + foe.vx * t, foe.z + foe.vz * t];
        return far < HUNT && reach(c, x, z) < left + 0.4 ? [{ i, foe, x, z, cost: reach(c, x, z) / HAUL.points[b.kind]! }] : [];
      });
    })
    .sort((a, b) => a.cost - b.cost || a.i - b.i);
  const hunted = new Set<Car>();
  for (const q of hunts) {
    if (hunted.size >= Math.floor(mates.length / 2)) break;
    if (!free.has(q.i) || hunted.has(q.foe)) continue;
    hunted.add(q.foe);
    free.delete(q.i);
    out.set(q.i, { x: q.x, z: q.z, foe: q.foe });
  }
  const picks = h.boxes
    .filter((b) => b.state === LYING || (b.state === WAITING && b.spot >= 0))
    .flatMap((b) => [...free].map((i) => ({ i, b, gain: HAUL.points[b.kind]! / (Math.max(reach(w.cars[i]!, b.x, b.z), b.state === WAITING ? (b.at - w.tick) / 60 : 0) + home(team, b.x, b.z, b.kind) + 0.5) })))
    .sort((a, b) => b.gain - a.gain || a.i - b.i);
  const taken = new Set<Box>();
  for (const q of picks) {
    if (!free.has(q.i) || taken.has(q.b)) continue;
    taken.add(q.b);
    free.delete(q.i);
    out.set(q.i, { x: q.b.x, z: q.b.z, box: q.b });
  }
  // Hết việc thì về giữa sân đợi, mỗi xe một chỗ.
  for (const i of free) out.set(i, { x: 0, z: (mates.indexOf(i) - (mates.length - 1) / 2) * 24 });
  return out;
}

/** Điểm cần nhắm để tới (x, z) mà không đâm khối cản hay kho đối phương. */
function around(c: Car, x: number, z: number): [number, number] {
  const dx = x - c.x;
  const dz = z - c.z;
  const far = Math.hypot(dx, dz) || 1;
  const [ux, uz] = [dx / far, dz / far];
  let best = Infinity;
  let to: [number, number] = [x, z];
  for (const [bx, bz, r] of [...BLOCKS.map(([a, b]) => [a, b, HAUL.blockR + 3.5] as const), [depotX(1 - c.team), 0, HAUL.depotR + 3] as const]) {
    const along = (bx - c.x) * ux + (bz - c.z) * uz;
    const off = (bx - c.x) * uz - (bz - c.z) * ux;
    if (along < 0 || along > far + r || along > best || Math.abs(off) > r) continue;
    best = along;
    // Lách sang bên gần hơn.
    const side = off > 0 ? -1 : 1;
    to = [bx + uz * side * (r + 1.5), bz - ux * side * (r + 1.5)];
  }
  return to;
}

/** Máy lái cho Cargo Clash. skill 0..1. */
export function haulThink(w: World, slot: number, skill: number): void {
  const c = w.cars[slot]!;
  if (c.dead || c.done) return;
  c.steer = 0;
  c.btn = 0;
  if (w.tick < w.go) return;
  let mind = memory.get(w);
  if (!mind) memory.set(w, (mind = w.cars.map(() => ({ still: 0, back: 0 }))));
  const me = mind[slot]!;
  const v = speedOf(c);
  const load = loadOf(w, slot);
  const job: Aim = load ? { x: depotX(c.team), z: 0 } : jobs(w, c.team).get(slot)!;

  me.still = Math.abs(v) < 2.5 ? me.still + 1 : 0;
  if (me.still > STUCK) {
    me.still = 0;
    me.back = BACK;
  }
  const off = (x: number, z: number): number => angle(Math.atan2(x - c.x, z - c.z) - c.yaw);
  if (me.back > 0) {
    me.back--;
    c.btn = BRAKE;
    // Đang lùi thì bẻ ngược lái để đầu xe quay về phía cần tới.
    c.steer = Math.sign(off(job.x, job.z)) || 1;
    return;
  }

  let [x, z] = job.foe ? [job.x, job.z] : around(c, job.x, job.z);
  if (load) {
    // Có xe đối phương chắn trước mặt thì tạt sang bên.
    for (const o of w.cars) {
      const far = Math.hypot(o.x - c.x, o.z - c.z);
      if (o.team === c.team || o.dead || far > 24 || Math.abs(off(o.x, o.z)) > 0.6 || dice(slot, w.tick >> 6) > 0.35 + skill * 0.6) continue;
      const side = off(o.x, o.z) > 0 ? -1 : 1;
      x += Math.cos(c.yaw) * side * 12;
      z -= Math.sin(c.yaw) * side * 12;
      break;
    }
  }
  const want = off(x, z);
  const far = Math.hypot(x - c.x, z - c.z);
  // Vòng cua phải lọt vào khoảng cách còn lại, không thì xe chạy quanh mục tiêu mãi.
  const slack = load ? HAUL.depotR - 2 : job.foe ? 0 : 5;
  const top = Math.abs(want) < 0.12 ? 99 : Math.max(8, (far + slack) / (2 * Math.sin(Math.min(Math.PI / 2, Math.abs(want)))) * (load ? HAUL.turn[load.kind]! : 1));
  // Kiện đang báo trước mà chưa ra thì tới nơi rồi đứng đợi.
  const wait = job.box?.state === WAITING || (!load && !job.box && !job.foe);
  const cruise = Math.min(24 + skill * 6, top, wait ? Math.max(3, far) : 99);
  c.steer = Math.round(clamp(-want * 2.6, -1, 1) * 100) / 100;
  let btn = 0;
  if (v < cruise || c.boosting) btn |= GAS;
  else if (v > cruise + 4) btn |= BRAKE;
  if (Math.abs(want) > 0.9 && v > 18 && far > 25 && dice(slot, w.tick >> 6) < skill) btn |= DRIFT;
  if (!wait && Math.abs(want) < 0.25 && far > 18 && (c.boosting ? c.flux > 12 : c.flux > (load || job.foe ? 35 : 60))) btn |= BOOST;
  // Phản xạ chậm nhanh tùy tay lái; mỗi lần chỉ nhấn một nhịp.
  if (!load && !(c.prev & HOOK) && boxNear(w, slot) >= 0 && dice(slot, w.tick >> 3) < 0.25 + skill * 0.5) btn |= HOOK;
  c.btn = btn;
}
