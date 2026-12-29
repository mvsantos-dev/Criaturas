import { blend, rampOf, type Look } from '@core';
import type { Raster } from './pose';

/**
 * O OVO DE CADA UM.
 *
 * A casca é a primeira coisa que o jogador vê de uma criatura, e ela já conta:
 * a cor vem do corpo que está lá dentro, as pintas vêm da cor das manchas. Quem
 * presta atenção aprende a adivinhar — e errar também é bom.
 *
 * Seis quadros: inteiro, três de rachadura, a tampa levantando e, por fim, dois
 * olhos espiando da casca aberta.
 */
export const EGG_W = 20;
export const EGG_H = 24;
export const EGG_FRAMES = 6;

/** Largura de cada linha da casca, de cima para baixo. É ela que dá o ovo. */
const ROWS = [4, 6, 8, 10, 10, 12, 12, 12, 14, 14, 14, 14, 14, 12, 12, 10, 6];
const TOP = 5;

/** O risco da rachadura: a altura dele em cada coluna, em ziguezague. */
const CRACK = [0, 1, 1, 0, -1, -1, 0, 1, 2, 1, 0, -1, 0, 1];

export function paintEgg(look: Look): Raster {
  const width = EGG_W * EGG_FRAMES;
  const out: Raster = { width, height: EGG_H, data: new Uint8ClampedArray(width * EGG_H * 4) };
  const shell = rampOf(blend(look.body, 0xfff3dc, 0.58));
  const spot = rampOf(blend(look.mark, 0xfff3dc, 0.2));
  const skin = rampOf(look.body);

  // As pintas são sorteadas pela cor, não por um gerador: a mesma criatura tem
  // sempre a mesma casca, e irmãos de cores vizinhas têm cascas parecidas.
  let seed = (look.body ^ (look.mark << 3) ^ (look.cloth << 1)) >>> 0;
  const next = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 16) / 65536;
  };
  const spots = Array.from({ length: 6 }, (_, i) => ({
    x: 4 + next() * 12,
    y: TOP + 2 + i * 2.4 + next() * 1.5,
    r: 0.8 + next() * 1.3,
  }));

  for (let f = 0; f < EGG_FRAMES; f++) {
    const rgb = new Int32Array(EGG_W * EGG_H).fill(-1);
    const put = (x: number, y: number, color: number): void => {
      if (x >= 0 && y >= 0 && x < EGG_W && y < EGG_H) rgb[y * EGG_W + x] = color;
    };
    const split = TOP + 7;
    const open = f === 5;
    const lifted = f === 4 ? 2 : 0;

    for (let row = 0; row < ROWS.length; row++) {
      const w = ROWS[row]!;
      const x0 = (EGG_W - w) / 2;
      for (let i = 0; i < w; i++) {
        const x = x0 + i;
        const y = TOP + row;
        const edge = split + CRACK[(x - 3 + CRACK.length) % CRACK.length]!;
        const above = y < edge;
        if (open && above) continue;
        // Volume de esfera: a distância até o ponto onde o sol bate.
        const d = Math.hypot((x - 7.5) / 7, (y - TOP - 5) / 9.5);
        const spotted = spots.some((s) => Math.hypot(x - s.x, y - s.y) < s.r);
        const ramp = spotted ? spot : shell;
        const color =
          d < 0.22
            ? ramp.shine
            : d < 0.62
              ? ramp.light
              : d < 0.98
                ? ramp.base
                : d < 1.28
                  ? ramp.shade
                  : ramp.deep;
        put(x, y - (above ? lifted : 0), color);
      }
    }

    // A rachadura cresce de um quadro para o outro, a partir do meio.
    const reach = f === 1 ? 3 : f === 2 ? 5 : f >= 3 ? 8 : 0;
    if (!open) {
      for (let x = 3; x < EGG_W - 3; x++) {
        if (Math.abs(x - 9.5) > reach) continue;
        const y = split + CRACK[(x - 3) % CRACK.length]!;
        if (rgb[y * EGG_W + x]! < 0) continue;
        put(x, y, f === 4 ? 0x2a1a20 : shell.line);
        if (f === 4) put(x, y - 1, 0x2a1a20);
      }
      if (f === 3 || f === 4) {
        put(9, split + 2, shell.line);
        put(10, split + 3, shell.line);
        put(6, split - 2 - lifted, shell.line);
      }
    }
    if (f === 4) {
      // Dois olhos no escuro da fresta.
      for (const x of [7, 12]) put(x, split - 1, 0xffffff);
    }
    if (open) {
      // Ela, da testa para cima, com a casca pela metade em volta.
      const face = split - 3;
      for (let y = face - 3; y <= face + 4; y++) {
        for (let x = 5; x <= 14; x++) {
          if (y === face - 3 && (x === 5 || x === 14)) continue;
          const edge = split + CRACK[(x - 3) % CRACK.length]!;
          if (y >= edge) continue;
          const color = y <= face - 2 ? skin.light : x >= 13 ? skin.shade : skin.base;
          put(x, y, color);
        }
      }
      for (const x of [7, 11]) {
        put(x, face, 0xffffff);
        put(x, face + 1, 0xffffff);
        put(x + 1, face, 0x1f1620);
        put(x + 1, face + 1, 0x1f1620);
      }
    }

    const line = open ? skin.line : shell.line;
    const at = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= EGG_W || y >= EGG_H ? -1 : rgb[y * EGG_W + x]!;
    for (let y = 0; y < EGG_H; y++) {
      for (let x = 0; x < EGG_W; x++) {
        let color = at(x, y);
        if (color < 0) {
          const touches =
            at(x + 1, y) >= 0 || at(x - 1, y) >= 0 || at(x, y + 1) >= 0 || at(x, y - 1) >= 0;
          if (!touches) continue;
          color = open && y < split - 1 ? line : shell.line;
        }
        const i = (y * width + f * EGG_W + x) * 4;
        out.data[i] = (color >> 16) & 255;
        out.data[i + 1] = (color >> 8) & 255;
        out.data[i + 2] = color & 255;
        out.data[i + 3] = 255;
      }
    }
  }
  return out;
}

/** Qual quadro mostrar, dado o quanto falta para romper. */
export function eggFrameAt(progress: number, crackAt: number): number {
  if (progress < crackAt) return 0;
  const t = (progress - crackAt) / (1 - crackAt);
  return 1 + Math.min(EGG_FRAMES - 2, Math.floor(t * (EGG_FRAMES - 1)));
}
