import { haulWinner } from '../../shared/haul.ts';
import type { MapId } from '../../shared/maps.ts';
import { cupTable, STAGES, teamScores, type Cup, type Mode } from '../../shared/net.ts';
import { order, settled, type World } from '../../shared/sim.ts';

/** Tệp nhạc nằm ở client/public/music/<id>.mp3. Thiếu tệp nào thì đoạn đó im lặng, game vẫn chạy. */
export const SONGS = ['race', 'playful', 'snazzy', 'otoon', 'arcade', 'winner', 'level', 'vodevil', 'comedy', 'cargo', 'port'] as const;
export type SongId = (typeof SONGS)[number];

/** cargo, port: số tạm, đo lại khi có tệp. Bù độ to để các bài nghe ngang nhau: đo từng tệp theo BS.1770 rồi đưa hết về -15 LUFS. */
const GAIN: Record<SongId, number> = { race: 0.37, playful: 0.65, snazzy: 0.75, otoon: 0.98, arcade: 0.84, winner: 0.69, level: 0.98, vodevil: 0.65, comedy: 0.84, cargo: 0.7, port: 0.7 };

const MAP_SONG: Record<MapId, SongId> = {
  san: 'cargo',
  cang: 'port',
  xuan: 'playful',
  ha: 'race',
  thu: 'race',
  dong: 'playful',
  nui: 'snazzy',
  bien: 'race',
  troi: 'snazzy',
  rung: 'race',
  cat: 'snazzy',
  tet: 'playful',
  ma: 'otoon',
  pho: 'arcade',
  dao: 'arcade',
};
/** Chạy một mình không có máy là đua với đồng hồ nên dùng nhạc arcade. */
export const raceSong = (map: MapId, cars: number): SongId => (cars < 2 ? 'arcade' : MAP_SONG[map]);

/** wait: chưa đủ xe về nên chưa biết ai thắng (đua đội, chặng cuối của giải). */
export type Outcome = 'win' | 'good' | 'mid' | 'lose' | 'alone' | 'wait' | 'draw';
export const END_SONG: Record<Outcome, SongId> = { win: 'winner', draw: 'level', good: 'level', alone: 'level', wait: 'level', mid: 'comedy', lose: 'vodevil' };
export const isSad = (o: Outcome): boolean => o === 'mid' || o === 'lose';

/** Bảng điểm giải tính cả chặng đang đua. */
export const cupNow = (w: World, mode: Mode, cup: Cup): ReturnType<typeof cupTable> => cupTable([...cup.ranks, order(w)], w.cars.map((c, i) => (mode === 'solo' ? i : c.team)));

/** Kết quả của một xe đã về đích hoặc bị loại; ở chặng cuối của giải là kết quả cả giải. */
export function outcome(w: World, mode: Mode, i: number, cup: Cup | null = null): Outcome {
  const n = w.cars.length;
  if (n < 2) return 'alone';
  if (w.haul) {
    const top = haulWinner(w);
    return !w.haul.over ? 'wait' : top < 0 ? 'draw' : top === w.cars[i]!.team ? 'win' : 'lose';
  }
  const o = order(w);
  const final = cup?.stage === STAGES - 1;
  if ((final || mode !== 'solo') && !settled(w)) return 'wait';
  if (mode !== 'solo') {
    if (final) return cupNow(w, mode, cup)[0]!.id === w.cars[i]!.team ? 'win' : 'lose';
    if (w.every) return w.cars[o[0]!]!.team === w.cars[i]!.team ? 'win' : 'lose';
    return teamScores(o, w.cars.map((c) => c.team))[0]!.team === w.cars[i]!.team ? 'win' : 'lose';
  }
  const place = (final ? cupNow(w, mode, cup).findIndex((s) => s.id === i) : o.indexOf(i)) + 1;
  return place === 1 ? 'win' : place === n ? 'lose' : place <= 3 ? 'good' : 'mid';
}

export const LEVELS = ['tắt', 'nhỏ', 'vừa', 'to'];
const VOLUME = [0, 0.14, 0.3, 0.55];
/** 0,05 giây im lặng, để mở khóa thẻ audio trên iPhone ngay trong cú chạm. */
function silence(): string {
  const n = 400;
  const d = new DataView(new ArrayBuffer(44 + n));
  const text = (at: number, s: string): void => [...s].forEach((c, i) => d.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  d.setUint32(4, 36 + n, true);
  text(8, 'WAVEfmt ');
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true);
  d.setUint32(28, 8000, true);
  d.setUint16(32, 1, true);
  d.setUint16(34, 8, true);
  text(36, 'data');
  d.setUint32(40, n, true);
  for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }));
}

const RUSH = 1.06;

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode;
  stop: number;
}

/** Hai đầu phát thay nhau để bài cũ nhỏ dần trong lúc bài mới to dần. */
export class Music {
  level = Number(localStorage.getItem('tf-music') ?? 2);
  /** Bài đang được yêu cầu, kể cả khi chưa tải xong. */
  want: SongId | null = null;
  private x: AudioContext | null = null;
  private decks: Deck[] = [];
  private live = 0;
  private turn = 0;
  private shelf!: BiquadFilterNode;
  private ducker!: GainNode;
  private volume!: GainNode;
  private hot = false;
  private fast = false;
  private readonly files = new Map<SongId, Promise<string | null>>();

