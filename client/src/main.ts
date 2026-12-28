import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { boxNear, CARRIED, depotX, HAUL, haulLeft, haulWinner, loadOf, WAITING, yardOf } from '../../shared/haul.ts';
import { weatherAt, windAt } from '../../shared/hazards.ts';
import { isYard, MAP_GROUPS, MAP_IDS, YARD_IDS, type MapId, type MapPick, type YardPick } from '../../shared/maps.ts';
import { carsOf, cupTable, DRIVER_IDS, fair, GEAR_IDS, KART_IDS, KIT_IDS, MODES, MOODS, PLACE_POINTS, RULES, STAGES, teamScores, type Look, type Mode, type RoomRow, type Rule } from '../../shared/net.ts';
import { BEE, BRAKE, deadline, DRIFT, DT, GAS, hookTarget, LAPS, nextCull, order, retired, settled, speedOf, timeUp, WALL, type World } from '../../shared/sim.ts';
import type { Track } from '../../shared/track.ts';
import { Sound } from './audio.ts';
import { CARS } from './cars.ts';
import { DRIVERS } from './drivers.ts';
import { GEARS, KITS } from './gear.ts';
import { Input } from './input.ts';
import { ITEMS } from './items.ts';
import { Kart } from './kart.ts';
import { Link } from './link.ts';
import { loading, paint, sleep } from './loading.ts';
import { mapCard, mapName, stageCard } from './mapcard.ts';
import { colorOf, INTRO, RaceView } from './race.ts';
import { cupNow, END_SONG, isSad, LEVELS, outcome, raceSong } from './music.ts';
import { ruleCard } from './rulecard.ts';
import { Scenery } from './scenery.ts';
import { TEAM_COLORS } from './teams.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

// ---------- Cảnh ----------
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('c'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight();
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 130 });
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);
const sound = new Sound();
const view = new RaceView(scene, sound);
let scenery!: Scenery;
let T!: Track;
/** Đổi cảnh sang bản đồ khác; đang đúng bản đồ rồi thì thôi. */
function travel(id: MapId): void {
  if (scenery?.T.id === id) return;
  scenery?.dispose();
  scenery = new Scenery(scene, sun, id);
  T = scenery.T;
  view.place(scenery);
  measure();
  stand();
}
/** Dịch trước shader của mọi vật, kể cả vật đang ẩn; để tới lúc hiện ra mới dịch thì hình khựng giữa trận. */
async function warm(): Promise<void> {
  try {
    await Promise.race([renderer.compileAsync(scene, camera), sleep(20_000)]);
  } catch {
    // Dịch trước không được thì tới lúc vẽ mới dịch.
  }
}
/** Lớn hơn 0 là đang dựng cảnh: vòng lặp đứng yên, để khỏi vẽ vật chưa dịch xong shader. */
let still = 0;
let goal: MapId = 'xuan';
/** Đổi cảnh phía sau trang đầu và phòng chờ. Chọn liên tiếp nhiều bản đồ thì chỉ dựng cái cuối. */
async function visit(id: MapId): Promise<void> {
  goal = id;
  if (still || scenery?.T.id === id) return;
  still++;
  $('busy').hidden = false;
  try {
    // go() vào trận trong lúc này thì goal đã là bản đồ của trận.
    while (scenery?.T.id !== goal) {
      await paint();
      travel(goal);
      await warm();
    }
  } finally {
    still--;
    $('busy').hidden = true;
  }
}
const link = new Link();
const input = new Input($('pad'));

function resize(): void {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
/** Đồ họa thấp cho máy không có card rời: bỏ bóng đổ, vẽ ít điểm ảnh hơn. Luật đua không đổi. */
let low = localStorage.getItem('tf-gfx') === '0';
let ratio = 1;
function setGraphics(): void {
  ratio = low ? Math.min(devicePixelRatio, 1) * 0.75 : Math.min(devicePixelRatio, 1.5);
  sun.castShadow = !low;
  renderer.setPixelRatio(ratio);
  resize();
}
setGraphics();

// ---------- Màn hình chọn ----------
/** Bốn bộ sưu tập, phối tự do với nhau. */
const RACKS: Record<keyof Look, { label: string; ids: readonly string[]; info: (id: string) => { name: string; note?: string; dot?: number } }> = {
  driver: { label: 'Nhân vật', ids: DRIVER_IDS, info: (id) => ({ name: DRIVERS[id as Look['driver']].name, dot: DRIVERS[id as Look['driver']].skin }) },
  kart: { label: 'Xe', ids: KART_IDS, info: (id) => CARS[id as Look['kart']] },
  gear: { label: 'Đồ nhân vật', ids: GEAR_IDS, info: (id) => GEARS[id as Look['gear']] },
  kit: { label: 'Phụ kiện xe', ids: KIT_IDS, info: (id) => KITS[id as Look['kit']] },
};
const SHELVES = Object.keys(RACKS) as (keyof Look)[];
const saved = (k: keyof Look): string => {
  const v = localStorage.getItem(`tf-${k}`);
  return v && RACKS[k].ids.includes(v) ? v : RACKS[k].ids[0]!;
};
let look = Object.fromEntries(SHELVES.map((k) => [k, saved(k)])) as unknown as Look;
const nameBox = $<HTMLInputElement>('name');
nameBox.value = localStorage.getItem('tf-name') ?? '';
nameBox.placeholder = 'Tay đua';
let shown: Kart | null = null;
function stand(): void {
  // Ở cảng thì đứng giữa bãi hàng, để camera không nằm đè lên container.
  const p = T.pointAt(T.id === 'cang' ? 96 : T.field ? 64 : 12);
  shown?.root.position.set(p.x, p.y, p.z);
}
function wear(next: Look): void {
  look = next;
  for (const k of SHELVES) localStorage.setItem(`tf-${k}`, look[k]);
  const [strong, small] = $('who').children;
  strong!.textContent = `${DRIVERS[look.driver].name}, ${CARS[look.kart].name}`;
  small!.textContent = `Đồ ${GEARS[look.gear].name}${look.kit === 'none' ? '' : `, xe gắn đồ ${KITS[look.kit].name}`}`;
  for (const b of $('racks').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === look[shelf]));
  shown?.dispose();
  shown = new Kart(look, 0xffc414, 1);
  stand();
  scene.add(shown.root);
}
let shelf: keyof Look = 'driver';
function browse(k: keyof Look): void {
  shelf = k;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === k));
  $('racks').replaceChildren(
    ...RACKS[k].ids.map((id) => {
      const b = document.createElement('button');
      const { name, note, dot } = RACKS[k].info(id);
      const strong = document.createElement('strong');
      if (dot !== undefined) {
        const i = document.createElement('i');
        i.style.setProperty('--t', css(dot));
        strong.append(i);
      }
      strong.append(name);
      b.append(strong);
      if (note) {
        const small = document.createElement('small');
        small.textContent = note;
        b.append(small);
      }
      b.dataset.id = id;
      b.setAttribute('aria-pressed', String(id === look[k]));
      b.onclick = () => wear({ ...look, [k]: id });
      return b;
    }),
  );
  $('racks').scrollTop = 0;
}
for (const k of SHELVES) {
  const b = document.createElement('button');
  b.textContent = RACKS[k].label;
  b.dataset.id = k;
  b.onclick = () => browse(k);
  $('tabs').append(b);
}
/** Góc xem: khi đua chỉ thấy xe từ phía sau, nên cho xem trước. */
let behind = false;
function turnView(on: boolean): void {
  behind = on;
  $('turn').textContent = on ? 'Xem phía trước' : 'Xem phía sau';
}
function dressing(on: boolean): void {
  $('dress').hidden = !on;
  $('home').hidden = $('rooms').hidden = on;
  turnView(false);
  if (on) browse(shelf);
  (on ? $('dressed') : $('who')).focus({ preventScroll: true });
}
$('who').onclick = () => dressing(true);
$('dressed').onclick = () => dressing(false);
$('turn').onclick = () => turnView(!behind);
$('dice').onclick = () => wear(Object.fromEntries(SHELVES.map((k) => [k, RACKS[k].ids[Math.floor(Math.random() * RACKS[k].ids.length)]!])) as unknown as Look);
turnView(false);

type Screen = 'menu' | 'lobby' | 'race';
function go(to: Screen): void {
  document.body.dataset.screen = to;
  $('menu').hidden = to !== 'menu';
  $('lobby').hidden = to !== 'lobby';
  $('hud').hidden = to !== 'race';
  $('end').hidden = true;
  if (shown) shown.root.visible = to !== 'race';
  if (to !== 'race') {
    view.show(false);
    pauseBox.close();
    sound.drive(0, false, false, false, false);
    sound.music.duck(false);
    sound.music.heat(false);
    sound.music.rush(false);
    sound.music.play('playful');
  }
  if (to === 'menu') {
    showPlace();
    void refresh();
  }
}
const pauseBox = $<HTMLDialogElement>('menu2');
const note = (m: string): void => void ($('note').textContent = m);

