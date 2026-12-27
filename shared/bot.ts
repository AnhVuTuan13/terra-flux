import { angle, BALL, BEE, BOLT, BOOST, DRIFT, foeAhead, GAS, HOOK, hookTarget, ITEM, QUAKE, SHIELD, speedOf, TRAP, TUNE, TURBO, WALL, type World } from './sim.ts';
import { ANCHORS, along, CRATES, GAP, pointAt } from './track.ts';

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** Số giả ngẫu nhiên 0..1 đổi theo từng quãng thời gian. */
const dice = (slot: number, t: number): number => {
  const v = Math.sin(slot * 127.1 + t * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Lúc này dùng món đang cầm có ích không. */
function useful(w: World, slot: number, bend: boolean): boolean {
  const c = w.cars[slot]!;
  const foes = w.cars.filter((o) => o.team !== c.team && !o.dead && !o.done);
  switch (c.item) {
    case TURBO:
      return !bend && c.mini <= 0 && !c.boosting;
    case SHIELD:
      return w.things.some((t) => t.team !== c.team && (t.aim === slot || (t.kind === BALL && along(c.s, t.s) > 0 && along(c.s, t.s) < 30)));
    case WALL:
    case TRAP:
      return foes.some((o) => along(c.s, o.s) > 8 && along(c.s, o.s) < 26 && Math.abs(o.d - c.d) < 3);
    case BALL:
      return foes.some((o) => along(o.s, c.s) > 5 && along(o.s, c.s) < 40 && Math.abs(o.d - c.d) < 2.2);
    case BEE:
      return foeAhead(w, slot, 90) >= 0;
    case QUAKE:
      return foes.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < TUNE.quakeRange - 2);
    case BOLT:
      return foes.some((o) => o.prog > c.prog);
    default:
      return false;
  }
}

/** Xe máy lái. skill 0..1; ease: đang bỏ xa người chơi thì thả ga cho dễ đuổi. */
export function think(w: World, slot: number, skill: number, ease = false): void {
  const c = w.cars[slot]!;
  if (c.dead || c.done) return;
  const v = speedOf(c);
  const beat = Math.floor(w.tick / 90);
  const look = 7 + v * 0.42;
  const ahead = pointAt(c.s + look);
  // Ôm phía trong cua, đường thẳng thì mỗi xe một làn và lách gờ chắn.
  let lane = ahead.k ? Math.sign(ahead.k) * 3.6 : (dice(slot, beat >> 1) - 0.5) * 9;
  if (!c.item) {
    let near = 50;
    CRATES.forEach((q, i) => {
      const gap = along(q.s, c.s);
      const far = gap + Math.abs(q.d - c.d) * 2;
      if (gap < 6 || far >= near || w.crates[i]! > w.tick + 20 || dice(slot, i >> 2) > 0.5 + skill * 0.5) return;
      near = far;
      lane = q.d;
    });
  }
  for (const b of w.things) {
    if (b.kind !== WALL && b.kind !== TRAP) continue;
    const gap = along(b.s, c.s);
    if (b.team !== c.team && gap > 0 && gap < 26 && Math.abs(b.d - lane) < 4.6 && dice(slot, b.id) < 0.45 + skill * 0.4) lane = b.d > 0 ? b.d - 5.2 : b.d + 5.2;
  }
  const p = pointAt(c.s + look, clamp(lane, -5.5, 5.5));
  const want = clamp(angle(Math.atan2(p.x - c.x, p.z - c.z) - c.yaw) * 3.4, -2.4, 2.4);
  const side = -Math.sign(want);
  let btn = 0;
  const bend = Math.abs(pointAt(c.s + 10).k) > 1 / 34;
  let steer: number;
  if (c.drift) {
    steer = (clamp((-want * c.drift - TUNE.driftTurn) / TUNE.driftBend, -1, 1)) * c.drift;
    if (-want * c.drift > 0.15 && c.driftT < 2.4) btn |= DRIFT;
  } else {
    steer = clamp(-want / 1.0, -1, 1);
    if (bend && v > 20 && Math.abs(want) > 0.8 && dice(slot, beat + 5) < 0.4 + skill * 0.6) {
      btn |= DRIFT;
      steer = side;
    }
  }
  if (v < (ease ? 22.5 : 24 + skill * 5) || c.boosting) btn |= GAS;
  if (v < 8 && Math.abs(want) > 1.6) btn |= GAS;

  const t = hookTarget(w, slot);
  const toGap = along(GAP.from, c.s);
  if (c.hook) btn |= HOOK;
  else if (t?.hook === 1) {
    if (ANCHORS[t.id]!.kind === 'sky' ? dice(slot, beat) < 0.6 || c.flux < 25 : dice(slot, beat + 9) < 0.25 + skill * 0.4) btn |= HOOK;
  } else if (t && c.flux > 45 && w.tick % 50 === slot * 6 && dice(slot, w.tick) < 0.3 + skill * 0.3) btn |= HOOK;

  const near = toGap > 0 && toGap < 34;
  if (near ? c.flux > 8 : !ease && !ahead.k && !bend && (c.boosting ? c.flux > 20 : c.flux > 62)) btn |= BOOST;
  // Cầm quá lâu mà chưa có dịp thì cứ dùng.
  if (c.item && w.tick > c.itemAt + 20 && w.tick % 24 === slot * 3 && dice(slot, w.tick) < 0.35 + skill * 0.5 && (w.tick > c.itemAt + 720 || useful(w, slot, bend))) btn |= ITEM;
  c.steer = Math.round(steer * 100) / 100;
  c.btn = btn;
}
