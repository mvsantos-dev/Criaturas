import {
  FACE,
  HEAD_W,
  PART,
  STANDING_STANCE,
  TILT,
  drawFigure,
  type FaceId,
  type Glance,
  type Look,
  type Stance,
} from '@core';

/**
 * O RETRATO — a mesma criatura do jardim, de perto.
 *
 * De propósito NÃO é um desenho mais caprichado: é ela, com os mesmos doze
 * pixels de cabeça, só que cada pixel vira um quadradão. Se a do painel fosse
 * mais detalhada, seria outra — e a que anda pelo jardim é que é a sua.
 */
export const PORTRAIT_W = 72;
export const PORTRAIT_H = 72;
/** Quantos pixels do retrato vale um pixel do bichinho. */
const ZOOM = 4;
/** Onde o canto da cabeça cai, em pixels do bichinho. Sobra espaço para orelha. */
const HEAD_X = 3;
const HEAD_Y = 7;

export interface Face {
  face: FaceId;
  frame: number;
  glance: Glance;
  blink: boolean;
  /** O corpo sobe um pixel: é a respiração. */
  bob: number;
  /** 0..1, as marcas de sujeira. */
  dirt: number;
}

export const CALM: Face = {
  face: FACE.calm,
  frame: 0,
  glance: { x: 0, y: 0 },
  blink: false,
  bob: 0,
  dirt: 0,
};

/** As antenas da pose parada, um passo para fora: o balanço do ócio. */
const SWAYED: Stance = (() => {
  const from = STANDING_STANCE;
  const width = HEAD_W + 2;
  const parts = new Uint8Array(width * from.height);
  for (let y = 0; y < from.height; y++) {
    for (let x = 0; x < from.width; x++) {
      const part = from.parts[y * from.width + x]!;
      if (part === PART.none) continue;
      const bulb = part === PART.bulb || part === PART.glint;
      parts[y * width + x + 1 + (bulb ? (x < HEAD_W / 2 ? -1 : 1) : 0)] = part;
    }
  }
  return { ...from, parts, width, headX: 1, tilt: TILT.open };
})();

const MUD = 0x7a5a34;
const SPLASHES = [
  [1, 5],
  [10, 1],
  [9, 6],
  [2, 0],
  [3, 8],
  [8, 9],
  [0, 3],
  [6, 9],
] as const;

export function paintPortrait(
  data: Uint8ClampedArray,
  look: Look,
  stage: number,
  { face, frame, glance, blink, bob, dirt }: Face,
  sway = false,
): void {
  const stance = sway ? SWAYED : STANDING_STANCE;
  const dx = HEAD_X - stance.headX;
  const dy = HEAD_Y - stance.headY - bob;
  const put = (x: number, y: number, rgb: number): void => {
    const x0 = (x + dx) * ZOOM;
    const y0 = (y + dy) * ZOOM;
    for (let py = Math.max(0, y0); py < Math.min(PORTRAIT_H, y0 + ZOOM); py++) {
      for (let px = Math.max(0, x0); px < Math.min(PORTRAIT_W, x0 + ZOOM); px++) {
        const i = (py * PORTRAIT_W + px) * 4;
        data[i] = (rgb >> 16) & 255;
        data[i + 1] = (rgb >> 8) & 255;
        data[i + 2] = rgb & 255;
        data[i + 3] = 255;
      }
    }
  };
  drawFigure(put, stance, { look, stage, frame, face, glance, blink });
  for (let i = 0; i < Math.round(dirt * SPLASHES.length); i++) {
    const [u, v] = SPLASHES[i]!;
    put(stance.headX + u, stance.headY + v, MUD);
  }
}