/** Chế độ đang chọn ở trang đầu. */
let rule = (localStorage.getItem('tf-rule') as Rule | null) ?? 'race';
if (!Object.hasOwn(RULES, rule)) rule = 'race';

// Số máy đua cùng khi chơi một mình: 0 đến 7, người chơi tự chọn.
let bots = Number(localStorage.getItem('tf-bots') ?? 3);
if (!Number.isInteger(bots) || bots < 0 || bots > 7) bots = 3;
function setBots(n: number): void {
  bots = n;
  localStorage.setItem('tf-bots', String(n));
  // Chế độ cần đối thủ thì luôn có ít nhất một máy.
  const least = RULES[rule].teams - 1;
  $('botn').textContent = n > least ? `${n} máy` : least ? `${least} máy` : 'không có máy';
  $<HTMLButtonElement>('less').disabled = n <= least;
  $<HTMLButtonElement>('more').disabled = n === 7;
}
$('less').onclick = () => setBots(bots - 1);
$('more').onclick = () => setBots(Math.max(bots, RULES[rule].teams - 1) + 1);

// ---------- Bản đồ ----------
let place = (localStorage.getItem('tf-map') as MapPick | null) ?? 'xuan';
if (place !== 'any' && !MAP_IDS.includes(place)) place = 'xuan';
/** Sân của Tranh hàng, nhớ riêng với bản đồ đua. */
let yard: YardPick = 'san';
const oldYard = localStorage.getItem('tf-yard');
if (oldYard === 'any' || isYard(oldYard)) yard = oldYard;
const mapBox = $<HTMLDialogElement>('maps');
/** Một ô trong bảng chọn. */
function pickCard<T extends MapPick | YardPick>(id: T, now: T, done: (m: T) => void): HTMLButtonElement {
  const b = mapCard(id);
  b.setAttribute('aria-pressed', String(id === now));
  b.onclick = () => {
    mapBox.close();
    done(id);
  };
  return b;
}
/** Bảng chọn bản đồ dùng chung cho trang đầu, lúc tạo phòng và trong phòng chờ. */
function chooseMap(now: MapPick, done: (m: MapPick) => void, stage?: { n: number; all: (maps: MapPick[]) => void }): void {
  $('maps-l').textContent = stage ? `Bản đồ chặng ${stage.n}` : 'Chọn bản đồ';
  const sets: [string, MapPick[]][] = [...MAP_GROUPS.filter((g) => g.maps.length === STAGES).map((g): [string, MapPick[]] => [g.name, g.maps]), ['Ngẫu nhiên', Array.from({ length: STAGES }, () => 'any' as const)]];
  $('sets').hidden = !stage;
  $('sets').replaceChildren(
    ...sets.map(([name, maps]) => {
      const b = document.createElement('button');
      b.textContent = `Cả 4 chặng: ${name}`;
      b.onclick = () => {
        mapBox.close();
        stage?.all(maps);
      };
      return b;
    }),
  );
  const card = (id: MapPick): HTMLButtonElement => pickCard(id, now, done);
  $('mapgrid').replaceChildren(
    ...MAP_GROUPS.flatMap((g) => {
      const h = document.createElement('h3');
      const s = document.createElement('small');
      s.textContent = g.note;
      h.append(g.name, s);
      return [h, ...g.maps.map(card)];
    }),
    card('any'),
  );
  mapBox.showModal();
}
function chooseYard(now: YardPick, done: (m: YardPick) => void): void {
  $('maps-l').textContent = 'Chọn sân';
  $('sets').hidden = true;
  $('mapgrid').replaceChildren(...([...YARD_IDS, 'any'] as const).map((id) => pickCard<YardPick>(id, now, done)));
  mapBox.showModal();
}
/** Vẽ bốn ô chặng. Chọn bản đồ đang nằm ở ô khác thì hai ô đổi chỗ, nên không bao giờ trùng. */
function stageRow(box: HTMLElement, maps: MapPick[], can: boolean, done: (maps: MapPick[]) => void): void {
  box.replaceChildren(
    ...maps.map((m, i) => {
      const b = stageCard(m, i + 1);
      b.disabled = !can;
      b.onclick = () =>
        chooseMap(
          m,
          (to) => {
            const next = maps.map((q) => (q === to && to !== 'any' ? m : q));
            next[i] = to;
            done(next);
          },
          { n: i + 1, all: done },
        );
      return b;
    }),
  );
}
const ruleBox = $<HTMLDialogElement>('rules');
/** Bảng chọn chế độ, dùng chung cho trang đầu và phòng chờ. */
function chooseRule(now: Rule, done: (r: Rule) => void): void {
  $('rulegrid').replaceChildren(
    ...(Object.keys(RULES) as Rule[]).map((r) => {
      const b = ruleCard(r);
      b.setAttribute('aria-pressed', String(r === now));
      b.onclick = () => {
        ruleBox.close();
        done(r);
      };
      return b;
    }),
  );
  ruleBox.showModal();
}
$('rulex').onclick = () => ruleBox.close();
/** Đã mở xong game chưa. */
let up = false;
let four: MapPick[] = Array.from({ length: STAGES }, () => 'any' as const);
try {
  const old = JSON.parse(localStorage.getItem('tf-stages') ?? '') as MapPick[];
  if (old.every((m) => m === 'any' || MAP_IDS.includes(m)) && fair(old)) four = old;
} catch {
  // chưa chọn bao giờ
}
function setFour(maps: MapPick[]): void {
  four = maps;
  localStorage.setItem('tf-stages', JSON.stringify(maps));
  stageRow($('stages'), maps, true, setFour);
}
function setRule(r: Rule): void {
  rule = r;
  localStorage.setItem('tf-rule', r);
  $('rulenow').replaceChildren(...ruleCard(r).childNodes);
  $('mapnow').hidden = r === 'cup';
  $('botn').closest<HTMLElement>('.field')!.hidden = r === 'cargo';
  $('stages').hidden = r !== 'cup';
  setBots(bots);
  showPlace();
}
/** Thẻ bản đồ ở trang đầu và cảnh phía sau. */
function showPlace(): void {
  const m = rule === 'cargo' ? yard : place;
  $('mapnow').replaceChildren(...mapCard(m).childNodes);
  if (up && m !== 'any') void visit(m);
}
$('rulenow').onclick = () => chooseRule(rule, setRule);
setFour(four);
setRule(rule);
function setPlace(m: MapPick): void {
  place = m;
  localStorage.setItem('tf-map', m);
  showPlace();
}
function setYard(m: YardPick): void {
  yard = m;
  localStorage.setItem('tf-yard', m);
  showPlace();
}
$('mapnow').onclick = () => (rule === 'cargo' ? chooseYard(yard, setYard) : chooseMap(place, setPlace));
$('mapx').onclick = () => mapBox.close();

// ---------- Vào trận, vào phòng ----------
function enter(extra: { join?: string; pass?: string; room?: string; map?: MapPick; yard?: YardPick; practice?: boolean; bots?: number; rule?: Rule; maps?: MapPick[] }): void {
  sound.wake();
  note('');
  const name = nameBox.value.trim();
  localStorage.setItem('tf-name', name);
  link.open({ t: 'hello', name: name || 'Tay đua', ...look, loads: true, ...extra });
}
$('solo').onclick = () => enter({ practice: true, bots, map: place, yard, rule, maps: four });

const makeBox = $<HTMLDialogElement>('make');
$('create').onclick = () => {
  $<HTMLInputElement>('rname').placeholder = nameBox.value.trim() ? `Phòng của ${nameBox.value.trim()}` : 'Phòng của tôi';
  makeBox.showModal();
};
$('makex').onclick = () => makeBox.close();
$<HTMLFormElement>('makef').onsubmit = (e) => {
  e.preventDefault();
  makeBox.close();
  const room = $<HTMLInputElement>('rname');
  enter({ room: room.value.trim() || room.placeholder, pass: $<HTMLInputElement>('rpass').value.trim(), map: place, yard, rule, maps: four });
};

const passBox = $<HTMLDialogElement>('ask');
let asking = '';
function askPass(code: string, m: string): void {
  asking = code;
  $('askcode').textContent = code;
  $('askm').textContent = m;
  $<HTMLInputElement>('pass').value = '';
  if (!passBox.open) passBox.showModal();
}
$('askx').onclick = () => passBox.close();
$<HTMLFormElement>('askf').onsubmit = (e) => {
  e.preventDefault();
  const pass = $<HTMLInputElement>('pass').value.trim();
  if (!pass) return;
  passBox.close();
  enter({ join: asking, pass });
};
$<HTMLFormElement>('join').onsubmit = (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>('code').value.trim().toUpperCase();
  if (code.length === 4) enter({ join: code });
  else note('Mã phòng gồm 4 chữ cái.');
};

