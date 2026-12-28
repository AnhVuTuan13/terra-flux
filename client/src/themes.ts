import type { MapId } from '../../shared/maps.ts';
import type { PlantId } from './props.ts';

/** Ánh sáng và bầu trời; mỗi pha thời tiết có thể đổi. */
export interface Mood {
  top: number;
  low: number;
  /** Sương: màu, gần, xa. */
  fog: [number, number, number];
  sun: [number, number];
  amb: number;
}
export type Falling = 'storm' | 'sand' | 'petal' | 'leaf' | 'snow' | 'rain' | 'spark' | 'mist' | 'none';
export interface Theme {
  moods: Mood[];
  /** Thứ bay trong không khí ở từng pha. */
  air: Falling[];
  land: 'hill' | 'sea' | 'sky';
  relief: number;
  grass: number;
  deep: number;
  edge: number;
  rock: number;
  water: number;
  road: [number, number];
  curb: [number, number];
  rail: number[];
  plants: [PlantId, number][];
  dense: number;
  cloud: number;
  /** Núi xa: màu thân, màu đỉnh. */
  peaks?: [number, number];
  /** Màu hai đầu nền trong ảnh nhỏ của bảng chọn. */
  card: [string, string];
}

const day: Mood = { top: 0x4fb4ef, low: 0xc6ecfa, fog: [0xb9e6f7, 130, 430], sun: [0xfff0d0, 2.7], amb: 0.5 };
const base = {
  air: ['none'],
  land: 'hill',
  relief: 17,
  grass: 0x7ed04b,
  deep: 0x4fb04a,
  edge: 0xf2d58d,
  rock: 0xc98a55,
  water: 0x35b8e8,
  road: [0x6d7390, 0x686e8a],
  curb: [0xffffff, 0xf2553f],
  rail: [0xf2553f, 0xffffff, 0x3e8bff, 0xffffff],
  dense: 1500,
  cloud: 0xffffff,
} satisfies Partial<Theme>;

