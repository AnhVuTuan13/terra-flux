import { BALL, BEE, BOLT, QUAKE, SHIELD, TRAP, TURBO, WALL } from '../../shared/sim.ts';

export interface ItemLook {
  name: string;
  tip: string;
  svg: string;
}
const svg = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="#17324a" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
export const ITEMS: Record<number, ItemLook> = {
  [TURBO]: { name: 'Bình phóng', tip: 'tăng tốc miễn phí', svg: svg('<path fill="#ff8a1f" d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z"/><path fill="#ffe07a" d="M12 13c2 2 2.6 3 2.6 4.4a2.6 2.6 0 0 1-5.2 0C9.4 16 11 15 12 13z"/>') },
  [SHIELD]: { name: 'Khiên', tip: 'đỡ một đòn', svg: svg('<circle cx="12" cy="12" r="9" fill="#8fe6ff"/><path stroke="#fff" stroke-width="2.2" d="M7 11a5.5 5.5 0 0 1 4-4"/>') },
  [WALL]: { name: 'Gờ chắn', tip: 'chặn xe phía sau', svg: svg('<path fill="#c98a55" d="M2 20V10h6v10zM9 20V6h6v14zM16 20V10h6v10z"/><path fill="#7ed04b" d="M2 10h6v3H2zM9 6h6v3H9zM16 10h6v3h-6z"/>') },
  [TRAP]: { name: 'Vũng nhớt', tip: 'thả lại phía sau', svg: svg('<path fill="#8b5cf0" d="M3 16c0-3 3-3 4-5s4-3 6-1 6 0 7 3-1 6-5 6-12 1-12-3z"/><circle cx="10" cy="14.5" r="1.3" fill="#fff" stroke="none"/><circle cx="16" cy="7" r="2" fill="#8b5cf0"/>') },
  [BALL]: { name: 'Bóng nảy', tip: 'bắn thẳng tới trước', svg: svg('<circle cx="12" cy="12" r="9" fill="#ff5a5a"/><path fill="#fff" d="M3.5 9.5c5 3 12 3 17 0l.4 4.5c-6 3-12 3-17.8 0z"/>') },
  [BEE]: { name: 'Ong đuổi', tip: 'tự bám xe phía trước', svg: svg('<ellipse cx="9.5" cy="7" rx="3" ry="4.5" fill="#dff6ff"/><ellipse cx="14.5" cy="7" rx="3" ry="4.5" fill="#dff6ff"/><ellipse cx="12" cy="14.5" rx="8" ry="5.5" fill="#ffc414"/><path stroke-width="2.6" d="M10 9.6v9.8M14 9.6v9.8"/>') },
  [QUAKE]: { name: 'Dậm đất', tip: 'hất xe ở gần', svg: svg('<path fill="#ffc414" d="M9 2h6v6h4l-7 7-7-7h4z"/><path stroke-width="2.2" d="M5 17c4 2.5 10 2.5 14 0M2 20c6 3.5 14 3.5 20 0"/>') },
  [BOLT]: { name: 'Sấm', tip: 'làm chậm mọi xe phía trước', svg: svg('<path fill="#ffe03a" d="M13 1 4 14h6l-2 9 11-14h-7z"/>') },
};
