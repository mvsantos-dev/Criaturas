import { blend, createRng, rampOf } from '@core';
import type { Raster } from '../creature/pose';

/**
 * O CÉU EM VOLTA.
 *
 * O jardim acabava numa parede verde-escura. Agora acaba no ar: a ilha flutua,
 * e o que se vê além dela é céu, com nuvem passando devagar por baixo.
 */

/** Do alto para o horizonte. */
const SKY = [0x5e9fdc, 0x74b2e6, 0x8cc3ed, 0xa7d3f2, 0xc3e2f5, 0xdcedf3];

/** Uma coluna de céu em faixas lisas; o renderer a estica na tela. */
export function paintSkyBands(height = 40): Raster {
  const data = new Uint8ClampedArray(height * 4);
  for (let y = 0; y < height; y++) {
    const v = (y / (height - 1)) * (SKY.length - 1);
    const low = Math.min(SKY.length - 2, Math.floor(v));
    const rgb = blend(SKY[low]!, SKY[low + 1]!, v - low);
    data.set([(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, 255], y * 4);
  }
  return { width: 1, height, data };
}

/** Uma nuvem: bolotas sobre uma base reta, claras em cima e azuladas embaixo. */
export function paintCloud(seed: number): Raster {
  const rng = createRng(seed * 977 + 13);
  const width = 70 + rng.int(50);
  const height = 30;
  const data = new Uint8ClampedArray(width * height * 4);
  const tone = rampOf(0xe8f2fb);
  const puffs = 5 + rng.int(3);
  const base = height - 5;
  for (let p = 0; p < puffs; p++) {
    const t = (p + 0.5) / puffs;
    const r = 5 + Math.sin(t * Math.PI) * 11 * rng.range(0.45, 1.2);
    const cx = 10 + t * (width - 20);
    const cy = base - r * 0.55;
    for (let y = 0; y < base + 1; y++) {
      for (let x = 0; x < width; x++) {
        const d = Math.hypot((x - cx) / (r * 1.25), (y - cy) / r);
        if (d > 1) continue;
        const light = -(y - cy) / r - (x - cx) / (r * 3);
        const rgb = light > 0.25 ? 0xffffff : light > -0.35 ? tone.light : tone.shade;
        const i = (y * width + x) * 4;
        // A bolota de trás não escurece a da frente.
        if (data[i + 3]! > 0 && light < 0.1) continue;
        data[i] = (rgb >> 16) & 255;
        data[i + 1] = (rgb >> 8) & 255;
        data[i + 2] = rgb & 255;
        data[i + 3] = 235;
      }
    }
  }
  return { width, height, data };
}
