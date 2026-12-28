import { RULES, type Rule } from '../../shared/net.ts';

/** Hình của từng chế độ: cờ đích, cúp, đồng hồ loại xe, thùng hàng. */
const ART: Record<Rule, { back: string; art: string }> = {
  race: { back: '#2f80ed', art: '<path d="M30 16v42" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M33 17h32v24H33z" fill="#fff"/><path d="M33 17h8v8h-8zM49 17h8v8h-8zM41 25h8v8h-8zM57 25h8v8h-8zM33 33h8v8h-8zM49 33h8v8h-8z" fill="#17324a"/>' },
  cup: { back: '#e08600', art: '<path d="M33 16h26v14a13 13 0 0 1-26 0z" fill="#fff"/><path d="M33 20h-8c0 9 3 13 10 14M59 20h8c0 9-3 13-10 14" fill="none" stroke="#fff" stroke-width="4"/><path d="M46 42v8M36 55h20" stroke="#fff" stroke-width="6" stroke-linecap="round"/>' },
  out: { back: '#d63a2b', art: '<circle cx="46" cy="39" r="19" fill="#fff"/><path d="M41 14h10M46 14v6" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="m39 32 14 14M53 32 39 46" stroke="#d63a2b" stroke-width="5" stroke-linecap="round"/>' },
  cargo: { back: '#1b9e77', art: '<path d="M28 24h36v32H28z" fill="#ffd9a0"/><path d="M28 24h36v32H28zM28 35h36M28 45h36M46 24v32" fill="none" stroke="#9a6238" stroke-width="4" stroke-linejoin="round"/><path d="M46 8v10a5 5 0 1 0 5 5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' },
};

/** Nút giới thiệu một chế độ, cùng dáng với nút bản đồ. */
export function ruleCard(r: Rule): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'mapcard';
  b.dataset.rule = r;
  b.innerHTML = `<svg viewBox="0 0 92 72" aria-hidden="true"><rect width="92" height="72" fill="${ART[r].back}"/>${ART[r].art}</svg>`;
  const text = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = RULES[r].label;
  const note = document.createElement('small');
  note.textContent = RULES[r].note;
  text.append(name, note);
  b.append(text);
  return b;
}