/** Mở bằng link mời thì vào thẳng phòng. Người mới chưa có tên thì đặt tạm theo nhân vật. */
function accept(code: string): void {
  $<HTMLInputElement>('code').value = code;
  if (!nameBox.value.trim()) nameBox.value = `${DRIVERS[look.driver].name} ${10 + Math.floor(Math.random() * 90)}`;
  enter({ join: code });
}
let copied = 0;
$('invite').onclick = async () => {
  const url = `${location.origin}/?phong=${link.room!.code}`;
  try {
    // Điện thoại thì mở bảng chia sẻ để gửi thẳng qua Zalo, Messenger.
    if (matchMedia('(pointer: coarse)').matches && navigator.share) return await navigator.share({ title: 'TERRA-FLUX', text: 'Vào đua với mình!', url });
    await navigator.clipboard.writeText(url);
  } catch (e) {
    if ((e as Error).name !== 'AbortError') prompt('Chép link này gửi cho bạn bè:', url);
    return;
  }
  $('invite').textContent = 'Đã chép, dán cho bạn bè nhé!';
  clearTimeout(copied);
  copied = window.setTimeout(() => ($('invite').textContent = 'Chép link mời'), 2500);
};

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
let rows: { row: RoomRow; until: number; time: HTMLElement }[] = [];
let rowKey = '';
function listRooms(list: RoomRow[]): void {
  const now = performance.now();
  // Chỉ dựng lại khi có gì đổi ngoài đồng hồ, để không mất chỗ đang bấm hay đang cuộn.
  const key = JSON.stringify(list.map((r) => ({ ...r, left: 0 })));
  if (key === rowKey && rows.length === list.length) {
    rows.forEach((q, i) => (q.until = now + list[i]!.left * 1000));
    return tickRooms();
  }
  rowKey = key;
  $('empty').hidden = list.length > 0;
  $('empty').textContent = 'Chưa có phòng nào. Bấm Tạo phòng để mở phòng đầu tiên.';
  $('rcount').textContent = list.length ? String(list.length) : '';
  rows = [];
  $('list').replaceChildren(
    ...list.map((r) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      const full = r.people >= r.max;
      b.disabled = full;
      const name = document.createElement('strong');
      name.textContent = r.name;
      const code = document.createElement('code');
      code.textContent = r.code;
      const lock = document.createElement('span');
      lock.className = 'lock';
      if (r.locked) lock.innerHTML = LOCK;
      lock.append(r.locked ? 'Có mật khẩu' : 'Vào tự do');
      lock.classList.toggle('free', !r.locked);
      const info = document.createElement('small');
      info.textContent = [r.rule && r.rule !== 'race' && RULES[r.rule].label, r.rule === 'cup' ? `${STAGES} bản đồ` : mapName(r.rule === 'cargo' ? (r.yard ?? 'san') : r.pick), MODES[r.mode].label].filter(Boolean).join(' · ');
      const seats = document.createElement('em');
      seats.textContent = `${r.people}/${r.max}`;
      const time = document.createElement('small');
      time.className = 'time';
      b.append(name, code, info, seats, lock, time);
      b.onclick = () => (r.locked ? askPass(r.code, `${r.name} có mật khẩu.`) : enter({ join: r.code }));
      li.append(b);
      rows.push({ row: r, until: now + r.left * 1000, time });
      return li;
    }),
  );
  tickRooms();
}
function tickRooms(): void {
  const now = performance.now();
  for (const { row, until, time } of rows) {
    const left = clock(Math.max(0, until - now) / 1000);
    time.textContent = row.racing ? (row.people < row.max ? 'Đang đua, vào xem' : 'Đang đua') : row.people ? `Đang chờ, còn ${left}` : `Trống, còn ${left}`;
  }
}
async function refresh(): Promise<void> {
  if (document.body.dataset.screen !== 'menu' || document.hidden) return;
  try {
    const r = await fetch('/rooms');
    listRooms((await r.json()) as RoomRow[]);
  } catch {
    rowKey = '';
    rows = [];
    $('list').replaceChildren();
    $('empty').hidden = false;
    $('empty').textContent = 'Không lấy được danh sách phòng. Đang thử lại.';
  }
}
setInterval(() => void refresh(), 3000);
document.addEventListener('visibilitychange', () => void refresh());
let closeAt = 0;
setInterval(() => {
  tickRooms();
  $('lleft').textContent = clock(Math.max(0, closeAt - performance.now()) / 1000);
}, 1000);

function leave(): void {
  link.close();
  clearTimeout(lostTimer);
  lostBox.close();
  go('menu');
}
$('out').onclick = $('quit').onclick = $('equit').onclick = leave;
link.onError = (m, ask) => {
  leave();
  if (ask) askPass(ask, m);
  else note(m);
};
link.onClose = () => {
  clearTimeout(lostTimer);
  lostBox.close();
  go('menu');
  note('Mất kết nối với máy chủ. Thử lại nhé.');
};

// ---------- Rớt mạng ----------
const lostBox = $<HTMLDialogElement>('lost');
let lostTimer = 0;
link.onLost = (lost) => {
  clearTimeout(lostTimer);
  if (!lost) {
    lostBox.close();
    if (link.room?.racing) say('Đã vào lại trận!');
    return;
  }
  const r = link.room;
  $('lostm').textContent = !r ? 'Đang vào lại phòng của bạn.' : !r.racing ? 'Đang nối lại. Chỗ của bạn được giữ 20 giây.' : r.you < 0 ? 'Đang nối lại để xem tiếp.' : r.code ? 'Đang nối lại. Máy lái tạm xe của bạn, chỗ được giữ 60 giây.' : 'Đang nối lại. Trận đấu dừng đợi bạn.';
  // Đứt chớp nhoáng thì thôi, khỏi hiện bảng.
  lostTimer = window.setTimeout(() => {
    pauseBox.close();
    mapBox.close();
    ruleBox.close();
    if (!lostBox.open) lostBox.showModal();
  }, 400);
};
lostBox.oncancel = (e) => e.preventDefault();
$('lostx').onclick = leave;
/**
 * Tải lại trang thì vào lại chỗ cũ. Chỉ ghi khóa lúc trang khuất đi và xóa khi hiện lại:
 * nhân đôi thẻ cũng chép theo bộ nhớ này, để sẵn khóa thì thẻ mới sẽ giành mất chỗ.
 */
const keep = (on: boolean): void => {
  if (on && link.key) sessionStorage.setItem('tf-key', link.key);
  else sessionStorage.removeItem('tf-key');
};
addEventListener('pagehide', () => keep(true));
document.addEventListener('visibilitychange', () => keep(document.hidden));

function switches(): void {
  for (const id of ['sound', 'sound2']) $(id).textContent = `Tiếng động: ${sound.on ? 'bật' : 'tắt'}`;
  for (const id of ['music', 'music2']) $(id).textContent = `Nhạc: ${LEVELS[sound.music.level]}`;
  for (const id of ['touch', 'touch2']) $(id).textContent = `Phím ảo: ${$('pad').hidden ? 'tắt' : 'bật'}`;
  for (const id of ['net1', 'net2']) $(id).textContent = `Ping và khung hình: ${$('net').hidden ? 'tắt' : 'bật'}`;
  for (const id of ['gfx', 'gfx2']) $(id).textContent = `Đồ họa: ${low ? 'thấp' : 'cao'}`;
  document.body.classList.toggle('touching', !$('pad').hidden);
}
$('pad').hidden = (localStorage.getItem('tf-touch') ?? (matchMedia('(pointer: coarse)').matches ? '1' : '0')) !== '1';
$('sound').onclick = $('sound2').onclick = () => {
  sound.wake();
  sound.toggle();
  switches();
};
$('music').onclick = $('music2').onclick = () => {
  sound.wake();
  sound.music.cycle();
  switches();
};
// Trình duyệt chỉ cho phát nhạc sau cú bấm đầu tiên.
for (const e of ['pointerup', 'keydown'] as const) addEventListener(e, () => sound.wake(), { once: true });
$('net').hidden = localStorage.getItem('tf-net') === '0';
$('net1').onclick = $('net2').onclick = () => {
  $('net').hidden = !$('net').hidden;
  localStorage.setItem('tf-net', $('net').hidden ? '0' : '1');
  switches();
};
$('gfx').onclick = $('gfx2').onclick = () => {
  low = !low;
  localStorage.setItem('tf-gfx', low ? '0' : '1');
  setGraphics();
  void warm();
  slow = 0;
  switches();
};
$('touch').onclick = $('touch2').onclick = () => {
  $('pad').hidden = !$('pad').hidden;
  localStorage.setItem('tf-touch', $('pad').hidden ? '0' : '1');
  switches();
};
switches();
input.onPause = () => {
  if (document.body.dataset.screen !== 'race' || !$('end').hidden) return;
  if (pauseBox.open) pauseBox.close();
  else pauseBox.showModal();
};
$('pause').onclick = () => input.onPause();
$('go').onclick = () => pauseBox.close();
$('again').onclick = $('start').onclick = () => link.say({ t: 'start' });
/** Dừng giữa giải là mất hết điểm nên phải bấm hai lần. */
let sure = 0;
$('tolobby').onclick = () => {
  if (midCup() && performance.now() > sure) {
    sure = performance.now() + 3000;
    $('tolobby').textContent = 'Bấm lần nữa để dừng';
    window.setTimeout(() => ($('tolobby').textContent = midCup() ? 'Dừng giải' : 'Về phòng chờ'), 3000);
    return;
  }
  sure = 0;
  link.say({ t: 'lobby' });
};
/** Đang trong giải và còn chặng sau. */
const midCup = (): boolean => !!link.room?.cup && link.room.cup.stage < STAGES - 1;