  constructor() {
    if (!(this.level in VOLUME)) this.level = 2;
  }

  /** Gọi trong cú bấm đầu tiên của người chơi. */
  attach(x: AudioContext, out: AudioNode): void {
    this.x = x;
    this.shelf = x.createBiquadFilter();
    this.shelf.type = 'highshelf';
    this.shelf.frequency.value = 2400;
    this.shelf.gain.value = 0;
    this.ducker = x.createGain();
    this.volume = x.createGain();
    this.volume.gain.value = VOLUME[this.level]!;
    this.shelf.connect(this.ducker).connect(this.volume).connect(out);
    const blank = silence();
    this.decks = [0, 1].map(() => {
      const el = new Audio(blank);
      el.play().catch(() => {});
      const gain = x.createGain();
      gain.gain.value = 0;
      x.createMediaElementSource(el).connect(gain).connect(this.shelf);
      return { el, gain, stop: 0 };
    });
    document.addEventListener('visibilitychange', () => {
      const d = this.decks[this.live]!;
      if (document.hidden) d.el.pause();
      else if (this.want && this.level) d.el.play().catch(() => {});
    });
    const id = this.want;
    this.want = null;
    this.play(id);
  }

  /** Tải sẵn để lúc cần là phát được ngay. */
  load(id: SongId): Promise<string | null> {
    let f = this.files.get(id);
    if (!f) {
      f = fetch(`/music/${id}.mp3`)
        .then(async (r) => (r.ok && r.headers.get('content-type')?.startsWith('audio/') ? URL.createObjectURL(await r.blob()) : null))
        .catch(() => {
          // Mất mạng tạm thời thì lần sau thử lại.
          this.files.delete(id);
          return null;
        });
      this.files.set(id, f);
    }
    return f;
  }

  /** Chuyển bài. `wait`: khoảng lặng giữa hai bài, giây. `again`: đang phát đúng bài đó vẫn phát lại từ đầu. */
  play(id: SongId | null, fade = 1.2, wait = 0, again = false): void {
    if (id === this.want && !again) return;
    this.want = id;
    const turn = ++this.turn;
    if (!this.x || !this.level) return;
    if (!id || wait) this.quiet(this.live, fade);
    if (!id) return;
    const at = performance.now() + wait * 1000;
    void this.load(id).then(async (url) => {
      const left = at - performance.now();
      if (left > 0) await new Promise((r) => setTimeout(r, left));
      if (turn !== this.turn) return;
      this.quiet(this.live, fade);
      if (!url) return;
      this.live = 1 - this.live;
      const d = this.decks[this.live]!;
      clearTimeout(d.stop);
      d.el.src = url;
      d.el.loop = true;
      d.el.playbackRate = this.fast ? RUSH : 1;
      if (!document.hidden) d.el.play().catch(() => {});
      this.slide(d.gain.gain, GAIN[id], fade);
    });
  }

  private quiet(i: number, fade: number): void {
    const d = this.decks[i]!;
    this.slide(d.gain.gain, 0, fade);
    clearTimeout(d.stop);
    d.stop = window.setTimeout(() => d.el.pause(), fade * 1000 + 100);
  }

  private slide(p: AudioParam, to: number, sec: number): void {
    const t = this.x!.currentTime;
    const now = p.value;
    p.cancelScheduledValues(t);
    p.setValueAtTime(now, t);
    p.linearRampToValueAtTime(to, t + sec);
  }

  /** Nhỏ bớt để nghe rõ tiếng đếm ngược. */
  duck(on: boolean): void {
    if (this.x) this.slide(this.ducker.gain, on ? 0.35 : 1, 0.25);
  }

  /** Đang tăng tốc: vẫn bài đó, chỉ to và sáng tiếng hơn chút. */
  heat(on: boolean): void {
    if (!this.x || on === this.hot) return;
    this.hot = on;
    const t = this.x.currentTime;
    this.shelf.gain.setTargetAtTime(on ? 5 : 0, t, on ? 0.12 : 0.4);
    this.shelf.detune.setTargetAtTime(on ? -600 : 0, t, 0.3);
  }

  /** Cuối trận Tranh hàng: vẫn bài đó, nhanh hơn chút, giữ nguyên cao độ. */
  rush(on: boolean): void {
    if (on === this.fast) return;
    this.fast = on;
    if (on && this.decks.length) this.decks[this.live]!.el.playbackRate = RUSH;
  }

  cycle(): void {
    this.level = (this.level + 1) % VOLUME.length;
    localStorage.setItem('tf-music', String(this.level));
    if (!this.x) return;
    this.slide(this.volume.gain, VOLUME[this.level]!, 0.2);
    if (!this.level) {
      this.turn++;
      this.quiet(this.live, 0.2);
    } else if (this.level === 1) this.play(this.want, 0.4, 0, true);
  }
}
