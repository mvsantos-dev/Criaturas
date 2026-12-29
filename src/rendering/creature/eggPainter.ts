import { EGG_FRAMES, EGG_H, EGG_W, drawEgg, type Look } from '@core';
import type { Raster } from './pose';

/** Os seis quadros do ovo de uma criatura, lado a lado (ver `@core/egg`). */
export function paintEgg(look: Look): Raster {
  const width = EGG_W * EGG_FRAMES;
  const out: Raster = { width, height: EGG_H, data: new Uint8ClampedArray(width * EGG_H * 4) };
  for (let f = 0; f < EGG_FRAMES; f++) {
    drawEgg(
      (x, y, rgb) => {
        if (x < 0 || y < 0 || x >= EGG_W || y >= EGG_H) return;
        const i = (y * width + f * EGG_W + x) * 4;
        out.data[i] = (rgb >> 16) & 255;
        out.data[i + 1] = (rgb >> 8) & 255;
        out.data[i + 2] = rgb & 255;
        out.data[i + 3] = 255;
      },
      look,
      f,
    );
  }
  return out;
}
