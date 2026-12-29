import { Texture } from 'pixi.js';
import type { Raster } from '../creature/pose';

/** Pixels calculados viram textura — nítida, sem filtro. */
export function rasterTexture(image: Raster): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('rasterTexture: contexto 2D indisponível.');
  const pixels = ctx.createImageData(image.width, image.height);
  pixels.data.set(image.data);
  ctx.putImageData(pixels, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  return texture;
}

/** A última linha com tinta, em fração da altura: é onde a peça toca o chão. */
export function footOf(image: Raster): number {
  for (let y = image.height - 1; y >= 0; y--) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3]! > 0) return (y + 1) / image.height;
    }
  }
  return 1;
}
