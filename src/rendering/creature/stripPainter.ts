import { FACE, PART, STAGE, drawFigure, type FaceId, type Look } from '@core';
import { CELL_GAP, CELL_H, CELL_W, type Pose, type Raster } from './pose';

/**
 * O PINTOR DE TIRAS — põe cada criatura dentro das animações feitas à mão.
 *
 * O gesto vem da folha, o corpo vem do genoma e a cara vem do que ela sente. O
 * desenho em si — cada pixel da orelha, do olho, da boca — é o de `@core/figure`,
 * o mesmo que o retrato usa. Aqui só se cuida do que é da TIRA: a folga em volta
 * do quadro, a bola na mão, o coração que sobe.
 *
 * O primeiro de todos, com a cara de sempre, sai daqui idêntico à folha.
 */

/** Folga em volta do quadro original: orelhas para cima, cauda para o lado. */
export const PAD_X = 6;
export const PAD_TOP = 8;
export const PAD_BOTTOM = 2;
export const CELL_OUT_W = CELL_W + PAD_X * 2;
export const CELL_OUT_H = CELL_H + PAD_TOP + PAD_BOTTOM;

export { STAGE };

export interface StripStyle {
  look: Look;
  stage?: number;
  /** A cara da cena inteira, quando a cena É uma emoção. */
  scene?: FaceId;
  /** A cara do humor, para os quadros em que a folha deixou o rosto neutro. */
  mood?: FaceId;
  /** Depois desta coluna mora um objeto que JÁ existe no jardim (`bodyCut`). */
  cut?: number;
}

/** Pinta um quadro em `out`, na posição `column`. */
export function paintFrame(
  out: Raster,
  column: number,
  strip: Raster,
  frame: number,
  pose: Pose | null,
  style: StripStyle,
): void {
  const { look, stage = STAGE.adult, scene, mood = FACE.calm, cut = CELL_W } = style;
  const originX = column * CELL_OUT_W;
  const blit = (x: number, y: number, rgb: number, alpha: number): void => {
    const px = x + PAD_X;
    const py = y + PAD_TOP;
    if (px < 0 || py < 0 || px >= CELL_OUT_W || py >= CELL_OUT_H) return;
    const i = (py * out.width + originX + px) * 4;
    out.data[i] = (rgb >> 16) & 255;
    out.data[i + 1] = (rgb >> 8) & 255;
    out.data[i + 2] = rgb & 255;
    out.data[i + 3] = alpha;
  };
  /** O que está na folha, do jeito que foi desenhado. */
  const source = (x: number, y: number): void => {
    const i = (y * strip.width + frame * (CELL_W + CELL_GAP) + x) * 4;
    const alpha = strip.data[i + 3] ?? 0;
    if (alpha === 0) return;
    blit(x, y, (strip.data[i]! << 16) | (strip.data[i + 1]! << 8) | strip.data[i + 2]!, alpha);
  };

  if (!pose) {
    // Sem rosto não há o que repintar: o quadro entra como foi desenhado.
    for (let y = 0; y < CELL_H; y++) for (let x = 0; x < CELL_W; x++) source(x, y);
    return;
  }

  // A sombra da tira fica de fora: quem põe o corpo no chão é a camada de
  // sombras do jardim, que sabe a que altura ele está. Duas seriam uma a mais —
  // e, no colo, a da tira subiria junto com ela.
  drawFigure((x, y, rgb) => blit(x, y, rgb, 255), pose, {
    look,
    stage,
    frame,
    face: scene ?? (pose.calmEyes && mood !== FACE.calm ? mood : null),
    eyesOnly: scene === undefined && !pose.calmMouth,
  });

  // Por último o que não é ela: a bola na mão, o coração, o “z” do sono. Na
  // tira eles já estavam na frente do corpo.
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < cut; x++) if (pose.parts[y * CELL_W + x] === PART.thing) source(x, y);
  }
}

/** A tira inteira, para uma aparência. */
export function paintStrip(
  strip: Raster,
  poses: readonly (Pose | null)[],
  style: StripStyle,
): Raster {
  const width = CELL_OUT_W * poses.length;
  const out: Raster = {
    width,
    height: CELL_OUT_H,
    data: new Uint8ClampedArray(width * CELL_OUT_H * 4),
  };
  poses.forEach((pose, i) => paintFrame(out, i, strip, i, pose, style));
  return out;
}
