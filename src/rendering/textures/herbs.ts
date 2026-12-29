import { HERB_H, HERB_W, REMEDIES, drawHerb, type RemedyId } from '@core';
import type { Texture } from 'pixi.js';
import { rasterTexture } from '../pixel/rasterTexture';

/** O pixel da erva é maior que o do capim: senão ela some no meio dele. */
export const HERB_PIXEL = 1.5;

/** Cada erva, carregada e colhida. */
export const herbTextures = (): Map<number, { ripe: Texture; bare: Texture }> =>
  new Map(REMEDIES.map((id) => [id, { ripe: paint(id, true), bare: paint(id, false) }]));

function paint(id: RemedyId, ripe: boolean): Texture {
  const data = new Uint8ClampedArray(HERB_W * HERB_H * 4);
  drawHerb(
    (x, y, rgb) => {
      const at = (y * HERB_W + x) * 4;
      data[at] = (rgb >> 16) & 0xff;
      data[at + 1] = (rgb >> 8) & 0xff;
      data[at + 2] = rgb & 0xff;
      data[at + 3] = 255;
    },
    id,
    ripe,
  );
  return rasterTexture({ width: HERB_W, height: HERB_H, data });
}
