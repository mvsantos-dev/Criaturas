import { createRng, rampOf, type Ramp } from '@core';
import type { Raster } from '../creature/pose';
import { Canvas } from '../flora/paintFlora';

/**
 * AS PEDRAS QUE PRENDEM.
 *
 * Uma pedra só, repetida doze vezes em roda, parece carimbo — e um muro de carimbos não
 * assusta ninguém. São quatro, da mesma família da pedra do campo (mesma luz da esquerda
 * de cima, mesmo contorno do próprio matiz), com ombro largo e pé pesado: elas têm de
 * parecer uma coisa que uma criatura do tamanho delas não tira do lugar.
 *
 * Sem sombra pintada: a sombra é do chão, e fica lá embaixo enquanto a pedra ainda está
 * caindo.
 */
export const STONE_LOOKS = 4;
/** Pixels de mundo por pixel do desenho. */
export const STONE_PIXEL = 0.8;
const WIDTH = 42;
const HEIGHT = 38;
/** Onde a pedra toca o chão, em fração da altura. */
export const STONE_FOOT = 0.84;

type Lump = readonly [x: number, y: number, rx: number, ry: number];
interface Look {
  tone: number;
  lumps: readonly Lump[];
  moss: number;
  crack: readonly (readonly [number, number])[];
}

const LOOKS: readonly Look[] = [
  {
    tone: 0x8b939c,
    lumps: [
      [12, 24, 10, 9],
      [30, 25, 10, 8],
      [21, 17, 14, 13],
    ],
    moss: 0,
    crack: [
      [24, 10],
      [23, 13],
      [25, 16],
      [23, 19],
      [24, 22],
    ],
  },
  {
    tone: 0x7f8a8c,
    lumps: [
      [15, 22, 13, 11],
      [29, 20, 11, 13],
      [22, 26, 16, 7],
    ],
    moss: 0.55,
    crack: [
      [16, 17],
      [18, 19],
      [17, 22],
      [19, 25],
    ],
  },
  {
    tone: 0x969089,
    lumps: [
      [21, 21, 16, 12],
      [17, 14, 9, 10],
      [32, 27, 8, 6],
    ],
    moss: 0.2,
    crack: [
      [27, 18],
      [25, 20],
      [28, 23],
      [27, 26],
    ],
  },
  {
    tone: 0x828b98,
    lumps: [
      [22, 16, 11, 15],
      [14, 26, 11, 7],
      [30, 25, 9, 8],
    ],
    moss: 0.35,
    crack: [
      [20, 8],
      [22, 11],
      [20, 14],
      [23, 18],
      [21, 21],
    ],
  },
];

const tone = (light: number, ramp: Ramp): number =>
  light > 0.78
    ? ramp.shine
    : light > 0.32
      ? ramp.light
      : light > -0.22
        ? ramp.base
        : light > -0.62
          ? ramp.shade
          : ramp.deep;

function paintStone(look: Look, seed: number): Raster {
  const c = new Canvas(WIDTH, HEIGHT);
  const rng = createRng(seed * 977 + 13);
  const rock = rampOf(look.tone);
  const moss = rampOf(0x6f9a4e);
  const floor = Math.round(HEIGHT * STONE_FOOT);
  for (const [cx, cy, rx, ry] of look.lumps) {
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        if (cy + y > floor) continue;
        if (Math.pow(Math.abs(x / rx), 2.5) + Math.pow(Math.abs(y / ry), 2.5) > 1) continue;
        // Faces, e não um degradê: a luz pula de um plano para o outro.
        const plane = x / rx < -0.18 ? 0.34 : x / rx > 0.42 ? -0.42 : 0;
        const light = plane - (y / ry) * 0.72 + (rng.next() - 0.5) * 0.24;
        c.set(cx + x, cy + y, tone(light, rock));
      }
    }
  }
  look.crack.forEach(([x, y], i) => {
    const next = look.crack[i + 1];
    if (!next) return;
    const tall = next[1] - y;
    for (let k = 0; k <= tall; k++) {
      const px = Math.round(x + ((next[0] - x) * k) / tall);
      c.set(px, y + k, rock.deep);
      c.set(px + 1, y + k, rock.light);
    }
  });
  if (look.moss > 0) {
    for (let x = 0; x < WIDTH; x++) {
      let y = 0;
      while (y < HEIGHT && !c.filled(x, y)) y++;
      if (y >= HEIGHT || rng.next() > look.moss + Math.sin(x * 0.55 + seed) * 0.4) continue;
      const thick = 2 + rng.int(3);
      for (let k = 0; k < thick; k++) {
        c.set(x, y + k, k === thick - 1 ? moss.shade : rng.next() < 0.4 ? moss.light : moss.base);
      }
    }
  }
  // Um tufo no pé: ela está NO chão, e não em cima dele.
  for (let i = 0; i < 7; i++) {
    const x = 6 + rng.int(WIDTH - 12);
    const tall = 1 + rng.int(3);
    for (let k = 0; k < tall; k++) c.set(x, floor - k, k === tall - 1 ? moss.light : moss.shade);
  }
  c.outline(rock.line, 0.72);
  return c;
}

export const paintStones = (): Raster[] => LOOKS.map((look, i) => paintStone(look, i + 1));
