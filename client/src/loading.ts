/** Màn hình tải: có sẵn trong index.html nên hiện ngay từ lúc mới mở trang. */
const box = document.getElementById('load')!;
const bar = box.querySelector<HTMLElement>('.track i')!;
const title = box.querySelector('b')!;
const step = box.querySelector('p')!;
const tip = box.querySelector('small')!;
const TIPS = [
  'Giữ Shift khi cua để drift, nạp Flux.',
  'Giữ W để tăng tốc, tốn Flux.',
  'Bám sau xe trước để ăn luồng gió.',
  'Khiên đỡ được một đòn rồi vỡ.',
  'Bấm 1, 2, 3, 4 để cười, khóc, giận, vẫy tay.',
  'Máy chạy chậm? Đổi Đồ họa sang thấp ở trang đầu.',
];
const CARGO_TIPS = ['Lao mạnh vào xe đối phương đang chở để làm rơi hàng.', 'Thùng sắt nặng được 3 điểm nhưng chạy chậm.', 'Bấm L khi đang chở để thả hàng cho đồng đội.'];

export const loading = {
  get on(): boolean {
    return !box.hidden;
  },
  show(name: string, cargo = false): void {
    const list = cargo ? CARGO_TIPS : TIPS;
    title.textContent = name;
    tip.textContent = `Mẹo: ${list[Math.floor(Math.random() * list.length)]}`;
    // Về đầu ngay, không chạy lùi.
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(.04)';
    void bar.offsetWidth;
    bar.style.transition = '';
    box.classList.remove('first');
    box.hidden = false;
  },
  /** k: 0..1. */
  step(k: number, text: string): void {
    box.classList.remove('first');
    bar.style.transform = `scaleX(${k})`;
    step.textContent = text;
  },
  hide(): void {
    box.hidden = true;
  },
};

/** Nhường cho trình duyệt vẽ một hình trước khi làm việc nặng; trang đang ẩn thì không có hình nào để đợi. */
export const paint = (): Promise<void> =>
  new Promise((done) => {
    const t = setTimeout(done, 120);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(t);
        done();
      }),
    );
  });
export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
