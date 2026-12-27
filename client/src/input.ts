import { BOOST, BRAKE, DRIFT, GAS, HOOK, ITEM } from '../../shared/sim.ts';

/**
 * Xe luôn tự chạy tới. Tay trái di chuyển: A D, Shift, Cách. Tay phải dùng chiêu: J K L.
 * Mũi tên vẫn lái được cho người quen tay.
 */
const KEYS: Record<string, number> = {
  ShiftLeft: BRAKE, ShiftRight: BRAKE, KeyS: BRAKE, ArrowDown: BRAKE, Space: DRIFT,
  KeyJ: BOOST, KeyK: ITEM, KeyL: HOOK,
};
const IDLE = ['KeyW', 'ArrowUp'];
const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];

/** Gộp bàn phím, tay cầm và phím ảo thành cùng một bộ nút. */
export class Input {
  onPause: () => void = () => {};
  private readonly down = new Set<string>();
  private touchBtn = 0;
  /** Nút vừa chạm, giữ lại tới khi có một tick đọc, để chạm thật nhanh cũng không bị sót. */
  private tapped = 0;
  private touchSteer = 0;
  private readonly pad: HTMLElement;
  private padStart = false;

  constructor(pad: HTMLElement) {
    this.pad = pad;
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'Escape' && !e.repeat) this.onPause();
      if (e.code in KEYS || LEFT.includes(e.code) || RIGHT.includes(e.code) || IDLE.includes(e.code)) {
        this.down.add(e.code);
        if (!e.repeat) this.tapped |= KEYS[e.code] ?? 0;
        // Phím cách và mũi tên không được bấm nút hay cuộn trang khi đang đua.
        if (document.body.dataset.screen === 'race') e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => {
      this.down.clear();
      this.tapped = 0;
    });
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
        this.tapped |= bit;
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

  /** Gọi sau khi phím đã vào ít nhất một tick. */
  taken(): void {
    this.tapped = 0;
  }

  read(): { btn: number; steer: number } {
    let btn = this.touchBtn | this.tapped;
    let steer = this.touchSteer;
    for (const k of this.down) btn |= KEYS[k] ?? 0;
    steer += Number(RIGHT.some((k) => this.down.has(k))) - Number(LEFT.some((k) => this.down.has(k)));
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g || g.mapping !== 'standard') continue;
      const on = (i: number): boolean => (g.buttons[i]?.value ?? 0) > 0.3;
      const x = g.axes[0] ?? 0;
      if (Math.abs(x) > 0.15) steer += (Math.sign(x) * (Math.abs(x) - 0.15)) / 0.85;
      steer += Number(on(15)) - Number(on(14));
      // Tay trái: LT phanh, LB drift. Tay phải: chiêu.
      if (on(6)) btn |= BRAKE;
      if (on(4)) btn |= DRIFT;
      if (on(7) || on(0)) btn |= BOOST;
      if (on(5) || on(2)) btn |= ITEM;
      if (on(1) || on(3)) btn |= HOOK;
      if (on(9) && !this.padStart) this.onPause();
      this.padStart = on(9);
    }
    if (!(btn & BRAKE)) btn |= GAS;
    return { btn, steer: Math.round(Math.max(-1, Math.min(1, steer)) * 100) / 100 };
  }
}
