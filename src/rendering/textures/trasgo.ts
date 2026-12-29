import {
  TRASGO_FRAMES,
  TRASGO_H,
  TRASGO_W,
  drawTrasgo,
  trasgoLook,
  createRng,
  type TrasgoLook,
} from '@core';
import type { Texture } from 'pixi.js';
import { rasterTexture } from '../pixel/rasterTexture';

/** A mesma densidade das criaturas de tamanho médio: são vizinhos, e não monstros. */
export const TRASGO_PIXEL = 1.55;

/** Cada um tem a sua cara, e a folha dela é pintada uma vez. */
export class TrasgoWardrobe {
  private readonly sheets = new Map<string, Texture[]>();

  sheet(genes: readonly number[]): Texture[] {
    const look = trasgoLook(genes);
    const key = `${look.skin}:${look.cloak}:${look.eye}:${look.ears}`;
    let sheet = this.sheets.get(key);
    if (!sheet) {
      sheet = Array.from({ length: TRASGO_FRAMES }, (_unused, frame) => paint(look, frame));
      this.sheets.set(key, sheet);
    }
    return sheet;
  }
}

function paint(look: TrasgoLook, frame: number): Texture {
  const data = new Uint8ClampedArray(TRASGO_W * TRASGO_H * 4);
  drawTrasgo(
    (x, y, rgb) => {
      const at = (y * TRASGO_W + x) * 4;
      data[at] = (rgb >> 16) & 0xff;
      data[at + 1] = (rgb >> 8) & 0xff;
      data[at + 2] = rgb & 0xff;
      data[at + 3] = 255;
    },
    look,
    frame,
  );
  return rasterTexture({ width: TRASGO_W, height: TRASGO_H, data });
}

export const BURROW_W = 46;
export const BURROW_H = 28;

/** A toca: um monte de barro e folha com uma boca escura, e dois olhos lá dentro às vezes. */
export function burrowTextures(): Texture[] {
  return [0, 1].map((watching) => {
    const data = new Uint8ClampedArray(BURROW_W * BURROW_H * 4);
    const rng = createRng(77);
    const set = (x: number, y: number, rgb: number): void => {
      if (x < 0 || y < 0 || x >= BURROW_W || y >= BURROW_H) return;
      const at = (y * BURROW_W + x) * 4;
      data[at] = (rgb >> 16) & 0xff;
      data[at + 1] = (rgb >> 8) & 0xff;
      data[at + 2] = rgb & 0xff;
      data[at + 3] = 255;
    };
    const cx = BURROW_W / 2;
    const floor = BURROW_H - 2;
    for (let y = 0; y < BURROW_H - 1; y++) {
      const t = 1 - (floor - y) / 22;
      if (t <= 0) continue;
      const half = Math.sqrt(1 - (1 - t) ** 2) * 21;
      for (let x = Math.ceil(cx - half); x < cx + half; x++) {
        const high = (floor - y) / 22;
        const side = (x - cx) / 21;
        const lit = high - side * 0.35 + (rng.next() - 0.5) * 0.3;
        set(x, y, lit > 0.62 ? 0x8a6a3c : lit > 0.25 ? 0x6e5230 : 0x523b24);
      }
    }
    // Musgo e folha velha por cima, em tufos.
    for (let i = 0; i < 46; i++) {
      const turn = Math.PI * (0.08 + rng.next() * 0.84);
      const x = Math.round(cx - Math.cos(turn) * (17 + rng.next() * 3));
      const y = Math.round(floor - Math.sin(turn) * (17 + rng.next() * 4));
      const moss = rng.pick([0x5f8a3a, 0x78a548, 0x4a6e30, 0xa8743c]);
      set(x, y, moss);
      set(x + 1, y, moss);
      if (rng.chance(0.5)) set(x, y - 1, moss);
    }
    // A boca.
    for (let y = 0; y < 13; y++) {
      const half = Math.round(Math.sqrt(1 - (y / 13) ** 2) * 8);
      for (let x = -half; x <= half; x++) {
        set(Math.round(cx) + x, floor - y, Math.abs(x) === half ? 0x3a2918 : 0x17100c);
      }
    }
    if (watching) {
      for (const x of [-4, -3, 2, 3]) {
        set(Math.round(cx) + x, floor - 6, 0xffd23f);
        set(Math.round(cx) + x, floor - 5, 0xffd23f);
      }
    }
    return rasterTexture({ width: BURROW_W, height: BURROW_H, data });
  });
}