// ---------- Phòng chờ ----------
let watchers = 0;
for (const [m, v] of Object.entries(MODES)) {
  const b = document.createElement('button');
  b.textContent = v.label;
  b.dataset.m = m;
  b.onclick = () => link.say({ t: 'mode', mode: m as Mode });
  $('modes').append(b);
}
link.onRoom = () => {
  const r = link.room!;
  if (!r.racing) document.body.classList.remove('watching');
  // Báo cho người đang đua biết có bạn vừa vào xem.
  if (r.racing && link.world && r.watch.length > watchers) say(`${r.watch.at(-1)} vào xem, ${r.cup ? 'hết giải' : 'trận sau'} sẽ đua`, false, 2600);
  watchers = r.watch.length;
  if (r.racing) {
    if (!link.world) begin = true;
    // Trang đang ẩn thì không dựng cảnh được, đừng bắt mọi người đợi.
    if (begin && document.hidden) link.say({ t: 'ready', n: r.race });
    return;
  }
  if (document.body.dataset.screen !== 'lobby') go('lobby');
  const host = r.you === r.host;
  const people = r.seats.filter((s) => s.kind === 'man').length;
  const machines = r.seats.filter((s) => s.kind === 'bot').length;
  const spare = r.seats.length - people - machines;
  // Phía sau phòng chờ là cảnh của bản đồ sắp đua.
  const cargo = r.rule === 'cargo';
  // Máy chủ bản cũ chưa có chọn sân.
  const ground = r.yard ?? 'san';
  const first = cargo ? ground : r.rule === 'cup' ? r.maps[0]! : r.pick;
  if (first !== 'any') void visit(first);
  closeAt = performance.now() + r.left * 1000;
  $('lleft').textContent = clock(r.left);
  $('lname').textContent = r.name;
  $('llock').hidden = !r.locked;
  $('lmap').replaceChildren(...mapCard(cargo ? ground : r.pick).childNodes);
  $<HTMLButtonElement>('lmap').disabled = !host || (cargo && !r.yard);
  $('lmap').onclick = () => (cargo ? chooseYard(ground, (to) => link.say({ t: 'yard', yard: to })) : chooseMap(r.pick, (map) => link.say({ t: 'map', map })));
  $('lrule').classList.toggle('slim', r.rule === 'cup');
  $('lmap').hidden = r.rule === 'cup';
  $('lstages').hidden = r.rule !== 'cup';
  stageRow($('lstages'), r.maps, host, (maps) => link.say({ t: 'maps', maps }));
  $('lrule').replaceChildren(...ruleCard(r.rule).childNodes);
  $<HTMLButtonElement>('lrule').disabled = !host;
  $('lrule').onclick = () => chooseRule(r.rule, (q) => link.say({ t: 'rule', rule: q }));
  if (!host) {
    mapBox.close();
    ruleBox.close();
  }
  $('lcode').textContent = r.code;
  $('lhint').textContent = `${people} người${machines ? `, ${machines} máy` : ', không có máy'}. Gửi link mời hoặc mã cho bạn bè để cùng vào; ${cargo ? 'máy ngồi vào chỗ trống khi bắt đầu' : 'chỗ trống thì bỏ trống'}. ${host ? '' : 'Đợi chủ phòng bắt đầu.'}`;
  $('fill').hidden = !host || !spare || cargo;
  $('clear').hidden = !host || !machines || cargo;
  for (const b of $('modes').children as HTMLCollectionOf<HTMLButtonElement>) {
    b.setAttribute('aria-pressed', String(b.dataset.m === r.mode));
    b.disabled = !host || people > carsOf(r.rule, b.dataset.m as Mode) || (cargo && b.dataset.m === 'solo');
  }
  $('start').hidden = !host;
  const lack = !cargo && new Set(r.seats.filter((s) => s.kind !== 'none').map((s) => s.team)).size < RULES[r.rule].teams;
  $<HTMLButtonElement>('start').disabled = lack;
  $('start').textContent = lack ? 'Cần thêm đối thủ' : r.rule === 'cup' ? 'Bắt đầu giải' : cargo ? 'Bắt đầu trận' : 'Bắt đầu đua';
  const teams = new Map<number, HTMLElement>();
  r.seats.forEach((s, i) => {
    const t = s.team;
    const key = r.mode === 'solo' ? i % 2 : t;
    let box = teams.get(key);
    if (!box) {
      box = document.createElement('div');
      box.className = 'team';
      box.style.setProperty('--t', r.mode === 'solo' ? '#9fb4c2' : css(TEAM_COLORS[t]!));
      teams.set(key, box);
    }
    const b = document.createElement('button');
    b.className = `seat${i === r.you ? ' me' : ''}`;
    b.dataset.i = String(i);
    b.style.setProperty('--t', css(colorOf(r, i)));
    const dot = document.createElement('i');
    const who = document.createElement('small');
    who.textContent = i === r.you ? 'bạn' : s.kind === 'none' ? (cargo ? 'máy vào khi bắt đầu' : 'bấm để ngồi') : s.away ? 'mất mạng, đang đợi' : DRIVERS[s.driver].name;
    b.append(dot, s.kind === 'none' ? 'Trống' : s.kind === 'bot' ? `Máy ${s.name}` : s.name, who);
    b.disabled = s.kind !== 'none';
    b.classList.toggle('free', s.kind === 'none');
    b.onclick = () => link.say({ t: 'seat', slot: i });
    const line = document.createElement('div');
    line.className = 'line';
    line.append(b);
    if (host && s.kind !== 'man' && !cargo) {
      const on = s.kind === 'none';
      const x = document.createElement('button');
      x.textContent = on ? '+ Máy' : 'Bỏ';
      x.setAttribute('aria-label', `${on ? 'Thêm máy' : 'Bỏ máy'} ở chỗ ${i + 1}`);
      x.onclick = () => link.say({ t: 'bot', slot: i, on });
      line.append(x);
    }
    box.append(line);
  });
  $('seats').replaceChildren(...teams.values());
};

for (const [id, on] of [['fill', true], ['clear', false]] as const) {
  $(id).onclick = () => link.room?.seats.forEach((s, slot) => {
    if (s.kind === (on ? 'none' : 'bot')) link.say({ t: 'bot', slot, on });
  });
}

// ---------- Biểu cảm ----------
const mood = (n: number): void => link.say({ t: 'mood', n });
for (const box of document.querySelectorAll<HTMLElement>('.moods')) {
  MOODS.forEach((m, n) => {
    const b = document.createElement('button');
    const key = document.createElement('b');
    key.textContent = String(n + 1);
    b.append(key, m.face);
    b.setAttribute('aria-label', m.name);
    // Đang giữ tay lái mà chạm bằng ngón khác thì trình duyệt không báo click.
    if (box.id === 'moods') b.onpointerdown = () => mood(n);
    else b.onclick = () => mood(n);
    box.append(b);
  });
}
addEventListener('keydown', (e) => {
  const n = Number(/^(?:Digit|Numpad)([1-4])$/.exec(e.code)?.[1] ?? 0);
  if (n && link.room && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && !(e.target instanceof HTMLInputElement)) mood(n - 1);
});
link.onMood = (i, n) => {
  if (link.room?.racing) view.mood(i, n);
  // Trong phòng chờ và bảng kết quả thì hiện ngay trên dòng tên.
  for (const at of document.querySelectorAll(`#${link.room?.racing ? 'elist' : 'seats'} [data-i="${i}"]`)) {
    at.querySelector('.mood')?.remove();
    const s = document.createElement('span');
    s.className = 'mood';
    s.textContent = MOODS[n]?.face ?? '';
    s.onanimationend = () => s.remove();
    at.append(s);
  }
};

