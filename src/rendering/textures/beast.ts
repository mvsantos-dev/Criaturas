import { createRng, rampOf } from '@core';
import type { Raster } from '../creature/pose';
import { Canvas } from '../flora/paintFlora';

/**
 * A FERA.
 *
 * Tudo no jardim é redondo e claro. Ela é feita ao contrário: baixa, comprida, escura,
 * com o lombo em pontas e os olhos acesos — para se saber o que é de longe, e para
 * quem nunca a viu não precisar que ninguém explique.
 *
 * Mesma densidade de pixel do resto. Oito quadros: quatro de corrida, dois de bote, um
 * encolhido e um parado; e ela sai do chão de baixo para cima, cortada na linha dele.
 */
export const BEAST_PIXEL = 0.86;
export const BEAST_FOOT = 0.9;
const WIDTH = 68;
/** O meio do corpo, em fração da largura: é por ali que ela vira. */
export const BEAST_MIDDLE = 28 / WIDTH;
const HEIGHT = 42;
const FLOOR = 37;

export const BEAST_FRAME = {
  run: [0, 1, 2, 3],
  open: 4,
  shut: 5,
  cowed: 6,
  still: 7,
} as const;

const fur = rampOf(0x4a3a63);
const dark = rampOf(0x2f2444);
const maw = 0x8f2436;
const tooth = 0xf4eeda;
const ember = 0xffd23f;

interface Stance {
  /** Quanto cada pata está à frente, em pixels: dianteira, dianteira, traseira, traseira. */
  legs: readonly [number, number, number, number];
  lift: readonly [number, number, number, number];
  bob: number;
  jaw: number;
  /** Cabeça para a frente e para baixo. */
  reach: number;
  drop: number;
  ears: number;
}

const STANCES: readonly Stance[] = [
  { legs: [6, 2, -5, -1], lift: [0, 2, 0, 2], bob: 0, jaw: 1, reach: 1, drop: 1, ears: 0 },
  { legs: [2, -2, -1, 3], lift: [0, 3, 2, 0], bob: -2, jaw: 1, reach: 2, drop: 0, ears: 0 },
  { legs: [-3, 5, 4, -4], lift: [2, 0, 0, 3], bob: 0, jaw: 1, reach: 1, drop: 1, ears: 0 },
  { legs: [-1, 3, 1, -2], lift: [3, 0, 2, 0], bob: -1, jaw: 1, reach: 0, drop: 0, ears: 0 },
  { legs: [4, 2, -4, -2], lift: [0, 0, 0, 0], bob: 1, jaw: 6, reach: 5, drop: -2, ears: 1 },
  { legs: [4, 2, -4, -2], lift: [0, 0, 0, 0], bob: 2, jaw: 0, reach: 7, drop: 5, ears: 1 },
  { legs: [1, 0, 1, 0], lift: [0, 0, 0, 0], bob: 5, jaw: 0, reach: -3, drop: 5, ears: 3 },
  { legs: [1, -1, 0, -2], lift: [0, 0, 0, 0], bob: 0, jaw: 1, reach: 0, drop: 0, ears: 0 },
];

function blob(
  c: Canvas,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ramp: typeof fur,
  noise: () => number,
): void {
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      const d = Math.pow(Math.abs(x / rx), 2.2) + Math.pow(Math.abs(y / ry), 2.2);
      if (d > 1) continue;
      const light = (-x / rx) * 0.2 - (y / ry) * 0.8 + (noise() - 0.5) * 0.4;
      c.set(
        cx + x,
        cy + y,
        light > 0.55
          ? ramp.light
          : light > -0.15
            ? ramp.base
            : light > -0.6
              ? ramp.shade
              : ramp.deep,
      );
    }
  }
}

