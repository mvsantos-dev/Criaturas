import {
  DEEDS,
  DEED_PALETTE,
  ICON_COUNT,
  POWERS,
  POWER_ART,
  POWER_PALETTE,
  deedArt,
  powerArt,
} from '@core';
import { Rectangle, Texture } from 'pixi.js';
import iconsUrl from '../../assets/ui/icons.png';
import ballUrl from '../../assets/anim/ball.png';

/**
 * OS QUINZE ÍCONES DESENHADOS À MÃO.
 *
 * O mesmo atlas serve a três lugares: o cinto (na interface), o cursor (no
 * navegador) e o MUNDO — a bola e os presentes que o jogador larga no chão são
 * estes desenhos, não sprites procedurais. É o que faz um ursinho largado na
 * grama ter a mesma mão que desenhou a criatura.
 *
 * O recorte é o mesmo da folha do Tintim: a arte vem em 4×, é reduzida ao
 * original de 16×16 numa tira única e cada ícone vira um pedaço dessa tira —
 * uma textura só, quinze recortes, um lote de GPU.
 */

const CELL = 64;
const ART = 16;
const COLS = 8;

/**
 * Os seis quadros da bola: no ar, caindo, impacto, subindo, rola 1, rola 2.
 *
 * Mesma folha, mesmo corte, mesma regra do resto: a arte vem em 4×, volta ao
 * original de 16×16 e vira uma tira só.
 */
export async function loadBallTextures(): Promise<Texture[]> {
  return sliceStrip(ballUrl, 6);
}

/** Recorta uma tira de `count` quadros de 64×64 em texturas de 16×16. */
async function sliceStrip(url: string, count: number): Promise<Texture[]> {
  const image = new Image();
  image.src = url;
  await image.decode();

  const strip = document.createElement('canvas');
  strip.width = ART * count;
  strip.height = ART;
  const ctx = strip.getContext('2d');
  if (!ctx) throw new Error('Animação: contexto 2D indisponível.');
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < count; i++) {
    ctx.drawImage(image, i * CELL, 0, CELL, CELL, i * ART, 0, ART, ART);
  }
  const source = Texture.from(strip).source;
  source.scaleMode = 'nearest';
  return Array.from(
    { length: count },
    (_unused, i) => new Texture({ source, frame: new Rectangle(i * ART, 0, ART, ART) }),
  );
}

export async function loadIconTextures(): Promise<Texture[]> {
  const image = new Image();
  image.src = iconsUrl;
  await image.decode();

  const strip = document.createElement('canvas');
  strip.width = ART * ICON_COUNT;
  strip.height = ART;
  const ctx = strip.getContext('2d');
  if (!ctx) throw new Error('Ícones: contexto 2D indisponível.');
  ctx.imageSmoothingEnabled = false;

  for (let i = 0; i < ICON_COUNT; i++) {
    ctx.drawImage(
      image,
      (i % COLS) * CELL,
      Math.floor(i / COLS) * CELL,
      CELL,
      CELL,
      i * ART,
      0,
      ART,
      ART,
    );
  }

  const source = Texture.from(strip).source;
  source.scaleMode = 'nearest';
  return Array.from(
    { length: ICON_COUNT },
    (_unused, i) => new Texture({ source, frame: new Rectangle(i * ART, 0, ART, ART) }),
  );
}

/**
 * Os PODERES são desenhados em letras, no núcleo — o mesmo desenho que a interface
 * pinta no botão. Entram no fim da mesma fila, do ícone quinze em diante; e os gestos de
 * medo, desenhados do mesmo jeito, vêm logo atrás deles.
 */
export function makePowerTextures(): Texture[] {
  const drawings = [
    ...POWERS.map((power) => ({ rows: powerArt(power), palette: POWER_PALETTE })),
    ...DEEDS.map((deed) => ({ rows: deedArt(deed), palette: DEED_PALETTE })),
  ];
  return drawings.map(({ rows, palette }) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = POWER_ART;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Poderes: contexto 2D indisponível.');
    rows.forEach((row, y) => {
      [...row].forEach((dot, x) => {
        const color = palette[dot];
        if (color === undefined) return;
        ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        ctx.fillRect(x, y, 1, 1);
      });
    });
    const texture = Texture.from(canvas);
    texture.source.scaleMode = 'nearest';
    return texture;
  });
}
