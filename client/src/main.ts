import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { weatherAt, windAt } from '../../shared/hazards.ts';
import { MAP_GROUPS, MAP_IDS, type MapId, type MapPick } from '../../shared/maps.ts';
import { DRIVER_IDS, GEAR_IDS, KART_IDS, KIT_IDS, MODES, MOODS, PLACE_POINTS, teamScores, type Look, type Mode, type RoomRow } from '../../shared/net.ts';
import { BEE, BRAKE, deadline, DRIFT, DT, GAS, hookTarget, LAPS, order, retired, settled, speedOf, timeUp, WALL, type World } from '../../shared/sim.ts';
import type { Track } from '../../shared/track.ts';
import { Sound } from './audio.ts';
import { CARS } from './cars.ts';
import { DRIVERS } from './drivers.ts';
import { GEARS, KITS } from './gear.ts';
import { Input } from './input.ts';
import { ITEMS } from './items.ts';
import { Kart } from './kart.ts';
import { Link } from './link.ts';
import { mapCard, mapName } from './mapcard.ts';
import { colorOf, INTRO, RaceView, TEAM_COLORS } from './race.ts';
import { END_SONG, isSad, LEVELS, outcome, raceSong } from './music.ts';
import { Scenery } from './scenery.ts';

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
function warm(): void {
  void renderer.compileAsync(scene, camera);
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
  const p = T.pointAt(12);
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
    sound.music.play('playful');
  }
  if (to === 'menu') {
    if (place !== 'any') travel(place);
    void refresh();
  }
}
const pauseBox = $<HTMLDialogElement>('menu2');
const note = (m: string): void => void ($('note').textContent = m);

// Số máy đua cùng khi chơi một mình: 0 đến 7, người chơi tự chọn.
let bots = Number(localStorage.getItem('tf-bots') ?? 3);
if (!Number.isInteger(bots) || bots < 0 || bots > 7) bots = 3;
function setBots(n: number): void {
  bots = n;
  localStorage.setItem('tf-bots', String(n));
  $('botn').textContent = n ? `${n} máy` : 'không có máy';
  $<HTMLButtonElement>('less').disabled = n === 0;
  $<HTMLButtonElement>('more').disabled = n === 7;
}
$('less').onclick = () => setBots(bots - 1);
$('more').onclick = () => setBots(bots + 1);
setBots(bots);

