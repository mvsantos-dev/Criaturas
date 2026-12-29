import { describe, expect, it } from 'vitest';
import { BIOME } from '@core';
import type { Raster } from '../creature/pose';
import { GROUND_PIXEL, WATER_FRAMES, paintGround } from './paintGround';

/** Um mundinho com um lago redondo no meio, neve de um lado e campo do outro. */
const plan = {
  width: 400,
  height: 400,
  seed: 5,
  isWater: (x: number, y: number) => Math.hypot(x - 200, y - 260) < 60,
  biomeAt: (x: number) => (x < 190 ? BIOME.snow : BIOME.meadow),
  hub: { x: 200, y: 200 },
};
const art = paintGround(plan);
const alphaAt = (image: Raster, x: number, y: number): number => {
  const X = Math.floor((x - y - art.originX) / GROUND_PIXEL);
  const Y = Math.floor(((x + y) / 2 - art.originY) / GROUND_PIXEL);
  return image.data[(Y * image.width + X) * 4 + 3]!;
};

describe('o chão pintado', () => {
  it('onde há água a terra tem um furo, e o leito aparece por ele', () => {
    expect(alphaAt(art.base, 200, 260)).toBe(0);
    expect(alphaAt(art.bed, 200, 260)).toBe(255);
    expect(alphaAt(art.base, 60, 60)).toBe(255);
    expect(alphaAt(art.bed, 60, 60)).toBe(0);
  });

  it('todo ponto do tabuleiro tem chão — nenhum bicho anda no céu', () => {
    for (let y = 2; y < 400; y += 7) {
      for (let x = 2; x < 400; x += 7) {
        expect(alphaAt(art.base, x, y) + alphaAt(art.bed, x, y)).toBe(255);
      }
    }
  });

  it('a ilha acaba: fora dela é céu', () => {
    expect(alphaAt(art.base, -52, -52)).toBe(0);
    expect(alphaAt(art.base, -90, 200)).toBe(0);
  });

  it('um lago é de um lugar só, mesmo com a fronteira passando por cima', () => {
    // O meio da água, dos dois lados da linha x = 190: o mesmo azul.
    const colour = (x: number, y: number): string => {
      const X = Math.floor((x - y - art.originX) / GROUND_PIXEL);
      const Y = Math.floor(((x + y) / 2 - art.originY) / GROUND_PIXEL);
      const i = (Y * art.bed.width + X) * 4;
      return [...art.bed.data.slice(i, i + 3)].join();
    };
    expect(colour(180, 262)).toBe(colour(204, 262));
  });

  it('o mesmo jardim sai sempre igual, e a água tem todos os quadros', () => {
    expect(art.water).toHaveLength(WATER_FRAMES);
    const again = paintGround(plan);
    expect(Buffer.from(again.base.data).equals(Buffer.from(art.base.data))).toBe(true);
  });
});
