import { EGG_H, EGG_W, drawEgg, eggFrameAt, type Look } from '@core';
import { PORTRAIT_H, PORTRAIT_W } from './paintPortrait';

const ZOOM = 3;

/**
 * O retrato de quem ainda não nasceu: o mesmo ovo do jardim, de perto.
 *
 * Quanto mais perto da hora, mais ele se mexe; perto do fim dá para ver que tem
 * alguém empurrando. Esquentado pela mão, ganha um brilho em volta.
 */
export function paintShell(
  data: Uint8ClampedArray,
  look: Look,
  progress: number,
  warmth: number,
  time: number,
): void {
  const eager = progress * progress;
  const push = Math.sin(time * 1.7) > 0.9 - eager * 0.8 ? Math.round(Math.sin(time * 24)) : 0;
  const dot = (x: number, y: number, rgb: number): void => {
    for (let py = y * ZOOM; py < (y + 1) * ZOOM; py++) {
      for (let px = x * ZOOM; px < (x + 1) * ZOOM; px++) {
        if (px < 0 || py < 0 || px >= PORTRAIT_W || py >= PORTRAIT_H) continue;
        const i = (py * PORTRAIT_W + px) * 4;
        data[i] = (rgb >> 16) & 255;
        data[i + 1] = (rgb >> 8) & 255;
        data[i + 2] = rgb & 255;
        data[i + 3] = 255;
      }
    }
  };
  const left = (PORTRAIT_W / ZOOM - EGG_W) / 2;
  if (warmth > 0.1) {
    for (let y = 2; y < EGG_H; y++) {
      for (let x = 0; x < EGG_W + 4; x++) {
        const far = Math.hypot((x - 12) / 9, (y - 13) / 10.5);
        if (far < 0.95 + warmth * 0.2 && (x + y) % 2 === 0) dot(x, y, 0xffdf8f);
      }
    }
  }
  drawEgg((x, y, rgb) => dot(left + x + push, y, rgb), look, eggFrameAt(progress));
}
