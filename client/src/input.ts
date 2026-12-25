import { BOOST, BRAKE, DRIFT, GAS, HOOK, WALL } from '../../shared/sim.ts';

const KEYS: Record<string, number> = {
  ArrowUp: GAS, KeyW: GAS, ArrowDown: BRAKE, KeyS: BRAKE,
  Space: DRIFT, ShiftLeft: BOOST, ShiftRight: BOOST, KeyE: HOOK, KeyJ: HOOK, KeyQ: WALL, KeyK: WALL,
};
const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];

/** Gộp bàn phím, tay cầm và phím ảo thành cùng một bộ nút. */
export class Input {
  onPause: () => void = () => {};
  private readonly down = new Set<string>();
  private touchBtn = 0;
  private touchSteer = 0;
  private readonly pad: HTMLElement;
  private padStart = false;

  constructor(pad: HTMLElement) {
    this.pad = pad;
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'Escape' && !e.repeat) this.onPause();
      if (e.code in KEYS || LEFT.includes(e.code) || RIGHT.includes(e.code)) {
        this.down.add(e.code);
        // Phím cách và mũi tên không được bấm nút hay cuộn trang khi đang đua.
        if (document.body.dataset.screen === 'race') e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    this.touch();
  }

  private touch(): void {
    const zone = this.pad.querySelector<HTMLElement>('.steer')!;
    const knob = zone.querySelector<HTMLElement>('i')!;
    let id = -1;
    const move = (e: PointerEvent): void => {
      const r = zone.getBoundingClientRect();
      const v = (e.clientX - r.left - r.width / 2) / (r.width * 0.36);
      this.touchSteer = Math.abs(v) < 0.12 ? 0 : Math.max(-1, Math.min(1, v));
      knob.style.translate = `${this.touchSteer * r.width * 0.33}px 0`;
    };
    zone.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      zone.setPointerCapture(id);
      move(e);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) move(e);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      this.touchSteer = 0;
      knob.style.translate = '';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    for (const b of this.pad.querySelectorAll<HTMLElement>('[data-b]')) {
      const bit = Number(b.dataset.b);
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId);
        this.touchBtn |= bit;
        b.classList.add('on');
      });
      const off = (): void => {
        this.touchBtn &= ~bit;
        b.classList.remove('on');
      };
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
    }
    this.pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  read(): { btn: number; steer: number } {
    let btn = this.touchBtn;
    let steer = this.touchSteer;
    for (const k of this.down) btn |= KEYS[k] ?? 0;
    steer += Number(RIGHT.some((k) => this.down.has(k))) - Number(LEFT.some((k) => this.down.has(k)));
    // Phím ảo tự ga, trừ khi đang phanh.
    if (!this.pad.hidden && !(btn & BRAKE)) btn |= GAS;
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g || g.mapping !== 'standard') continue;
      const on = (i: number): boolean => (g.buttons[i]?.value ?? 0) > 0.3;
      const x = g.axes[0] ?? 0;
      if (Math.abs(x) > 0.15) steer += (Math.sign(x) * (Math.abs(x) - 0.15)) / 0.85;
      steer += Number(on(15)) - Number(on(14));
      if (on(7) || on(0)) btn |= GAS;
      if (on(6) || on(1)) btn |= BRAKE;
      if (on(5)) btn |= DRIFT;
      if (on(2)) btn |= BOOST;
      if (on(4)) btn |= HOOK;
      if (on(3)) btn |= WALL;
      if (on(9) && !this.padStart) this.onPause();
      this.padStart = on(9);
    }
    return { btn, steer: Math.round(Math.max(-1, Math.min(1, steer)) * 100) / 100 };
  }
}
