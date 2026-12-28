import { Music } from './music.ts';

/** Tiếng động tổng hợp bằng Web Audio, không dùng file. Nhạc nền là tệp mp3, xem music.ts. */
export class Sound {
  readonly music = new Music();
  on = localStorage.getItem('tf-sound') !== '0';
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private engine: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  private skid: GainNode | null = null;

  /** Gọi từ cú bấm đầu tiên; trình duyệt chặn âm thanh trước đó. */
  wake(): void {
    if (!this.ctx) {
      const x = new AudioContext();
      this.ctx = x;
      this.out = x.createGain();
      this.out.gain.value = this.on ? 0.5 : 0;
      const comp = x.createDynamicsCompressor();
      // Chặn vỡ tiếng khi nhạc và nhiều tiếng động cùng lúc.
      const limit = x.createDynamicsCompressor();
      Object.entries({ threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.15 }).forEach(([k, n]) => (limit[k as 'ratio'].value = n));
      this.out.connect(comp).connect(limit).connect(x.destination);
      this.music.attach(x, limit);
      this.noise = x.createBuffer(1, x.sampleRate, x.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const f = x.createBiquadFilter();
      f.type = 'lowpass';
      const g = x.createGain();
      g.gain.value = 0;
      const a = x.createOscillator();
      const b = x.createOscillator();
      a.type = 'sawtooth';
      b.type = 'square';
      a.connect(f);
      b.connect(f);
      f.connect(g).connect(this.out);
      a.start();
      b.start();
      this.engine = { a, b, f, g };
      const s = x.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bp = x.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 2.5;
      this.skid = x.createGain();
      this.skid.gain.value = 0;
      s.connect(bp).connect(this.skid).connect(this.out);
      s.start();
    }
    void this.ctx.resume();
  }

  toggle(): void {
    this.on = !this.on;
    localStorage.setItem('tf-sound', this.on ? '1' : '0');
    if (this.ctx) this.out.gain.value = this.on ? 0.5 : 0;
  }

  drive(speed: number, gas: boolean, boost: boolean, drift: boolean, run: boolean): void {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    // Giả ba số: tiếng máy lên rồi tụt mỗi khi sang số.
    const v = Math.max(0, speed) / 14;
    const rev = 0.35 + (v % 1) * 0.55 + Math.min(2, Math.floor(v)) * 0.14;
    const hz = 48 + rev * 92 + (boost ? 34 : 0);
    this.engine.a.frequency.setTargetAtTime(hz, t, 0.05);
    this.engine.b.frequency.setTargetAtTime(hz * 0.5, t, 0.05);
    this.engine.f.frequency.setTargetAtTime(340 + rev * 700 + (boost ? 900 : 0), t, 0.06);
    this.engine.g.gain.setTargetAtTime(run ? (gas ? 0.13 : 0.075) : 0, t, 0.08);
    this.skid!.gain.setTargetAtTime(run && drift ? 0.16 : 0, t, 0.05);
  }

  private tone(from: number, to: number, len: number, vol: number, type: OscillatorType = 'sine', wait = 0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + wait;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len);
  }
  private hiss(freq: number, to: number, len: number, vol: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t);
    s.stop(t + len);
  }
  bump(k: number): void {
    if (k <= 0) return;
    this.tone(190, 60, 0.16, 0.5 * k, 'triangle');
    this.hiss(900, 300, 0.12, 0.5 * k);
  }
  hook(k: number): void {
    if (k > 0) this.tone(300, 1250, 0.13, 0.22 * k, 'square');
  }
  rumble(k: number): void {
    if (k <= 0) return;
    this.tone(95, 38, 0.4, 0.5 * k, 'triangle');
    this.hiss(260, 120, 0.4, 0.6 * k);
  }
  pickup(): void {
    [660, 880, 1175].forEach((f, i) => this.tone(f, f, 0.09, 0.2, 'square', i * 0.06));
  }
  shield(): void {
    this.tone(420, 1400, 0.3, 0.25);
  }
  drop(k = 1): void {
    if (k > 0) this.tone(520, 130, 0.22, 0.3 * k);
  }
  /** Móc được hàng. */
  grab(k: number): void {
    if (k <= 0) return;
    this.tone(330, 660, 0.09, 0.28 * k, 'square');
    this.tone(180, 90, 0.12, 0.4 * k, 'triangle', 0.07);
  }
  /** Hàng văng khỏi xe. */
  fall(k: number): void {
    if (k <= 0) return;
    this.hiss(1200, 260, 0.25, 0.6 * k);
    [420, 300, 190].forEach((f, i) => this.tone(f, f * 0.6, 0.11, 0.35 * k, 'triangle', i * 0.09));
  }
  /** Hàng vào kho; hàng nặng thì ngân dài hơn. */
  deliver(heavy: boolean, k: number): void {
    (heavy ? [523, 659, 784, 1047, 1319] : [659, 988]).forEach((f, i) => this.tone(f, f, heavy ? 0.2 : 0.14, 0.26 * k, 'triangle', i * 0.08));
    if (heavy) this.tone(130, 65, 0.4, 0.45 * k, 'triangle');
  }
  /** Còn 30 giây. */
  rush(): void {
    [0, 0.16, 0.32].forEach((t) => this.tone(880, 880, 0.1, 0.22, 'square', t));
  }
  shot(k: number): void {
    if (k > 0) this.tone(760, 210, 0.16, 0.35 * k, 'square');
  }
  thunder(): void {
    this.tone(120, 34, 0.8, 0.5, 'sawtooth');
    this.hiss(3200, 160, 0.7, 0.7);
  }
  zap(k: number): void {
    if (k <= 0) return;
    this.tone(1400, 60, 0.35, 0.4 * k, 'sawtooth');
    this.hiss(4200, 200, 0.5, 0.7 * k);
  }
  wave(k: number): void {
    if (k > 0) this.hiss(260, 1500, 1.1, 0.7 * k);
  }
  pop(k: number): void {
    if (k > 0) this.hiss(1800 + Math.random() * 1600, 500, 0.07, 0.8 * k);
  }
  drum(k: number): void {
    if (k <= 0) return;
    this.tone(150, 62, 0.22, 0.6 * k, 'triangle');
    this.hiss(700, 250, 0.06, 0.3 * k);
  }
  boing(k: number): void {
    if (k > 0) this.tone(180, 640, 0.24, 0.35 * k);
  }
  treat(good: boolean): void {
    (good ? [784, 1047, 1319] : [420, 330, 240]).forEach((f, i) => this.tone(f, f, 0.08, 0.18, good ? 'triangle' : 'square', i * 0.05));
  }
  spin(k: number): void {
    if (k > 0) [900, 700, 540, 400].forEach((f, i) => this.tone(f, f * 0.7, 0.12, 0.25 * k, 'triangle', i * 0.1));
  }
  alarm(): void {
    this.tone(980, 980, 0.07, 0.18, 'square');
    this.tone(980, 980, 0.07, 0.18, 'square', 0.12);
  }
  splash(): void {
    this.hiss(500, 2600, 0.5, 0.6);
  }
  whoosh(): void {
    this.hiss(500, 3000, 0.35, 0.4);
  }
  count(last: boolean): void {
    if (!last) {
      this.tone(440, 440, 0.2, 0.28, 'square');
      return this.drum(0.7);
    }
    // GO: hợp âm sáng, lõi Flux bung ra và hơi phụt.
    [587, 880, 1175].forEach((f) => this.tone(f, f, 0.65, 0.17, 'square'));
    this.tone(110, 1500, 0.55, 0.26, 'sawtooth');
    this.tone(130, 45, 0.5, 0.5, 'triangle');
    this.hiss(400, 4200, 0.7, 0.55);
  }
  lap(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.16, 0.25, 'triangle', i * 0.09));
  }
  finish(sad: boolean): void {
    if (sad) [392, 370, 349, 330].forEach((f, i) => this.tone(f, f * (i === 3 ? 0.8 : 0.97), i === 3 ? 0.6 : 0.22, 0.26, 'triangle', i * 0.2));
    else [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, f, 0.24, 0.3, 'triangle', i * 0.13));
  }
}
