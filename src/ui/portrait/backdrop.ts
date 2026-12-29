import { BIOME, blend, clamp01, makeNoise } from '@core';
import { PORTRAIT_H, PORTRAIT_W } from './paintPortrait';

/**
 * O FUNDO DO RETRATO — onde ela está agora.
 *
 * O retrato fica parado na tela enquanto ela anda pelo mundo; o fundo é o que
 * mantém os dois ligados. Atravessou para a serra, atrás dela neva. Anoiteceu,
 * acendem as estrelas.
 */

const NIGHT = 0x1b2350;

interface Scene {
  sky: readonly [number, number, number];
  far: number;
  near: number;
  ground: number;
}

const SCENES: Record<number, Scene> = {
  [BIOME.meadow]: {
    sky: [0x9fd8ee, 0xc4e8ee, 0xe6f4e2],
    far: 0x9fce8c,
    near: 0x7dbb62,
    ground: 0x66a84e,
  },
  [BIOME.forest]: {
    sky: [0x86bfae, 0xa4d0b0, 0xc6dfb4],
    far: 0x6ba077,
    near: 0x44805a,
    ground: 0x3b6e48,
  },
  [BIOME.snow]: {
    sky: [0x9cc4e6, 0xbedaf0, 0xe2eef8],
    far: 0xb3cbe2,
    near: 0xdde9f4,
    ground: 0xf2f7fc,
  },
  [BIOME.desert]: {
    sky: [0xf2b98a, 0xf7cf9c, 0xfbe4b8],
    far: 0xdf9f6a,
    near: 0xe9bd78,
    ground: 0xf0cf90,
  },
  [BIOME.wetland]: {
    sky: [0x8ec2b8, 0xaed2be, 0xd2e0bc],
    far: 0x79a890,
    near: 0x5d9080,
    ground: 0x4f8a86,
  },
};