function paint(stance: Stance): Raster {
  const c = new Canvas(WIDTH, HEIGHT);
  const rng = createRng(4021);
  const noise = (): number => rng.next();
  const { bob } = stance;
  const back = 20 + bob;

  const leg = (x: number, i: number, ramp: typeof fur): void => {
    const top = back + 5;
    const foot = FLOOR - stance.lift[i]!;
    const forward = stance.legs[i]!;
    for (let y = top; y <= foot; y++) {
      const t = (y - top) / Math.max(1, foot - top);
      // O joelho quebra para trás: é pata de bicho, não é poste.
      const px = x + forward * t - Math.sin(t * Math.PI) * 2;
      const half = t < 0.4 ? 3 : 2;
      for (let k = -half; k <= half; k++) {
        c.set(px + k, y, k < 0 ? ramp.base : ramp.shade);
      }
    }
    for (let k = -2; k <= 4; k++) c.set(x + forward + k, foot, ramp.deep);
    for (const k of [0, 2, 4]) c.set(x + forward + k, foot, tooth);
  };

  // As patas de lá, mais escuras.
  leg(39, 1, dark);
  leg(15, 3, dark);

  // O rabo, em chicote.
  for (let i = 0; i < 13; i++) {
    const x = 11 - i * 0.8;
    const y = back - 2 - Math.sin(i * 0.28 + stance.legs[0] * 0.2) * 5 + (stance.ears > 2 ? i : 0);
    c.set(x, y, fur.base);
    c.set(x, y + 1, fur.shade);
    if (i < 8) c.set(x, y + 2, fur.deep);
  }

  blob(c, 17, back + 1, 10, 8, fur, noise);
  blob(c, 35, back - 1, 12, 10, fur, noise);
  blob(c, 26, back + 1, 12, 8, fur, noise);

  // O lombo em pontas.
  for (let i = 0; i < 9; i++) {
    const x = 11 + i * 3.6;
    const tall = 5 + Math.sin(i * 0.5) * 4;
    // Nasce do lombo, onde quer que o lombo esteja naquele quadro.
    let top = 0;
    while (top < back && !c.filled(Math.round(x), top)) top++;
    top += 1;
    for (let k = 0; k < tall; k++) {
      const half = (1 - k / tall) * 1.8;
      for (let d = -Math.round(half); d <= Math.round(half); d++) {
        c.set(x + d - k * 0.6, top - k, d < 0 ? dark.light : dark.base);
      }
    }
  }

  leg(37, 0, fur);
  leg(13, 2, fur);

  // A cabeça.
  const hx = 44 + stance.reach;
  const hy = 17 + bob + stance.drop;
  for (const [dx, tall] of [
    [-5, 7],
    [-1, 8],
  ] as const) {
    for (let k = 0; k < tall - stance.ears; k++) {
      const half = Math.max(0, 2 - k * 0.35);
      for (let d = -Math.round(half); d <= Math.round(half); d++) {
        c.set(
          hx + dx + d - k * (0.3 + stance.ears * 0.5),
          hy - 6 - k,
          d > 0 ? fur.shade : dark.base,
        );
      }
    }
  }
  blob(c, hx, hy, 9, 8, fur, noise);
  blob(c, hx + 6, hy + 2, 7, 5, fur, noise);
  // A boca, aberta o tanto que for.
  const jaw = stance.jaw;
  for (let k = 0; k <= jaw; k++) {
    for (let x = 0; x < 11 - k * 0.4; x++) c.set(hx + 2 + x, hy + 5 + k, maw);
  }
  for (let x = 0; x < 10; x++) {
    c.set(hx + 2 + x, hy + 6 + jaw, fur.shade);
    c.set(hx + 2 + x, hy + 7 + jaw, fur.deep);
  }
  if (jaw > 0) {
    for (const x of [4, 7, 10]) {
      c.set(hx + x, hy + 5, tooth);
      if (jaw > 2) c.set(hx + x, hy + 6, tooth);
      if (jaw > 3) c.set(hx + x - 1, hy + 5 + jaw, tooth);
    }
  } else {
    c.set(hx + 9, hy + 6, tooth);
    c.set(hx + 5, hy + 6, tooth);
  }
  c.set(hx + 12, hy, 0x17111f);
  c.set(hx + 12, hy + 1, 0x17111f);
  c.set(hx + 11, hy, 0x17111f);
  // Os olhos: acesos, e em fenda.
  const shut = stance.ears > 2;
  for (const x of [2, 7]) {
    c.set(hx + x, hy - 2, ember);
    c.set(hx + x + 1, hy - 2, ember);
    if (shut) continue;
    c.set(hx + x, hy - 1, ember);
    c.set(hx + x + 1, hy - 1, 0x17111f);
    c.set(hx + x + 2, hy - 1, ember);
    // A sobrancelha que a deixa com raiva.
    c.set(hx + x - 1, hy - 3, dark.deep);
    c.set(hx + x, hy - 3, dark.deep);
    c.set(hx + x + 1, hy - 3, dark.deep);
  }
  c.outline(dark.line, 0.8);
  return c;
}

export const paintBeast = (): Raster[] => STANCES.map(paint);

/** Só o que já saiu do chão: 0 é nada, 1 é ela inteira. */
export function rising(raster: Raster, shown: number): Raster {
  const c = new Canvas(raster.width, raster.height);
  const tall = Math.round(FLOOR * shown);
  const shift = FLOOR - tall;
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < raster.width; x++) {
      const i = (y * raster.width + x) * 4;
      const alpha = raster.data[i + 3]!;
      if (alpha === 0) continue;
      const rgb = (raster.data[i]! << 16) | (raster.data[i + 1]! << 8) | raster.data[i + 2]!;
      c.set(x, y + shift, rgb, alpha);
    }
  }
  return c;
}
