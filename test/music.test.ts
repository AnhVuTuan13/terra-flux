import { describe, expect, it } from 'vitest';
import { END_SONG, isSad, outcome, raceSong, SONGS } from '../client/src/music.ts';
import { MAP_IDS } from '../shared/maps.ts';
import { GRACE, type World } from '../shared/sim.ts';

/** done: tick về đích, 0 là đang chạy, -1 là bỏ cuộc. */
const world = (done: number[], teams = done.map((_, i) => i)): World =>
  ({ tick: 100, cars: done.map((d, i) => ({ done: Math.max(0, d), dead: d < 0 ? 2e6 : 0, prog: 100 - i, team: teams[i] })) }) as unknown as World;

describe('nhạc', () => {
  it('bản đồ nào cũng có bài, chạy một mình thì nhạc arcade', () => {
    for (const m of MAP_IDS) {
      expect(SONGS).toContain(raceSong(m, 8));
      expect(raceSong(m, 1)).toBe('arcade');
    }
    expect([raceSong('nui', 2), raceSong('tet', 4), raceSong('ma', 8), raceSong('ha', 3)]).toEqual(['snazzy', 'playful', 'otoon', 'race']);
  });
  it('đua lẻ: nhất thắng, chót thua, giữa bảng chia hai mức', () => {
    const w = world([10, 20, 30, 40, 50]);
    expect([0, 1, 2, 3, 4].map((i) => outcome(w, 'solo', i))).toEqual(['win', 'good', 'good', 'mid', 'lose']);
    expect(outcome(world([10, 20]), 'solo', 1)).toBe('lose');
    expect(outcome(world([10]), 'solo', 0)).toBe('alone');
    // Người khác bỏ cuộc thì mình không phải chót.
    expect(outcome(world([10, 20, -1]), 'solo', 1)).toBe('good');
  });
  it('đua đội: đợi đủ người rồi mới tính cả đội', () => {
    const mode = 'duo';
    expect(outcome(world([10, 0, 30, 40], [0, 0, 1, 1]), mode, 0)).toBe('wait');
    // Hết giờ chờ thì công bố dù còn xe chưa về.
    const late = { ...world([10, 0, 30, 40], [0, 0, 1, 1]), tick: 10 + GRACE + 1 };
    expect([0, 1, 2, 3].map((i) => outcome(late, mode, i))).toEqual(['win', 'win', 'lose', 'lose']);
    const w = world([10, 40, 20, 50], [0, 0, 1, 1]);
    expect([0, 1, 2, 3].map((i) => outcome(w, mode, i))).toEqual(['win', 'win', 'lose', 'lose']);
    expect(END_SONG.win).toBe('winner');
    expect(END_SONG.lose).toBe('vodevil');
    expect([isSad('lose'), isSad('wait')]).toEqual([true, false]);
  });
});