const hash = (x: number, y: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const noise = makeNoise(77);

/** A altura do horizonte em cada coluna, de uma crista. */
const ridge = (x: number, base: number, sway: number, seed: number): number =>
  base - (noise(x * 0.045 + seed, seed) - 0.5) * 2 * sway;

/**
 * Engrossa o pixel do cenário.
 *
 * Ela é feita de quadradões; com o fundo desenhado fino atrás, pareceria um
 * adesivo colado numa fotografia.
 */
function chunky(data: Uint8ClampedArray): void {
  const row = PORTRAIT_W * 4;
  for (let y = 0; y < PORTRAIT_H; y += 2) {
    for (let x = 0; x < PORTRAIT_W; x += 2) {
      const i = y * row + x * 4;
      for (let c = 0; c < 3; c++) data[i + 4 + c] = data[i + c]!;
    }
    data.copyWithin((y + 1) * row, y * row, (y + 1) * row);
  }
}

export function paintBackdrop(
  data: Uint8ClampedArray,
  biome: number,
  darkness: number,
  rain: number,
  time: number,
): void {
  const scene = SCENES[biome] ?? SCENES[BIOME.meadow]!;
  const night = clamp01(darkness) * 0.68;
  const dim = (rgb: number, t = night): number =>
    blend(rain > 0.2 ? blend(rgb, 0x7d8c9c, Math.min(0.45, rain * 0.5)) : rgb, NIGHT, t);
  const put = (x: number, y: number, rgb: number): void => {
    if (x < 0 || y < 0 || x >= PORTRAIT_W || y >= PORTRAIT_H) return;
    const i = (Math.floor(y) * PORTRAIT_W + Math.floor(x)) * 4;
    data[i] = (rgb >> 16) & 255;
    data[i + 1] = (rgb >> 8) & 255;
    data[i + 2] = rgb & 255;
    data[i + 3] = 255;
  };

  const snowy = biome === BIOME.snow;
  for (let x = 0; x < PORTRAIT_W; x++) {
    const far = snowy
      ? 34 - Math.abs(((x + 9) % 34) - 17) * -0.9 - 15 + hash(x >> 1, 3)
      : ridge(x, 38, biome === BIOME.desert ? 5 : 8, 3.1);
    const near = ridge(x, 50, 5, 9.7);
    for (let y = 0; y < PORTRAIT_H; y++) {
      let rgb: number;
      if (y > 62) rgb = scene.ground;
      else if (y > near) rgb = y < near + 2 ? blend(scene.near, 0xffffff, 0.18) : scene.near;
      else if (y > far) rgb = snowy && y < far + 5 + hash(x, 1) * 3 ? 0xf6fafe : scene.far;
      else {
        const t = y / 40 + (((x + y) & 1) === 0 ? 0.04 : -0.04);
        rgb = t < 0.42 ? scene.sky[0] : t < 0.8 ? scene.sky[1] : scene.sky[2];
      }
      put(x, y, dim(rgb));
    }
  }

  if (darkness > 0.45) {
    for (let i = 0; i < 22; i++) {
      const x = Math.floor(hash(i, 5) * PORTRAIT_W);
      const y = Math.floor(hash(i, 9) * 30);
      if (Math.sin(time * 1.7 + i * 2.1) > -0.4) put(x, y, i % 5 === 0 ? 0xfff2c0 : 0xb9c6f0);
    }
  }

  switch (biome) {
    case BIOME.meadow:
      // A copa da cerejeira, entrando pelo canto.
      for (let y = 0; y < 22; y++) {
        for (let x = 40; x < PORTRAIT_W; x++) {
          const edge =
            Math.hypot((x - 68) / 24, (y + 2) / 19) + (hash(x >> 1, y >> 1) - 0.5) * 0.28;
          if (edge < 1) {
            put(x, y, dim(edge < 0.5 ? 0xe58fb4 : hash(x, y) > 0.6 ? 0xfbd2e2 : 0xf3b0cc));
          }
        }
      }
      for (let i = 0; i < 5; i++) {
        const fall = (time * (5 + i) + i * 19) % 84;
        put(70 - fall * 0.7 + Math.sin(time * 2 + i) * 3, fall - 6, dim(0xfbd2e2));
      }
      break;
    case BIOME.forest:
      for (const [x, w] of [
        [4, 5],
        [60, 6],
        [18, 3],
        [50, 3],
      ] as const) {
        for (let y = 0; y < 64; y++) {
          for (let dx = 0; dx < w; dx++) {
            put(x + dx, y, dim(dx === 0 ? 0x6e5a44 : dx === w - 1 ? 0x3e3028 : 0x574434));
          }
        }
      }
      for (let x = 0; x < PORTRAIT_W; x++) {
        const hang = 7 + noise(x * 0.12, 4) * 11;
        for (let y = 0; y < hang; y++)
          put(x, y, dim(hash(x >> 1, y >> 1) > 0.5 ? 0x3f7a4e : 0x2f6442));
      }
      break;
    case BIOME.snow:
      for (let i = 0; i < 26; i++) {
        const speed = 7 + (i % 4) * 3;
        const y = (time * speed + i * 31) % (PORTRAIT_H + 4);
        const x = (hash(i, 2) * PORTRAIT_W + Math.sin(time + i) * 4 + PORTRAIT_W) % PORTRAIT_W;
        put(x, y, dim(0xffffff, night * 0.4));
        if (i % 5 === 0) put(x + 1, y, dim(0xffffff, night * 0.4));
      }
      break;
    case BIOME.desert: {
      // O sol baixo, e um cacto de companhia.
      for (let y = 6; y < 22; y++) {
        for (let x = 48; x < 66; x++) {
          if (Math.hypot(x - 57, y - 14) < 7) put(x, y, dim(0xfff0c8));
        }
      }
      for (let y = 30; y < 56; y++)
        for (let x = 6; x < 11; x++) put(x, y, dim(x === 6 ? 0x8fbf6a : 0x5f9450));
      for (let y = 36; y < 45; y++) for (let x = 1; x < 4; x++) put(x, y, dim(0x5f9450));
      for (let x = 1; x < 7; x++) for (let y = 43; y < 46; y++) put(x, y, dim(0x5f9450));
      break;
    }
    case BIOME.wetland:
      for (let y = 56; y < PORTRAIT_H; y++) {
        for (let x = 0; x < PORTRAIT_W; x++) {
          if (Math.sin(x * 0.4 + y * 2.3 + time * 1.4) > 0.86) put(x, y, dim(0x9cd0c4));
        }
      }
      for (const [x, h] of [
        [3, 30],
        [7, 22],
        [66, 34],
        [62, 24],
        [69, 26],
      ] as const) {
        const lean = Math.sin(time * 1.1 + x) * 1.2;
        for (let i = 0; i < h; i++) put(x + (lean * i) / h, 64 - i, dim(0x55824c));
        for (let i = 0; i < 7; i++) {
          put(x + lean, 64 - h - i + 4, dim(0x7a5232));
          put(x + lean + 1, 64 - h - i + 4, dim(0x5c3c26));
        }
      }
      break;
  }

  if (rain > 0.25) {
    for (let i = 0; i < 24; i++) {
      const y = (time * 90 + i * 37) % (PORTRAIT_H + 8);
      const x = (hash(i, 6) * 90 - y * 0.25 + 90) % PORTRAIT_W;
      for (let d = 0; d < 4; d++) put(x - d * 0.25, y + d, dim(0xb8d8f0, night * 0.5));
    }
  }
  chunky(data);
}