export const THEMES: Record<MapId, Theme> = {
  san: {
    ...base,
    moods: [{ ...day, fog: [0xb9e6f7, 170, 520] }],
    road: [0x5f6684, 0x5f6684],
    plants: [['round', 4], ['pine', 3], ['rock', 0.6]],
    dense: 900,
    card: ['#4fb4ef', '#7ed04b'],
  },
  cang: {
    ...base,
    moods: [{ ...day, top: 0x3fa6e6, low: 0xd4f0fa, fog: [0xc2e6f4, 180, 540] }],
    grass: 0xc3bfb2,
    road: [0x77808f, 0x77808f],
    plants: [['round', 3], ['pine', 2]],
    dense: 260,
    card: ['#3fa6e6', '#35b8e8'],
  },
  xuan: {
    ...base,
    moods: [
      { ...day, top: 0x6cc0f2, low: 0xffe3ee, fog: [0xfbe0ea, 130, 430] },
      { ...day, top: 0x9cc6ea, low: 0xffd3e4, fog: [0xffd6e6, 34, 190], amb: 0.58 },
    ],
    air: ['petal', 'storm'],
    grass: 0x93d957,
    deep: 0x62bd55,
    rail: [0xff8fb8, 0xffffff, 0x7fd36a, 0xffffff],
    plants: [['sakura', 5], ['round', 2], ['shroom', 1], ['tulip', 3], ['rock', 0.6]],
    card: ['#ffc4dc', '#8fd96a'],
  },
  ha: {
    ...base,
    moods: [
      { ...day, top: 0x1f9bf0, low: 0xbfeaff, sun: [0xffefc0, 3.2] },
      { top: 0x5f7f98, low: 0x9fb6c4, fog: [0x9ab2c0, 60, 300], sun: [0xcfe0ee, 1.5], amb: 0.5 },
      { top: 0x2d3a55, low: 0x66748c, fog: [0x5f6d86, 50, 260], sun: [0xa9b9dc, 1.3], amb: 0.45 },
    ],
    air: ['none', 'rain', 'rain'],
    grass: 0x9ccf3c,
    deep: 0x5ba83a,
    rail: [0xffc414, 0xffffff, 0x2fa8e0, 0xffffff],
    plants: [['sunflower', 6], ['round', 2.5], ['melon', 1.5], ['rock', 0.4]],
    card: ['#38aef5', '#ffd23f'],
  },
  thu: {
    ...base,
    moods: [
      { ...day, top: 0x6fb2dd, low: 0xffe6bd, fog: [0xf7dcb4, 120, 400], sun: [0xffdca0, 2.8] },
      { top: 0x8b7a9c, low: 0xf0b98a, fog: [0xe0b08c, 70, 320], sun: [0xffc58a, 2.3], amb: 0.48 },
    ],
    air: ['leaf', 'leaf'],
    grass: 0xd8b04a,
    deep: 0xb98a3a,
    edge: 0xe8c98a,
    rail: [0xd9622b, 0xfff1d6, 0x8a4b2a, 0xfff1d6],
    plants: [['maple', 4], ['amber', 3.5], ['hay', 1], ['shroom', 0.8], ['rock', 0.5]],
    card: ['#f0a04b', '#b5542a'],
  },
  dong: {
    ...base,
    moods: [{ top: 0x8fc4e6, low: 0xeef8ff, fog: [0xe2f1fa, 90, 340], sun: [0xfff4e2, 2.2], amb: 0.55 }],
    air: ['snow'],
    grass: 0xf4faff,
    deep: 0xd6e8f5,
    edge: 0xe6f2fb,
    rock: 0x9db6c9,
    water: 0x8fdcf2,
    road: [0x7f8ba6, 0x79859f],
    curb: [0xffffff, 0x4aa8e8],
    rail: [0x4aa8e8, 0xffffff, 0xe8505b, 0xffffff],
    plants: [['snowpine', 6], ['snowman', 0.7], ['igloo', 0.35], ['ice', 1]],
    peaks: [0xa9c3d8, 0xffffff],
    card: ['#dff2ff', '#7fb9e6'],
  },
  nui: {
    ...base,
    moods: [{ ...day, top: 0x58a9df, low: 0xe9ecd8, fog: [0xd5e2d9, 120, 430] }],
    relief: 34,
    grass: 0x8dbb52,
    deep: 0x5c8f45,
    edge: 0xcfae7c,
    rock: 0xa5795a,
    rail: [0x9a6238, 0xe9d7b0, 0x9a6238, 0xe9d7b0],
    plants: [['pine', 6], ['rock', 2.5], ['round', 1], ['shroom', 0.5]],
    dense: 1700,
    peaks: [0x8f8579, 0xffffff],
    card: ['#9cc7a0', '#8b6a4c'],
  },
  bien: {
    ...base,
    moods: [{ ...day, top: 0x2fa9ee, low: 0xd3f6ff, fog: [0xc4effa, 140, 460], sun: [0xfff2d2, 3] }],
    land: 'sea',
    grass: 0xf6dfa4,
    deep: 0xe9c98a,
    edge: 0xfbe9b8,
    rock: 0xe0bd83,
    water: 0x22b5d8,
    road: [0xb98a5c, 0xae7f52],
    curb: [0xffffff, 0x2fa8e0],
    rail: [0x2fa8e0, 0xffffff, 0xff7f5a, 0xffffff],
    plants: [['palm', 5], ['parasol', 1.6], ['shell', 1.6], ['rock', 0.8]],
    dense: 2600,
    card: ['#22b5d8', '#f6dfa4'],
  },
  troi: {
    ...base,
    moods: [
      { top: 0x3d9df2, low: 0xffe9f4, fog: [0xe8effc, 140, 470], sun: [0xfff0d8, 2.9], amb: 0.6 },
      { top: 0x0f1440, low: 0x55458c, fog: [0x3b3672, 90, 380], sun: [0xb9c4ff, 1.9], amb: 0.55 },
    ],
    air: ['none', 'spark'],
    land: 'sky',
    edge: 0xf3e6ff,
    rock: 0xb9aee6,
    road: [0x9c93cf, 0x938ac6],
    curb: [0xffffff, 0xffc1dc],
    rail: [0xffc1dc, 0xffffff, 0xaedcff, 0xffffff],
    plants: [],
    dense: 0,
    card: ['#7fc4ff', '#2a2560'],
  },
  rung: {
    ...base,
    moods: [{ ...day, top: 0x4fb7c9, low: 0xd9f2c4, fog: [0xb5dcb0, 60, 300], sun: [0xfff2c4, 2.6], amb: 0.52 }],
    air: ['spark'],
    relief: 26,
    grass: 0x4fae45,
    deep: 0x2f8a48,
    edge: 0xa9824f,
    rock: 0x7d6a4c,
    road: [0x8a6f52, 0x82684c],
    curb: [0xd9c08a, 0x4f8a3f],
    rail: [0x8a6844, 0x6fbf4a, 0x8a6844, 0xffd23f],
    plants: [['jungle', 5], ['banana', 2.4], ['fern', 4], ['shroom', 1], ['rock', 0.5]],
    dense: 1900,
    peaks: [0x4f8f5a, 0x8fd07a],
    card: ['#2f9a55', '#a9d94f'],
  },
  cat: {
    ...base,
    moods: [
      { top: 0x3f9fe0, low: 0xffe9bd, fog: [0xf9e0ae, 130, 430], sun: [0xffe6b0, 3.1], amb: 0.5 },
      { top: 0xc98d4c, low: 0xe5b574, fog: [0xdca866, 12, 92], sun: [0xffcf94, 1.7], amb: 0.55 },
    ],
    air: ['none', 'sand'],
    relief: 24,
    grass: 0xf0c97c,
    deep: 0xe0ac5c,
    edge: 0xf7dda0,
    rock: 0xcf8a50,
    water: 0x35c3d8,
    road: [0xc99f66, 0xc2975e],
    curb: [0xfff1d0, 0xe0703a],
    rail: [0xe0703a, 0xfff1d0, 0x2fa8a0, 0xfff1d0],
    plants: [['cactus', 4], ['barrel', 2], ['mesa', 1.2], ['bones', 0.5], ['rock', 1.2], ['palm', 0.4]],
    dense: 900,
    peaks: [0xd08a52, 0xe9b277],
    card: ['#f6c768', '#d9743a'],
  },
  pho: {
    ...base,
    moods: [
      { top: 0x141a4a, low: 0x7a4fb0, fog: [0x4a3f86, 90, 380], sun: [0xc7d2ff, 2.1], amb: 0.62 },
      { top: 0x101f4c, low: 0x3f7fc0, fog: [0x33588f, 90, 380], sun: [0xc7e6ff, 2.1], amb: 0.62 },
    ],
    air: ['spark', 'spark'],
    relief: 6,
    grass: 0x3a4478,
    deep: 0x2f3868,
    edge: 0x8f9bd0,
    rock: 0x4a5590,
    road: [0x3c4366, 0x383f61],
    curb: [0x57e6ff, 0xff5fc8],
    rail: [0xe6ecff, 0x57e6ff, 0xe6ecff, 0xff5fc8],
    plants: [['tower', 2.2], ['spire', 1.4], ['holo', 3], ['lamp', 2]],
    dense: 620,
    cloud: 0x7f78b8,
    card: ['#3a2f8a', '#38d6f0'],
  },
  tet: {
    ...base,
    moods: [{ top: 0x2a1a55, low: 0xf08a5a, fog: [0xb5647a, 90, 380], sun: [0xffc890, 2.2], amb: 0.62 }],
    air: ['petal'],
    grass: 0x7fae4a,
    deep: 0x55873f,
    edge: 0xe7b56a,
    road: [0x7d5f6e, 0x765867],
    curb: [0xffd23f, 0xe3342f],
    rail: [0xe3342f, 0xffd23f, 0xe3342f, 0xffd23f],
    plants: [['mai', 4], ['dao', 4], ['cake', 1], ['lantern', 1.5]],
    dense: 1400,
    cloud: 0xe8a0a0,
    card: ['#c8242b', '#ffd23f'],
  },
  ma: {
    ...base,
    moods: [{ top: 0x140d2c, low: 0x6b3f86, fog: [0x4b3564, 45, 250], sun: [0xc4b4ff, 1.9], amb: 0.5 }],
    air: ['mist'],
    grass: 0x5a5c40,
    deep: 0x3f4236,
    edge: 0x7a6a52,
    rock: 0x5b4a5e,
    water: 0x57d64b,
    road: [0x57506e, 0x514a67],
    curb: [0xff8a1f, 0x3a2f4d],
    rail: [0xff8a1f, 0x3a2f4d, 0x8b5cf0, 0x3a2f4d],
    plants: [['dead', 4], ['jack', 1.8], ['grave', 1.8], ['rock', 0.4]],
    dense: 1300,
    cloud: 0x6a5688,
    peaks: [0x2c2140, 0x3a2c52],
    card: ['#4b2a6b', '#ff8a1f'],
  },
  dao: {
    ...base,
    moods: [
      { top: 0x2f6fe8, low: 0xd8ccff, fog: [0xcfd2ff, 150, 480], sun: [0xfff4e0, 2.8], amb: 0.62 },
      { top: 0x4a35b0, low: 0xffb3e2, fog: [0xc9a8ee, 120, 420], sun: [0xffe2f4, 2.4], amb: 0.6 },
    ],
    air: ['none', 'spark'],
    land: 'sky',
    edge: 0xe4dcff,
    rock: 0x7f78b8,
    road: [0x5c6aa6, 0x55639e],
    curb: [0xffffff, 0x22c9e8],
    rail: [0x22c9e8, 0xffffff, 0x8b5cf0, 0xffffff],
    plants: [],
    dense: 0,
    card: ['#7a5cf0', '#4de3f5'],
  },
};
