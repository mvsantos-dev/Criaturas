import { BIOME, RARE_NAME } from '@core';
import type { PassportView } from '@simulation';
import { paintBackdrop } from './backdrop';
import { CALM, PORTRAIT_H, PORTRAIT_W, paintPortrait } from './paintPortrait';

/**
 * O CARTÃO: a figura que se manda para alguém, com ela dentro.
 *
 * É desenhado aqui e não na página porque precisa virar um arquivo — a mesma imagem que
 * se vê é a que se baixa. Tudo que é pixel vai na grade do jardim, quatro por quatro; só
 * a letra é letra.
 */
export const CARD_W = 760;
export const CARD_H = 428;
const PAPER = '#f6e9cb';
const DEEP = '#ead9b2';
const EDGE = '#4a2f22';
const INK = '#3b2519';
const SOFT = '#755a42';
const ZOOM = 4;
const LEFT = 32;
const PHOTO = PORTRAIT_W * ZOOM;
const TEXT_X = LEFT + PHOTO + 34;

/** O lado de um carimbo. */
const STAMP = 84;
const STAMP_INK = ['#b8483a', '#3a80b8', '#5f7f2e', '#7a4fa0', '#b8742a', '#2e8a80'];
const hash = (text: string): number =>
  [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

export function drawPostcard(canvas: HTMLCanvasElement, card: PassportView): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const family = getComputedStyle(document.body).fontFamily;
  const type = (size: number, weight = 400): void => {
    ctx.font = `${weight} ${size}px ${family}`;
  };
  ctx.imageSmoothingEnabled = false;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = EDGE;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.fillStyle = PAPER;
  ctx.fillRect(6, 6, CARD_W - 12, CARD_H - 12);

  // A fotografia, com a moldura branca que toda fotografia tinha.
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(LEFT - 10, 26, PHOTO + 20, PHOTO + 20);
  ctx.fillRect(LEFT - 10, 26 + PHOTO + 20, PHOTO + 20, 18);
  const photo = document.createElement('canvas');
  photo.width = PORTRAIT_W;
  photo.height = PORTRAIT_H;
  const pen = photo.getContext('2d');
  if (pen) {
    const image = pen.createImageData(PORTRAIT_W, PORTRAIT_H);
    paintBackdrop(image.data, BIOME.meadow, 0, 0, 0);
    paintPortrait(image.data, card.look, card.age < 0.12 ? 0.35 : 1, CALM);
    pen.putImageData(image, 0, 0);
    ctx.drawImage(photo, LEFT, 36, PHOTO, PHOTO);
  }

  const width = CARD_W - TEXT_X - 34;
  /** Até onde a letra pode ir: dali para baixo é dos carimbos. */
  const floor = CARD_H - 30 - STAMP - 14;
  let y = 82;
  const line = (text: string, size: number, color: string, weight = 400): void => {
    type(size, weight);
    ctx.fillStyle = color;
    const rows: string[] = [''];
    for (const word of text.split(' ')) {
      const last = rows.length - 1;
      const next = rows[last] ? `${rows[last]} ${word}` : word;
      if (ctx.measureText(next).width <= width || !rows[last]) rows[last] = next;
      else rows.push(word);
    }
    const step = Math.round(size * 1.34);
    // Uma frase cortada pela metade é pior que uma a menos.
    if (y + (rows.length - 1) * step > floor) return;
    for (const row of rows) {
      ctx.fillText(row, TEXT_X, y);
      y += step;
    }
  };

  line(card.name, 46, INK, 700);
  y -= 24;
  line(`${card.generation}ª geração`, 18, SOFT);
  y += 9;
  if (card.rare > 0) line(`É ${RARE_NAME[card.rare]}.`, 20, '#a63a22', 700);
  if (card.traits.length > 0) line(`${capital(card.traits.join(', '))}.`, 19, INK);
  y += 5;
  const knows = [
    card.words > 0 && many(card.words, 'palavra', 'palavras'),
    card.crafts.length > 0 && many(card.crafts.length, 'ofício', 'ofícios'),
  ].filter(Boolean);
  if (knows.length > 0) line(`Sabe ${knows.join(' e ')}.`, 19, INK);
  y += 5;
  if (card.says.length > 0) {
    line(`Lá de onde vem se diz “${card.says.slice(0, 3).join('”, “')}”.`, 19, INK);
  }

  // Os carimbos, um por jardim, cada um torto do seu jeito.
  const stamps = card.stamps.slice(-4);
  const [w, h] = [STAMP, STAMP];
  stamps.forEach((stamp, i) => {
    const seed = hash(stamp);
    const ink = STAMP_INK[(seed >>> 5) % STAMP_INK.length]!;
    ctx.save();
    ctx.translate(TEXT_X + w / 2 + i * (w + 14), CARD_H - 30 - h / 2);
    ctx.rotate((((seed >>> 9) % 11) - 5) * 0.02);
    ctx.fillStyle = ink;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // O picote.
    ctx.fillStyle = PAPER;
    for (let at = -w / 2; at < w / 2; at += 12) {
      ctx.fillRect(at + 3, -h / 2 - 1, 6, 4);
      ctx.fillRect(at + 3, h / 2 - 3, 6, 4);
      ctx.fillRect(-w / 2 - 1, at + 3, 4, 6);
      ctx.fillRect(w / 2 - 3, at + 3, 4, 6);
    }
    ctx.fillStyle = DEEP;
    ctx.fillRect(-w / 2 + 9, -h / 2 + 9, w - 18, h - 18);
    ctx.fillStyle = ink;
    TREE.forEach((row, ry) =>
      [...row].forEach((cell, rx) => {
        if (cell === '#') ctx.fillRect(-18 + rx * 4, -h / 2 + 13 + ry * 4, 4, 4);
      }),
    );
    ctx.textAlign = 'center';
    fit(ctx, stamp, w - 22, type).forEach((text, row, all) =>
      ctx.fillText(text, 0, h / 2 - 13 - (all.length - 1 - row) * 11),
    );
    ctx.restore();
  });
}

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const TREE = ['..#####..', '.#######.', '#########', '.#######.', '....#....', '....#....'];

/** O nome do jardim em até duas linhas, dentro do carimbo. */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  type: (size: number, weight?: number) => void,
): string[] {
  type(10.5, 700);
  const rows: string[] = [''];
  for (const word of text.split(' ')) {
    const last = rows.length - 1;
    const next = rows[last] ? `${rows[last]} ${word}` : word;
    if (ctx.measureText(next).width <= width || !rows[last]) rows[last] = next;
    else rows.push(word);
  }
  const shown = rows.slice(0, 2);
  return shown.map((row, i) => {
    let cut = row;
    while (cut.length > 1 && ctx.measureText(cut).width > width) cut = cut.slice(0, -1);
    return cut !== row || (i === 1 && rows.length > 2) ? `${cut.slice(0, -1)}…` : cut;
  });
}