// ---------- Bản đồ ----------
let place = (localStorage.getItem('tf-map') as MapPick | null) ?? 'xuan';
if (place !== 'any' && !MAP_IDS.includes(place)) place = 'xuan';
const mapBox = $<HTMLDialogElement>('maps');
/** Bảng chọn bản đồ dùng chung cho trang đầu, lúc tạo phòng và trong phòng chờ. */
function chooseMap(now: MapPick, done: (m: MapPick) => void): void {
  const card = (id: MapPick): HTMLButtonElement => {
    const b = mapCard(id);
    b.setAttribute('aria-pressed', String(id === now));
    b.onclick = () => {
      mapBox.close();
      done(id);
    };
    return b;
  };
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
function setPlace(m: MapPick): void {
  place = m;
  localStorage.setItem('tf-map', m);
  $('mapnow').replaceChildren(...mapCard(m).childNodes);
  if (m !== 'any') travel(m);
}
$('mapnow').onclick = () => chooseMap(place, setPlace);
$('mapx').onclick = () => mapBox.close();

// ---------- Vào trận, vào phòng ----------
function enter(extra: { join?: string; pass?: string; room?: string; map?: MapPick; practice?: boolean; bots?: number }): void {
  sound.wake();
  note('');
  const name = nameBox.value.trim();
  localStorage.setItem('tf-name', name);
  link.open({ t: 'hello', name: name || 'Tay đua', ...look, ...extra });
}
$('solo').onclick = () => enter({ practice: true, bots, map: place });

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
  enter({ room: room.value.trim() || room.placeholder, pass: $<HTMLInputElement>('rpass').value.trim(), map: place });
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
      info.textContent = `${mapName(r.pick)} · ${MODES[r.mode].label}`;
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
  warm();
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
$('tolobby').onclick = () => link.say({ t: 'lobby' });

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
  document.body.classList.toggle('watching', r.racing && r.you < 0);
  // Báo cho người đang đua biết có bạn vừa vào xem.
  if (r.racing && link.world && r.watch.length > watchers) say(`${r.watch.at(-1)} vào xem, trận sau sẽ đua`, false, 2600);
  watchers = r.watch.length;
  if (r.racing) {
    if (!link.world) begin = true;
    return;
  }
  if (document.body.dataset.screen !== 'lobby') go('lobby');
  const host = r.you === r.host;
  const people = r.seats.filter((s) => s.kind === 'man').length;
  const machines = r.seats.filter((s) => s.kind === 'bot').length;
  const spare = r.seats.length - people - machines;
  if (r.pick !== 'any') travel(r.pick);
  closeAt = performance.now() + r.left * 1000;
  $('lleft').textContent = clock(r.left);
  $('lname').textContent = r.name;
  $('llock').hidden = !r.locked;
  $('lmap').replaceChildren(...mapCard(r.pick).childNodes);
  $<HTMLButtonElement>('lmap').disabled = !host;
  $('lmap').onclick = () => chooseMap(r.pick, (map) => link.say({ t: 'map', map }));
  if (mapBox.open && !host) mapBox.close();
  $('lcode').textContent = r.code;
  $('lhint').textContent = `${people} người${machines ? `, ${machines} máy` : ', không có máy'}. Gửi link mời hoặc mã cho bạn bè để cùng vào; chỗ trống thì bỏ trống. ${host ? '' : 'Đợi chủ phòng bắt đầu.'}`;
  $('fill').hidden = !host || !spare;
  $('clear').hidden = !host || !machines;
  for (const b of $('modes').children as HTMLCollectionOf<HTMLButtonElement>) {
    b.setAttribute('aria-pressed', String(b.dataset.m === r.mode));
    b.disabled = !host || people > MODES[b.dataset.m as Mode].cars;
  }
  $('start').hidden = !host;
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
    who.textContent = i === r.you ? 'bạn' : s.kind === 'none' ? 'bấm để ngồi' : s.away ? 'mất mạng, đang đợi' : DRIVERS[s.driver].name;
    b.append(dot, s.kind === 'none' ? 'Trống' : s.kind === 'bot' ? `Máy ${s.name}` : s.name, who);
    b.disabled = s.kind !== 'none';
    b.classList.toggle('free', s.kind === 'none');
    b.onclick = () => link.say({ t: 'seat', slot: i });
    const line = document.createElement('div');
    line.className = 'line';
    line.append(b);
    if (host && s.kind !== 'man') {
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
function drawMap(w: World, me: number): void {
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
  return eye;
}
$('watch').querySelectorAll('button').forEach((b, i) => (b.onclick = () => turnEye(i ? 1 : -1)));

// ---------- Trong trận ----------
let begin = false;
let lastCount = 9;
let lastLap = 0;
let lastLeap = 0;
let ended = false;
let started = false;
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

function hud(w: World, me: number): void {
  const c = w.cars[me]!;
  const o = order(w);
  $('rank').children[0]!.textContent = String(o.indexOf(me) + 1);
  $('rank').children[1]!.textContent = `/${w.cars.length}`;
  const lap = Math.min(LAPS, Math.max(1, Math.floor(c.prog / T.length) + 1));
  $('lap').textContent = `Vòng ${lap}/${LAPS} · ${time(Math.max(0, (c.done || Math.min(w.tick, deadline(w))) - w.go)).slice(0, -1)}`;
  $('rank').hidden = w.cars.length < 2;
  // Có xe về đích rồi thì báo các xe sau còn bao lâu.
  const wait = remain(w);
  $('left').textContent = wait > 0 && !c.done ? `Còn ${wait} giây để về đích` : '';
  if (lap > lastLap && lastLap) {
    sound.lap();
    say(lap === LAPS ? 'Vòng cuối!' : `Vòng ${lap}`);
    if (lap === LAPS && sound.music.level) void sound.music.load(END_SONG[outcome(w, link.room!.mode, me)]);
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
    $('intro').children[0]!.textContent = T.def.name;
    $('intro').children[1]!.textContent = T.def.threat;
  }

  const t = c.hook || w.tick < w.go ? null : hookTarget(w, me);
  const toGap = T.gapAhead(c.s);
  // Phím ảo cũng ghi các ký tự này nên lời nhắc dùng chung được.
  const [boostKey, itemKey, hookKey] = ['W', 'K', 'L'];
  skill('boost', c.flux > 4, c.boosting > 0);
  skill('hook', !!t, c.hook > 0);
  itemSlot(w, me);
  // Phím bên trái sáng lên khi bấm.
  $('m-left').classList.toggle('on', c.steer < -0.1);
  $('m-right').classList.toggle('on', c.steer > 0.1);
  $('m-brake').classList.toggle('on', (c.btn & BRAKE) > 0);
  $('m-drift').classList.toggle('on', (c.btn & DRIFT) > 0);
  const air = weatherAt(T, w.tick);
  const phase = T.def.phases[air.i]!;
  $('where').textContent = phase.name ? `${T.def.name} · ${phase.name} ${Math.ceil(air.left / 60)}` : T.def.name;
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
  const away = !c.cut && Math.cos(c.yaw - T.pointAt(c.s).yaw) < -0.3;
  if (w.tick < w.go) text = '';
  else if (performance.now() < flash.until) ({ text, bad } = flash);
  else if (away && !c.done) [text, bad] = ['Sai chiều!', true];
  else if (w.cars.some((q) => q.hook === 2 && q.hookId === me && q.team !== c.team)) [text, bad] = ['Bạn đang bị móc!', true];
  else if (w.things.some((q) => q.kind === BEE && q.aim === me && T.along(c.s, q.s) > 0)) [text, bad] = ['Ong đang đuổi! Tăng tốc hoặc bật khiên', true];
  else if (c.slow) [text, bad] = ['Xe đang bị chậm', true];
  else if (wild && (!danger || wild.far < danger.far)) [text, bad] = [`${wild.text} ${Math.round(wild.far)} m`, true];
  else if (danger) [text, bad] = [`${danger.kind === WALL ? 'Gờ chắn' : 'Vũng nhớt'} phía trước ${Math.round(danger.far)} m`, true];
  else if (shift) text = shift;
  else if (toGap < 80 && !c.hook) text = T.def.low ? `Vực ${Math.round(toGap)} m, trọng lực thấp: giữ thẳng lái, xe tự bay qua` : T.def.leap ? `Vực ${Math.round(toGap)} m: lấy đà, bấm ${boostKey} đúng vạch xanh` : 'Vực phía trước: tăng tốc hoặc móc bóng';
  // Người xem không cần lời nhắc lái xe.
  if (link.room!.you < 0 && performance.now() >= flash.until) text = '';
  $('msg').textContent = text;
  $('msg').classList.toggle('bad', bad);

  if (w.tick % 12 === 0) {
    $('board').replaceChildren(...o.map((i, r) => row(i, `${r + 1}`, me)));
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
  const people = late || link.room!.seats.every((s, i) => s.kind !== 'man' || w.cars[i]!.done);
  // Người xem thì đợi mọi người về đích rồi mới hiện kết quả, và nhìn xe thắng.
  const seer = link.room!.you < 0;
  if (seer ? !people : !w.cars[me]!.done && !late) return;
  if (seer && !ended) watchCar((me = order(w)[0]!));
  const c = w.cars[me]!;
  const how = seer ? 'win' : outcome(w, link.room!.mode, me);
  if (!ended) {
    ended = true;
    sound.finish(isSad(how));
    sound.music.heat(false);
    // Nhạc đua nhỏ dần, nhường tiếng về đích, rồi mới tới nhạc kết quả.
    sound.music.play(END_SONG[how], 0.7, 1.2);
    pauseBox.close();
    if (seer) endAt = w.tick;
    else endAt = c.done || deadline(w);
    say(seer ? 'Trận đấu kết thúc!' : c.done ? 'Về đích!' : 'Hết giờ!', !c.done, 1800);
  }
  if (w.tick - endAt < 110) return;
  const host = link.room!.you === link.room!.host;
  $('ewait').textContent = !people ? `Đợi mọi người về đích, còn ${remain(w)} giây.` : !settled(w) ? `Đợi máy về đích, còn ${remain(w)} giây.` : host ? '' : seer ? 'Đợi chủ phòng bắt đầu trận mới, bạn sẽ vào đua.' : 'Đợi chủ phòng bắt đầu trận mới.';
  const o = order(w);
  const room = link.room!;
  const all = settled(w);
  const key = `${o.join()}|${w.cars.map((q, i) => `${q.done || retired(q)}${room.seats[i]!.away ?? ''}`).join()}|${room.host}|${all}|${people}`;
  if (key === endKey) return;
  endKey = key;
  $('end').hidden = false;
  $('end').dataset.how = how;
  sound.music.play(END_SONG[how], 0.7);
  const teams = w.cars.map((q) => q.team);
  const solo = room.mode === 'solo';
  const sums = solo ? [] : teamScores(o, teams);
  const place = o.indexOf(me) + 1;
  const alone = w.cars.length < 2;
  $('etitle').textContent = seer ? (solo ? `${room.seats[o[0]!]!.name} thắng!` : all ? `Đội ${sums[0]!.team + 1} thắng!` : 'Sắp có kết quả') : alone ? `Về đích sau ${time(c.done - w.go)}` : solo ? (how === 'win' ? 'Bạn thắng!' : how === 'lose' ? 'Bạn thua rồi!' : `Bạn về thứ ${place}`) : all ? (sums[0]!.team === c.team ? 'Đội bạn thắng!' : 'Đội bạn thua rồi!') : `Bạn về thứ ${place}`;
  $('eteams').replaceChildren(
    ...sums.map((s) => {
      const d = document.createElement('div');
      d.style.setProperty('--t', css(TEAM_COLORS[s.team]!));
      const n = document.createElement('span');
      n.textContent = `${s.points} điểm`;
      d.append(document.createElement('i'), !seer && s.team === c.team ? 'Đội bạn' : `Đội ${s.team + 1}`, n);
      return d;
    }),
  );
  const state = (i: number): string => (w.cars[i]!.done ? time(w.cars[i]!.done - w.go) : retired(w.cars[i]!) ? 'bỏ cuộc' : late ? 'chưa về đích' : 'đang chạy');
  $('elist').replaceChildren(...o.map((i, r) => row(i, `${r + 1}`, room.you, solo ? state(i) : `${state(i)} · +${PLACE_POINTS[r]}`)));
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
renderer.setAnimationLoop((now) => {
  // Dùng giờ của khung hình, không dùng giờ lúc hàm được gọi: lệch 1 ms cũng làm xe nhìn giật.
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  t += dt;
  const w = link.world;
  if (w && link.room?.racing) {
    if (begin) {
      begin = false;
      travel(link.room.map);
      ended = started = false;
      endKey = '';
      lastCount = 9;
      lastLap = 0;
      eye = -1;
      acc = 0;
      flash.until = 0;
      go('race');
      view.setup(link.room, w);
      warm();
      sound.music.play('playful');
      sound.music.duck(true);
      if (sound.music.level) void sound.music.load(raceSong(link.room.map, w.cars.length));
    }
    acc += dt;
    const i = pauseBox.open ? { btn: 0, steer: 0 } : input.read();
    if (acc >= DT) input.taken();
    for (; acc >= DT; acc -= DT) link.tick(i.btn, i.steer);
    const live = link.world!;
    const me = link.room.you < 0 ? follow(live, i.steer) : link.room.you;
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
setPlace(place);
if (!scenery) travel('xuan');
wear(look);
go('menu');
const seatKey = sessionStorage.getItem('tf-key');
keep(false);
const invited = new URLSearchParams(location.search).get('phong')?.toUpperCase() ?? '';
if (location.search) history.replaceState(null, '', location.pathname);
if (seatKey) link.resume(seatKey);
else if (/^[A-Z]{4}$/.test(invited)) accept(invited);
Object.assign(window, { tf: { link, renderer, camera, view, sound } });
