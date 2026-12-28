import { depotX, HAUL, YARDS } from '../../shared/haul.ts';
import { isYard, MAPS, type MapPick, type YardId, type YardPick } from '../../shared/maps.ts';
import { trackOf } from '../../shared/track.ts';
import { TEAM_COLORS } from './teams.ts';
import { THEMES } from './themes.ts';

export const mapName = (m: MapPick | YardPick): string => (m === 'any' ? 'Ngẫu nhiên' : MAPS[m].name);

/** Mỗi ảnh một mã riêng: màu nền trùng mã với ảnh đang bị ẩn thì sẽ không hiện. */
let uid = 0;

const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
/** Ảnh nhỏ của sân mở, nhìn từ trên xuống. */
function field(id: YardId): string {
  const { posts, stacks, spots } = YARDS[id];
  const look = THEMES[id];
  const { halfX, halfZ, depotR } = HAUL;
  return `<svg viewBox="-133 -104 266 208" aria-hidden="true"><rect x="-133" y="-104" width="266" height="208" fill="${look.card[1]}"/><rect x="${-halfX}" y="${-halfZ}" width="${halfX * 2}" height="${halfZ * 2}" rx="10" fill="${css(look.road[0])}" stroke="#fff" stroke-width="7"/>${posts.map(([x, z, r]) => `<circle cx="${x}" cy="${z}" r="${r + 2}" fill="#7ed04b"/>`).join('')}${stacks.map(([x, z, hx, hz]) => `<rect x="${x - hx}" y="${z - hz}" width="${hx * 2}" height="${hz * 2}" rx="2" fill="#ff9d3c"/>`).join('')}${spots.slice(0, 4).map(([x, z]) => `<rect x="${x - 6}" y="${z - 6}" width="12" height="12" rx="2" fill="#ffd23f"/>`).join('')}${[0, 1].map((t) => `<circle cx="${depotX(t)}" cy="0" r="${depotR + 5}" fill="${css(TEAM_COLORS[t]!)}"/>`).join('')}</svg>`;
}

/** Ảnh nhỏ: hình vòng đua trên nền màu của bản đồ. */
function picture(m: MapPick | YardPick): string {
  if (isYard(m)) return field(m);
  if (m === 'any') return '<svg viewBox="0 0 92 72" aria-hidden="true"><rect width="92" height="72" fill="#17324a"/><text x="46" y="52" font-size="44" font-weight="900" text-anchor="middle" fill="#ffc414">?</text></svg>';
  uid++;
  const T = trackOf(m);
  const n = 90;
  const p = Array.from({ length: n }, (_, i) => T.pointAt((i / n) * T.length));
  const xs = p.map((q) => q.x);
  const zs = p.map((q) => q.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const k = Math.min(74 / (x1 - x0), 56 / (z1 - z0));
  const d = p.map((q) => `${(46 - (q.x - (x0 + x1) / 2) * k).toFixed(1)} ${(36 - (q.z - (z0 + z1) / 2) * k).toFixed(1)}`).join('L');
  const [a, b] = THEMES[m].card;
  return `<svg viewBox="0 0 92 72" aria-hidden="true"><defs><linearGradient id="g${uid}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="92" height="72" fill="url(#g${uid})"/><path d="M${d}Z" fill="none" stroke="#17324a" stroke-width="8" stroke-linejoin="round"/><path d="M${d}Z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/></svg>`;
}

/** Ô nhỏ có số chặng, dùng cho bốn bản đồ của giải. */
export function stageCard(m: MapPick, n: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.innerHTML = picture(m);
  const no = document.createElement('b');
  no.textContent = String(n);
  const name = document.createElement('small');
  name.textContent = mapName(m);
  b.append(no, name);
  b.setAttribute('aria-label', `Chặng ${n}: ${mapName(m)}`);
  return b;
}

/** Nút giới thiệu một bản đồ: tên, thử thách, lợi thế. */
export function mapCard(m: MapPick | YardPick): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'mapcard';
  b.dataset.map = m;
  b.innerHTML = picture(m);
  const text = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = mapName(m);
  text.append(name);
  const lines = m === 'any' ? [['', 'Mỗi trận một bản đồ khác']] : [['Khó: ', MAPS[m].threat], ['Lợi: ', MAPS[m].boon]];
  for (const [head, body] of lines) {
    const s = document.createElement('small');
    const h = document.createElement('b');
    h.textContent = head!;
    s.append(h, body!);
    text.append(s);
  }
  b.append(text);
  return b;
}