// ---------- Bản đồ nhỏ ----------
const map = $<HTMLCanvasElement>('map').getContext('2d')!;
let pts: { x: number; z: number; hole: boolean }[] = [];
let lanes: { x: number; z: number }[][] = [];
const box = { x0: 0, x1: 1, z0: 0, z1: 1 };
let scale = 1;
function measure(): void {
  if (T.field) return;
  pts = Array.from({ length: Math.ceil(T.length / 4) }, (_, i) => ({ ...T.pointAt(i * 4), hole: T.inGap(i * 4) }));
  lanes = T.cuts.map((q) => Array.from({ length: 21 }, (_, i) => q.at(i / 20)));
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  Object.assign(box, { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
  scale = Math.min(170 / (box.x1 - box.x0), 270 / (box.z1 - box.z0));
}
// Trục x ngược để phải trên bản đồ là phải khi nhìn từ trên xuống.
const px = (x: number): number => 100 - (x - (box.x0 + box.x1) / 2) * scale;
const pz = (z: number): number => 150 - (z - (box.z0 + box.z1) / 2) * scale;
/** Bản đồ nhỏ của sân mở: kho đội mình ở dưới, nên phía trên là phía đối phương. */
function drawField(w: World, me: number): void {
  map.clearRect(0, 0, 200, 300);
  const k = 1.24;
  const way = w.cars[me]!.team ? -1 : 1;
  const at = (x: number, z: number): [number, number] => [100 + z * k * way, 150 - x * k * way];
  const dot = (x: number, z: number, r: number, fill: string, edge = '#17324a'): void => {
    map.beginPath();
    map.arc(...at(x, z), r, 0, 7);
    map.fillStyle = fill;
    map.fill();
    map.lineWidth = 3;
    map.strokeStyle = edge;
    map.stroke();
  };
  map.setLineDash([]);
  map.fillStyle = '#17324acc';
  map.strokeStyle = '#fff';
  map.lineWidth = 5;
  map.beginPath();
  map.roundRect(100 - HAUL.halfZ * k, 150 - HAUL.halfX * k, HAUL.halfZ * 2 * k, HAUL.halfX * 2 * k, 10);
  map.fill();
  map.stroke();
  const { posts, stacks } = yardOf(w);
  for (const [x, z, r] of posts) dot(x, z, r * k, '#ffffff88');
  map.fillStyle = '#ffffff88';
  for (const [x, z, hx, hz] of stacks) {
    const [a, b] = at(x, z);
    map.fillRect(a - hz * k, b - hx * k, hz * 2 * k, hx * 2 * k);
  }
  for (const team of [0, 1]) dot(depotX(team), 0, HAUL.depotR * k + 3, css(TEAM_COLORS[team]!), '#fff');
  for (const b of w.haul!.boxes) {
    if (b.state === CARRIED || (b.state === WAITING && b.spot < 0)) continue;
    const [x, y] = at(b.x, b.z);
    const r = b.kind ? 9 : 6;
    map.globalAlpha = b.state === WAITING ? 0.45 : 1;
    map.fillStyle = b.kind ? '#ff5a36' : '#ffd23f';
    map.fillRect(x - r, y - r, r * 2, r * 2);
    map.lineWidth = 2;
    map.strokeStyle = '#17212e';
    map.strokeRect(x - r, y - r, r * 2, r * 2);
    map.globalAlpha = 1;
  }
  // Xe đang chở thì có viền vàng.
  w.cars.forEach((c, i) => dot(c.x, c.z, i === me ? 10 : 7, css(colorOf(link.room!, i)), loadOf(w, i) ? '#ffd23f' : i === me ? '#fff' : '#17324a'));
}
function drawMap(w: World, me: number): void {
  if (w.haul) return drawField(w, me);
  map.clearRect(0, 0, 200, 300);
  for (const [width, color] of [[17, '#17324acc'], [11, '#ffffff']] as const) {
    map.lineWidth = width;
    map.strokeStyle = color;
    map.lineCap = map.lineJoin = 'round';
    map.beginPath();
    let pen = false;
    for (const p of [...pts, pts[0]!]) {
      if (p.hole) pen = false;
      else if (pen) map.lineTo(px(p.x), pz(p.z));
      else {
        map.moveTo(px(p.x), pz(p.z));
        pen = true;
      }
    }
    map.stroke();
  }
  // Đường tắt: nét đứt.
  map.lineWidth = 6;
  map.strokeStyle = '#ff8fc6';
  map.setLineDash([9, 10]);
  for (const l of lanes) {
    map.beginPath();
    for (const p of l) map.lineTo(px(p.x), pz(p.z));
    map.stroke();
  }
  map.setLineDash([]);
  const dots = w.cars.map((c, i) => ({ c, i })).filter((q) => !retired(q.c)).sort((a, b) => Number(a.i === me) - Number(b.i === me));
  for (const { c, i } of dots) {
    map.beginPath();
    map.arc(px(c.x), pz(c.z), i === me ? 10 : 7, 0, 7);
    map.fillStyle = css(colorOf(link.room!, i));
    map.fill();
    map.lineWidth = 3;
    map.strokeStyle = i === me ? '#17212e' : '#17324a';
    map.stroke();
  }
}

// ---------- Ngồi xem ----------
/** Xe đang được xem khi vào muộn; -1 là chưa chọn. */
let eye = -1;
let held = 0;
/** Xe của mình đã bị loại chưa. */
const fallen = (w: World): boolean => {
  const c = w.cars[link.room!.you];
  return !!c && retired(c);
};
const alive = (w: World): number => w.cars.filter((c) => !retired(c)).length;
function watchCar(i: number): void {
  if (i === eye) return;
  eye = i;
  lastLap = lastLeap = 0;
  view.cut();
}
/** Sang xe kế bên còn trong trận. */
function turnEye(by: number): void {
  const w = link.world;
  if (!w || eye < 0) return;
  let i = eye;
  do i = (i + by + w.cars.length) % w.cars.length;
  while (i !== eye && retired(w.cars[i]!));
  watchCar(i);
}
/** Mới vào thì xem người dẫn đầu; xe đang xem bỏ cuộc hoặc về đích được 3 giây thì sang người còn chạy. */
function follow(w: World, steer: number): number {
  const way = Math.abs(steer) > 0.5 ? Math.sign(steer) : 0;
  if (way && way !== held) turnEye(way);
  held = way;
  const c = w.cars[eye];
  if (!c || retired(c) || (!ended && c.done && w.tick - c.done > 180)) {
    const run = order(w).filter((i) => !w.cars[i]!.done && !retired(w.cars[i]!));
    const next = run.find((i) => link.room!.seats[i]!.kind === 'man') ?? (c && !retired(c) ? eye : (run[0] ?? order(w)[0]!));
    watchCar(next);
  }
  $('watch').querySelector('b')!.textContent = `Đang xem ${link.room!.seats[eye]!.name}`;
  $('watch').querySelector('span')!.textContent = fallen(w) ? `Bạn bị loại ở hạng ${order(w).indexOf(link.room!.you) + 1}` : link.room!.cup ? 'Hết giải bạn vào đua' : 'Trận sau bạn vào đua';
  return eye;
}
$('watch').querySelectorAll('button').forEach((b, i) => (b.onclick = () => turnEye(i ? 1 : -1)));

// ---------- Trong trận ----------
let begin = false;
let lastCount = 9;
let lastLap = 0;
let lastLeap = 0;
let lastCut = 0;
let ended = false;
let started = false;
/** Những xe đã bị loại, để báo khi có thêm; null là chưa xem lần nào. */
let outs: Set<number> | null = null;
/** Báo xe vừa bị loại. */
function tellOuts(w: World): void {
  const now = new Set(w.cars.flatMap((c, i) => (retired(c) ? [i] : [])));
  const fresh = outs ? [...now].filter((i) => !outs!.has(i)) : [];
  outs = now;
  if (!w.every || !fresh.length) return;
  const { you, seats } = link.room!;
  if (fresh.includes(you)) {
    eye = -1;
    pauseBox.close();
    sound.finish(true);
    say(`Bạn bị loại, hạng ${order(w).indexOf(you) + 1}!`, true, 2600);
  } else say(`${seats[fresh[0]!]!.name} bị loại!`, false, 1800);
}
const time = (ticks: number): string => {
  const s = ticks / 60;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
};
let flash = { text: '', bad: false, until: 0 };
const say = (text: string, bad = false, ms = 1300): void => void (flash = { text, bad, until: performance.now() + ms });

/** Số giây còn lại để về đích; 0 khi chưa ai về hoặc đã hết giờ. */
const remain = (w: World): number => {
  const left = deadline(w) - w.tick;
  return Number.isFinite(left) ? Math.max(0, Math.ceil(left / 60)) : 0;
};

/** Bảng điểm và đồng hồ của Tranh hàng; đội mình luôn ở bên trái. */
let sums = '';
function scoreboard(w: World, me: number): void {
  const h = w.haul!;
  const { team } = w.cars[me]!;
  const [a, time, b] = $('score').children as unknown as [HTMLElement, HTMLElement, HTMLElement];
  const { left, extra } = haulLeft(w);
  const sec = Math.ceil(left / 60);
  [a, b].forEach((e, i) => {
    const t = i ? 1 - team : team;
    e.style.setProperty('--t', css(TEAM_COLORS[t]!));
    const text = String(h.score[t]);
    if (e.textContent === text) return;
    // Bảng điểm nhún một cái khi đội đó ghi điểm.
    if (e.textContent && sums) e.animate([{ scale: 1.5 }, { scale: 1 }], 450);
    e.textContent = text;
  });
  sums = h.score.join();
  time.textContent = (extra ? '+' : '') + clock(sec);
  const rush = w.tick > w.go && !h.over && (extra || left <= HAUL.rush);
  time.classList.toggle('hot', rush);
  $('left').textContent = extra && !h.over ? 'Hòa! Đội nào ghi điểm trước thì thắng' : '';
  if (rush && sound.music.level) {
    const top = haulWinner(w);
    void sound.music.load(END_SONG[top < 0 ? 'draw' : top === team ? 'win' : 'lose']);
  }
  sound.music.rush(rush);
}

function hud(w: World, me: number): void {
  const c = w.cars[me]!;
  const load = loadOf(w, me);
  const near = c.hook || w.tick < w.go ? undefined : w.haul?.boxes[boxNear(w, me)];
  const o = order(w);
  $('rank').children[0]!.textContent = String(o.indexOf(me) + 1);
  const left0 = alive(w);
  $('rank').children[1]!.textContent = `/${w.every ? left0 : w.cars.length}`;
  const lap = Math.min(LAPS, Math.max(1, Math.floor(c.prog / T.length) + 1));
  $('lap').textContent = `${w.every ? `Còn ${left0}/${w.cars.length} xe` : `Vòng ${lap}/${LAPS}`} · ${time(Math.max(0, (c.done || Math.min(w.tick, deadline(w))) - w.go)).slice(0, -1)}`;
  $('rank').hidden = w.cars.length < 2 || !!w.haul;
  // Có xe về đích rồi thì báo các xe sau còn bao lâu.
  const wait = remain(w);
  const cut = w.every && w.tick > w.go && !settled(w) ? Math.ceil(nextCull(w) / 60) : 0;
  $('left').textContent = cut ? `Loại xe cuối sau ${cut}` : wait > 0 && !c.done ? `Còn ${wait} giây để về đích` : '';
  $('left').classList.toggle('hot', cut > 0 && cut <= 5);
  if (w.haul) scoreboard(w, me);
  if (cut !== lastCut && cut > 0 && cut <= 3) sound.count(false);
  lastCut = cut;
  // Xe cuối bảng trong các xe còn lại: sắp bị loại.
  const risk = cut && cut <= 10 ? o[left0 - 1]! : -1;
  if (!w.every && !w.haul && lap > lastLap && lastLap) {
    sound.lap();
    say(lap === LAPS ? 'Vòng cuối!' : `Vòng ${lap}`);
    if (lap === LAPS && sound.music.level) void sound.music.load(END_SONG[outcome(w, link.room!.mode, me, link.room!.cup)]);
  }
  lastLap = lap;
  $('speed').children[0]!.textContent = String(Math.round(Math.abs(speedOf(c)) * 3.6));
  const bar = document.querySelector<HTMLElement>('.bar i')!;
  bar.style.transform = `scaleX(${c.flux / 100})`;
  $('flux').classList.toggle('use', c.boosting > 0);

  const left = Math.ceil((w.go - w.tick) / 60);
  // Nhãn chỉ đổi khi sang nhịp mới, để hoạt hình chạy trọn.
  const word = left > 3 ? '' : left > 0 ? String(left) : w.tick - w.go < 50 ? 'GO!' : '';
  if ($('count').textContent !== word) {
    const e = document.createElement('span');
    e.textContent = word;
    e.className = left > 0 ? '' : 'go';
    e.style.setProperty('--c', ['#4dfcd6', '#ffe14d', '#ffa52e', '#ff5a45'][Math.max(0, left)] ?? '#fff');
    $('count').replaceChildren(...(word ? [e] : []));
  }
  if (left !== lastCount && left <= 3 && left >= 0 && lastCount > left) sound.count(left === 0);
  lastCount = left;
  const show = w.tick < (INTRO.turn + 0.5) * 60;
  $('hud').classList.toggle('intro', show);
  if (show) {
    const { cup, rule } = link.room!;
    $('intro').children[0]!.textContent = [cup ? `Chặng ${cup.stage + 1}/${STAGES}` : rule !== 'race' && RULES[rule].label, RULES[rule].brief].filter(Boolean).join(' · ');
    $('intro').children[1]!.textContent = T.def.name;
    $('intro').children[2]!.textContent = T.def.threat;
  }

  const t = c.hook || w.tick < w.go ? null : hookTarget(w, me);
  const toGap = T.gapAhead(c.s);
  // Phím ảo cũng ghi các ký tự này nên lời nhắc dùng chung được.
  const [boostKey, itemKey, hookKey] = ['W', 'K', 'L'];
  skill('boost', c.flux > 4, c.boosting > 0);
  skill('hook', !!t || !!load || !!near, c.hook > 0);
  const does = !w.haul || t || c.hook ? 'Móc' : load ? 'Thả' : near ? 'Móc hàng' : 'Móc';
  if ($('k-hook').querySelector('small')!.textContent !== does) $('k-hook').querySelector('small')!.textContent = $('pad-hook').textContent = does;
  itemSlot(w, me);
  // Phím bên trái sáng lên khi bấm.
  $('m-left').classList.toggle('on', c.steer < -0.1);
  $('m-right').classList.toggle('on', c.steer > 0.1);
  $('m-brake').classList.toggle('on', (c.btn & BRAKE) > 0);
  $('m-drift').classList.toggle('on', (c.btn & DRIFT) > 0);
  const air = weatherAt(T, w.tick);
  const phase = T.def.phases[air.i]!;
  const { cup } = link.room!;
  $('where').textContent = `${cup ? `Chặng ${cup.stage + 1}/${STAGES} · ` : ''}${T.def.name}${phase.name ? ` · ${phase.name} ${Math.ceil(air.left / 60)}` : ''}`;
  if (phase.name && air.t < 3 && w.tick > w.go) say(phase.note, false, 2600);
  let hint = '';
  const tip = view.nature.tip(w, me);
  if (c.leap > lastLeap) {
    if (w.tick - c.leap < 20) {
      say('Nhảy chuẩn!');
      sound.treat(true);
    }
    lastLeap = c.leap;
  } else if (c.leap < 0) lastLeap = 0;
  if (c.done || timeUp(w)) hint = '';
  else if (load) hint = `Chở về kho đội mình, ${HAUL.points[load.kind]} điểm`;
  else if (near) hint = `${hookKey}: móc hàng, ${HAUL.points[near.kind]} điểm`;
  else if (t) hint = `Giữ ${hookKey}: ${t.hook === 1 ? (T.anchors[t.id]!.kind === 'sky' ? 'móc bóng bay qua vực' : 'móc bóng ôm cua') : 'cướp đà xe trước'}`;
  else if (c.hook === 1) hint = 'Giữ để đu';
  else if (tip) hint = tip;
  else if (c.item && w.tick >= c.itemAt) hint = `${itemKey}: ${ITEMS[c.item]!.name}, ${ITEMS[c.item]!.tip}`;
  else if (c.flux > 70 && !c.boosting) hint = `Giữ ${boostKey}: tăng tốc`;
  $('hint').textContent = hint;

  let text = '';
  let bad = false;
  const danger = view.danger(w, me);
  const wild = view.nature.danger(w, me);
  // Báo trước mỗi lần mặt đường sắp lật.
  const turn = T.shifts.find((q) => T.along(q.end, c.s) > 0 && T.along(q.s, c.s) < 55);
  const shift = !turn ? '' : { 90: '➡ Cổng trọng lực: chạy lên tường', 180: '⬆ Cổng trọng lực: lộn ngược', 0: '⬇ Cổng trọng lực: về mặt đất' }[turn.lean] ?? '';
  const away = !w.haul && !c.cut && Math.cos(c.yaw - T.pointAt(c.s).yaw) < -0.3;
  if (w.tick < w.go) text = '';
  else if (performance.now() < flash.until) ({ text, bad } = flash);
  else if (away && !c.done) [text, bad] = ['Sai chiều!', true];
  else if (risk === me && cut <= 6) [text, bad] = ['Bạn đang đứng cuối, vượt lên!', true];
  else if (w.cars.some((q) => q.hook === 2 && q.hookId === me && q.team !== c.team)) [text, bad] = ['Bạn đang bị móc!', true];
  else if (w.things.some((q) => q.kind === BEE && q.aim === me && T.along(c.s, q.s) > 0)) [text, bad] = ['Ong đang đuổi! Tăng tốc hoặc bật khiên', true];
  else if (c.slow) [text, bad] = ['Xe đang bị chậm', true];
  else if (wild && (!danger || wild.far < danger.far)) [text, bad] = [`${wild.text} ${Math.round(wild.far)} m`, true];
  else if (danger) [text, bad] = [`${danger.kind === WALL ? 'Gờ chắn' : 'Vũng nhớt'} phía trước ${Math.round(danger.far)} m`, true];
  else if (shift) text = shift;
  else if (toGap < 80 && !c.hook) text = T.def.low ? `Vực ${Math.round(toGap)} m, trọng lực thấp: giữ thẳng lái, xe tự bay qua` : T.def.leap ? `Vực ${Math.round(toGap)} m: lấy đà, bấm ${boostKey} đúng vạch xanh` : 'Vực phía trước: tăng tốc hoặc móc bóng';
  // Người xem không cần lời nhắc lái xe.
  if (link.room!.you !== me && performance.now() >= flash.until) text = '';
  $('msg').textContent = text;
  $('msg').classList.toggle('bad', bad);

  if (w.tick % 12 === 0) {
    $('board').replaceChildren(
      ...o.map((i, r) => {
        const li = row(i, w.haul ? String(w.haul.men[i]!.points) : `${r + 1}`, me);
        li.classList.toggle('gone', w.every > 0 && retired(w.cars[i]!));
        li.classList.toggle('risk', i === risk);
        return li;
      }),
    );
  }
  drawMap(w, me);
}

/** Ô chiêu góc phải: sẵn sàng hay chưa, đang dùng. */
function skill(id: string, ready: boolean, on: boolean): void {
  const e = $(`k-${id}`);
  e.classList.toggle('ready', ready);
  e.classList.toggle('on', on);
}
let slotKey = '';
function itemSlot(w: World, me: number): void {
  const c = w.cars[me]!;
  const rolling = c.item > 0 && w.tick < c.itemAt;
  skill('item', c.item > 0 && !rolling, false);
  // Lúc vừa nhặt thì các món chạy vòng rồi mới dừng ở món nhận được.
  const show = rolling ? 1 + (Math.floor(w.tick / 4) % 8) : c.item;
  const now = `${show}|${rolling}`;
  if (now === slotKey) return;
  slotKey = now;
  const look = ITEMS[show];
  for (const e of [$('k-item').querySelector('span')!, $('pad-item')]) e.innerHTML = look?.svg ?? 'Đồ';
  $('k-item').querySelector('small')!.textContent = rolling ? '…' : (look?.name ?? 'chưa có đồ');
}

function row(i: number, head: string, me: number, tail = ''): HTMLLIElement {
  const li = document.createElement('li');
  const room = link.room!;
  li.className = i === me ? 'me' : '';
  li.dataset.i = String(i);
  li.style.setProperty('--t', css(colorOf(room, i)));
  const b = document.createElement('b');
  b.textContent = head;
  li.append(b, document.createElement('i'), room.seats[i]!.name + (room.seats[i]!.away ? ' (mất mạng)' : ''));
  if (tail) {
    const s = document.createElement('span');
    s.textContent = tail;
    li.append(s);
  }
  return li;
}

let endKey = '';
/** Tick bắt đầu đếm tới lúc hiện bảng kết quả. */
let endAt = 0;
function results(w: World, me: number): void {
  const late = timeUp(w);
  const room = link.room!;
  const { cup, you } = room;
  const people = late || room.seats.every((s, i) => s.kind !== 'man' || w.cars[i]!.done || retired(w.cars[i]!));
  const seer = you < 0;
  // Người xem và người đã bị loại thì đợi mọi người xong rồi mới hiện kết quả, và nhìn xe thắng.
  const seeing = you !== me;
  if (seeing ? !people : !w.cars[me]!.done && !late) return;
  if (seeing && !ended) watchCar((me = order(w)[0]!));
  const mine = seer ? me : you;
  const c = w.cars[mine]!;
  const how = seer ? 'win' : outcome(w, room.mode, mine, cup);
  if (!ended) {
    ended = true;
    sound.finish(isSad(how));
    sound.music.heat(false);
    // Nhạc đua nhỏ dần, nhường tiếng về đích, rồi mới tới nhạc kết quả.
    sound.music.play(END_SONG[how], 0.7, 1.2);
    pauseBox.close();
    if (seeing) endAt = w.tick;
    else endAt = c.done || deadline(w);
    if (seer) say('Trận đấu kết thúc!', false, 1800);
    else if (!seeing) say(w.haul ? 'Hết giờ!' : w.every ? 'Trụ lại cuối cùng!' : c.done ? 'Về đích!' : 'Hết giờ!', !c.done, 1800);
    sound.music.rush(false);
  }
  if (w.tick - endAt < 110) return;
  const host = you === room.host;
  const more = midCup();
  const rest = cup?.next ? Math.max(0, Math.ceil((cup.next - w.tick) / 60)) : 0;
  $('ewait').textContent =
    more && people ? `Chặng ${cup!.stage + 2}, ${mapName(cup!.maps[cup!.stage + 1]!)}, bắt đầu sau ${rest} giây.`
    : !people ? `Đợi mọi người về đích, còn ${remain(w)} giây.`
    : !settled(w) ? (w.every ? 'Các máy còn lại vẫn đang đua.' : `Đợi máy về đích, còn ${remain(w)} giây.`)
    : host ? ''
    : seer ? 'Đợi chủ phòng bắt đầu trận mới, bạn sẽ vào đua.'
    : 'Đợi chủ phòng bắt đầu trận mới.';
  const o = order(w);
  const all = settled(w);
  const key = `${o.join()}|${w.cars.map((q, i) => `${q.done || retired(q)}${room.seats[i]!.away ?? ''}${room.seats[i]!.name}`).join()}|${room.host}|${all}|${people}`;
  if (key === endKey) return;
  endKey = key;
  $('end').hidden = false;
  $('end').dataset.how = how;
  sound.music.play(END_SONG[how], 0.7);
  const teams = w.cars.map((q) => q.team);
  const solo = room.mode === 'solo';
  const final = !!cup && !more;
  const table = cup ? cupNow(w, room.mode, cup) : null;
  // Loại dần: đội xếp theo xe trụ lâu nhất, không tính điểm.
  const sums = solo ? [] : w.haul ? [0, 1].map((team) => ({ team, note: `${w.haul!.score[team]} điểm` })).sort((a, b) => w.haul!.score[b.team]! - w.haul!.score[a.team]!) : table ? table.map((s) => ({ team: s.id, note: `${s.points} điểm` })) : w.every ? [...new Set(o.map((i) => teams[i]!))].map((team) => ({ team, note: !all ? '' : team === teams[o[0]!] ? 'trụ lại' : 'hết xe' })) : teamScores(o, teams).map((s) => ({ team: s.team, note: `${s.points} điểm` }));
  const place = o.indexOf(mine) + 1;
  const name = (i: number): string => room.seats[i]!.name;
  const wins = final ? 'vô địch' : 'thắng';
  const top = solo ? (final ? table![0]!.id : o[0]!) : sums[0]!.team;
  const wait = !all && (final || !solo || (seer && w.every > 0));
  $('etitle').textContent =
    how === 'draw' || (w.haul && haulWinner(w) < 0) ? 'Hòa!'
    : w.cars.length < 2 ? `Về đích sau ${time(c.done - w.go)}`
    : more ? `Xong chặng ${cup!.stage + 1}/${STAGES}${seer ? '' : `, bạn về thứ ${place}`}`
    : wait ? (seer ? 'Sắp có kết quả' : w.every ? `Bạn bị loại ở hạng ${place}` : `Bạn về thứ ${place}`)
    : solo ? (seer || (final && how !== 'win') ? `${name(top)} ${wins}!` : how === 'win' ? `Bạn ${wins}!` : w.every ? `Bạn bị loại ở hạng ${place}` : how === 'lose' ? 'Bạn thua rồi!' : `Bạn về thứ ${place}`)
    : !seer && top === c.team ? `Đội bạn ${wins}!`
    : seer || final ? `Đội ${top + 1} ${wins}!`
    : 'Đội bạn thua rồi!';
  $('eteams').replaceChildren(
    ...sums.map((s) => {
      const d = document.createElement('div');
      d.style.setProperty('--t', css(TEAM_COLORS[s.team]!));
      const n = document.createElement('span');
      n.textContent = s.note;
      d.append(document.createElement('i'), !seer && s.team === c.team ? 'Đội bạn' : `Đội ${s.team + 1}`, n);
      return d;
    }),
  );
  // Bục nhì, nhất, ba của giải đơn lẻ.
  $('podium').replaceChildren(
    ...(final && solo && all ? [1, 0, 2] : []).flatMap((r) => {
      const s = table![r];
      if (!s) return [];
      const d = document.createElement('div');
      d.style.setProperty('--t', css(colorOf(room, s.id)));
      d.style.setProperty('--h', `${[92, 74, 62][r]}px`);
      d.style.gridColumn = String([2, 1, 3][r]);
      d.style.gridRow = '1';
      const cupIcon = document.createElement('span');
      cupIcon.textContent = ['🏆', '🥈', '🥉'][r]!;
      d.append(cupIcon, name(s.id));
      return [d];
    }),
  );
  const state = (i: number): string => {
    const q = w.cars[i]!;
    const man = w.haul?.men[i];
    if (man) return `${man.sent} kiện · ${man.points} điểm · ${man.knocks} lần húc rơi`;
    if (w.every) return q.done ? 'trụ lại' : q.out ? `${room.seats[i]!.kind === 'none' ? 'bỏ cuộc' : 'bị loại'} lúc ${clock((q.out - w.go) / 60)}` : 'đang đua';
    return q.done ? time(q.done - w.go) : retired(q) ? 'bỏ cuộc' : late ? 'chưa về đích' : 'đang chạy';
  };
  const cells = (list: (string | [string, string])[]): HTMLElement => {
    const s = document.createElement('span');
    s.className = 'cup';
    list.forEach((v, i) => {
      const e = document.createElement(i === list.length - 1 ? 'b' : 'i');
      e.textContent = typeof v === 'string' ? v : v[0];
      if (typeof v !== 'string') e.className = v[1];
      s.append(e);
    });
    return s;
  };
  $('ehead').replaceChildren(...(cup ? [cells(['1', '2', '3', '4', '', 'Tổng'])] : []));
  if (cup) {
    // Mỗi xe một dòng, xếp theo tổng điểm: hạng từng chặng, điểm vừa được, tổng.
    const ranks = [...cup.ranks, o];
    const cars = cupTable(ranks, w.cars.map((_, i) => i));
    $('elist').replaceChildren(
      ...cars.map((s, r) => {
        const li = row(s.id, `${r + 1}`, you);
        const at = cup.maps.map((_, k): string | [string, string] => {
          const p = ranks[k] ? ranks[k].indexOf(s.id) + 1 : 0;
          return p === 1 ? ['1', 'top'] : p ? String(p) : '–';
        });
        li.append(cells([...at, `+${PLACE_POINTS[o.indexOf(s.id)]}`, String(s.points)]));
        return li;
      }),
    );
  } else $('elist').replaceChildren(...o.map((i, r) => row(i, `${r + 1}`, you, solo || w.every || w.haul ? state(i) : `${state(i)} · +${PLACE_POINTS[r]}`)));
  $('again').textContent = more ? `Vào chặng ${cup!.stage + 2} luôn` : cup ? 'Đua giải mới' : w.haul ? 'Đấu lại' : 'Đua lại';
  $('tolobby').textContent = more ? 'Dừng giải' : 'Về phòng chờ';
  $('equit').textContent = cup && more ? 'Rời giải' : 'Rời trận';
  $('again').hidden = !host;
  $('tolobby').hidden = !host || !room.code;
  $<HTMLButtonElement>('again').disabled = $<HTMLButtonElement>('tolobby').disabled = !people;
}

// ---------- Vòng lặp ----------
let last = 0;
let netAt = 0;
let netFrames = 0;
let acc = 0;
let t = 0;
let slow = 0;
let frames = 0;
let yawTo = 0;
let prep = 0;
/** Trước mỗi trận: dựng cảnh, dịch shader, tải nhạc phía sau màn hình tải, rồi báo máy chủ để mọi người cùng bắt đầu. */
async function prepare(): Promise<void> {
  const room = link.room!;
  const mine = ++prep;
  const here = (): boolean => mine === prep && !!link.room?.racing && link.room.race === room.race && !!link.world;
  const cargo = isYard(room.map);
  const open = (): void => loading.show(mapName(room.map), cargo);
  goal = room.map;
  still++;
  document.body.classList.toggle('hauling', cargo);
  $('score').hidden = !cargo;
  $('lap').hidden = cargo;
  // Đấu lại đúng cảnh cũ thì gần như xong ngay, đừng nháy màn hình tải.
  const timer = scenery.T.id === goal ? window.setTimeout(open, 300) : (open(), 0);
  try {
    const song = sound.music.level ? sound.music.load(raceSong(room.map, room.seats.length)) : null;
    loading.step(0.2, cargo ? 'Dựng sân' : 'Dựng đường đua');
    await paint();
    if (!here()) return;
    travel(room.map);
    ended = started = false;
    endKey = sums = '';
    lastCount = 9;
    lastLap = 0;
    eye = -1;
    outs = null;
    lastCut = 0;
    flash.until = 0;
    view.setup(room, link.world!);
    loading.step(0.5, 'Chuẩn bị hình ảnh');
    await paint();
    await warm();
    if (!here()) return;
    go('race');
    sound.music.play('playful');
    sound.music.duck(true);
    // Vẽ thử một hình sau màn che để đưa hết ảnh và khối lên card đồ họa.
    renderer.render(scene, camera);
    loading.step(0.85, 'Tải nhạc');
    if (song) await Promise.race([song, sleep(1500)]);
    link.say({ t: 'ready', n: room.race });
    loading.step(1, room.seats.some((s, i) => s.kind === 'man' && i !== room.you) ? 'Đợi mọi người tải xong' : 'Sẵn sàng');
    while (here() && !link.world!.tick && !link.lost) await sleep(30);
  } finally {
    still--;
    acc = 0;
    clearTimeout(timer);
    if (mine === prep) {
      loading.hide();
      // Rời trận giữa lúc tải: dựng lại cảnh của trang đầu.
      if (!link.room?.racing) void visit(goal);
    }
  }
}
renderer.setAnimationLoop((now) => {
  // Dùng giờ của khung hình, không dùng giờ lúc hàm được gọi: lệch 1 ms cũng làm xe nhìn giật.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  t += dt;
  const w = link.world;
  if (begin && up && w && link.room?.racing) {
    begin = false;
    void prepare();
  }
  if (still) return;
  if (w && link.room?.racing) {
    acc += dt;
    const i = pauseBox.open ? { btn: 0, steer: 0 } : input.read();
    if (acc >= DT) input.taken();
    for (; acc >= DT; acc -= DT) link.tick(i.btn, i.steer);
    const live = link.world!;
    tellOuts(live);
    const seeing = link.room.you < 0 || fallen(live);
    document.body.classList.toggle('watching', seeing);
    const me = seeing ? follow(live, i.steer) : link.room.you;
    view.update(live, acc / DT, link.drawn(acc / DT, dt), me, dt, camera, sun);
    const c = live.cars[me]!;
    // Chờ đèn thì rồ ga theo từng nhịp đếm.
    const left = (live.go - live.tick) / 60;
    const rev = left > 0 && left <= 3 ? 12 * Math.exp(-2.5 * (Math.ceil(left) - left)) : 0;
    const run = !link.lost;
    sound.drive(run ? rev || speedOf(c) : 0, run && (rev > 2 || !!(c.btn & GAS)), run && (c.boosting > 0 || c.mini > 0), run && c.drift !== 0 && c.ground > 0, !c.dead);
    if (!started && live.tick >= live.go) {
      started = true;
      sound.music.duck(false);
      if (!c.done) sound.music.play(raceSong(link.room.map, live.cars.length), 0.3, 0, true);
    }
    if (!c.done) sound.music.heat(c.boosting > 0);
    hud(live, me);
    $('flash').style.opacity = String(view.flash * 0.55);
    results(live, me);
    netFrames++;
    if (now - netAt > 500) {
      $('net').textContent = `${Math.round((netFrames * 1000) / (now - netAt))} khung/giây · ping ${Math.round(link.ping)} ms`;
      netAt = now;
      netFrames = 0;
    }
  } else if (shown) {
    const k = shown.root;
    const choosing = !$('dress').hidden;
    yawTo += ((behind ? Math.PI : 0) - yawTo) * (1 - Math.exp(-dt * 7));
    k.rotation.y = 0.35 + Math.sin(t * 0.4) * 0.5 + yawTo;
    shown.update(dt, { steer: Math.sin(t * 0.9) * 0.5, speed: choosing ? 14 : 4, drift: 0, boost: false });
    const wide = innerWidth > 760;
    const p = k.position;
    camera.fov = 40;
    // Bảng chọn đồ nằm bên trái nên dời xe sang phải.
    const aside = choosing && wide ? -1.1 * (innerHeight < 520 ? 1.45 : 1) : 0;
    camera.position.set(p.x + 0.3 + aside, p.y + 2.1, p.z + (wide ? (choosing ? 6.4 : 8.2) : choosing ? 12.5 : 9));
    camera.lookAt(p.x + aside, p.y + (wide ? 1.25 : choosing ? -1.8 : -0.6), p.z);
    camera.updateProjectionMatrix();
    sun.position.set(p.x + 14, p.y + 30, p.z + 24);
    sun.target.position.copy(p);
  }
  const racing = !!(link.world && link.room?.racing);
  const tick = racing ? link.world!.tick : -1;
  scenery.update(t, dt, camera, tick, racing ? windAt(T, weatherAt(T, tick)) : [0, 0]);
  renderer.render(scene, camera);
  // Máy yếu: khung hình chậm kéo dài thì giảm độ nét, tối đa hai nấc.
  slow = dt > 1 / 42 ? slow + 1 : Math.max(0, slow - 2);
  const least = low ? 0.5 : 0.75;
  if (slow > 120 && ratio > least) {
    ratio = Math.max(least, ratio * 0.75);
    renderer.setPixelRatio(ratio);
    resize();
    slow = 0;
  }
  if (++frames === 40) document.body.dataset.ready = '1';
});
// ---------- Mở đầu ----------
view.cargo.onNews = (text, bad) => say(text, bad, 1600);
async function open(): Promise<void> {
  still++;
  loading.step(0.45, 'Dựng bản đồ');
  await paint();
  goal = rule === 'cargo' ? (yard === 'any' ? 'san' : yard) : place === 'any' ? 'xuan' : place;
  travel(goal);
  wear(look);
  loading.step(0.7, 'Chuẩn bị hình ảnh');
  await paint();
  await warm();
  still--;
  up = true;
  document.body.dataset.up = '1';
  go('menu');
  loading.step(1, 'Sẵn sàng');
  const seatKey = sessionStorage.getItem('tf-key');
  keep(false);
  const invited = new URLSearchParams(location.search).get('phong')?.toUpperCase() ?? '';
  if (location.search) history.replaceState(null, '', location.pathname);
  if (seatKey) link.resume(seatKey);
  else if (/^[A-Z]{4}$/.test(invited)) accept(invited);
  await paint();
  loading.hide();
}
void open();
Object.assign(window, { tf: { link, renderer, camera, view, sound } });
