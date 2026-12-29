import type { ModPicture } from '@core';
import type { Texture } from 'pixi.js';
import { PixelBuffer } from '../pixel/PixelBuffer';

/** O chão de um objeto, na mesma altura dos que o jardim desenha. */
const FLOOR = 14;
const SIZE = 18;

/**
 * Uma coisa de mod, com a sombra que todas as outras têm: é a sombra que a põe no chão, e
 * quem desenhou não precisa saber disso.
 */
export function makeThingTexture({ width, height, pixels }: ModPicture): Texture {
  const buffer = new PixelBuffer(SIZE, SIZE);
  const left = Math.floor((SIZE - width) / 2);
  const top = Math.max(0, FLOOR - height);
  buffer.ellipse(SIZE / 2, Math.min(SIZE - 2, top + height), width * 0.36, 1.6, 0x1a1e12, 60);
  pixels.forEach((color, i) => {
    if (color >= 0) buffer.set(left + (i % width), top + Math.floor(i / width), color);
  });
  return buffer.toTexture();
}
