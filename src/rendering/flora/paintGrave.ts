import { blend } from '@core';
import type { Raster } from '../creature/pose';
import { Canvas } from './paintFlora';

/**
 * A PEDRA DE QUEM JÁ SE FOI.
 *
 * Pequena, no lugar onde a criatura ficou, com flores da cor dela em volta. Não
 * é uma lápide de filme: é o tipo de coisa que se põe no jardim da avó. Quem
 * passa reconhece a cor antes de ler o nome.
 */
const STONE = 0xb9b4a8;
const LIGHT = 0xd8d3c6;
const DARK = 0x8d887e;
const MOSS = 0x6f9a4a;

/** Largura de cada linha da pedra, de cima para baixo. */
const ROWS = [6, 8, 10, 10, 10, 10, 10, 10, 10];

export function paintGrave(color: number, flowers: number): Raster {
  const c = new Canvas(22, 17);
  const top = 5;
  ROWS.forEach((width, row) => {
    const x0 = 11 - width / 2;
    for (let i = 0; i < width; i++) {
      const x = x0 + i;
      const rgb = i === 0 || row === 0 ? LIGHT : i >= width - 2 ? DARK : STONE;
      c.set(x, top + row, rgb);
    }
  });
  // Um coração no lugar do nome: daqui de cima ninguém leria as letras.
  for (const [x, y] of [
    [9, 8],
    [11, 8],
    [9, 9],
    [10, 9],
    [11, 9],
    [10, 10],
  ] as const) {
    c.set(x, y, DARK);
  }
  for (const [x, y] of [
    [6, 12],
    [7, 13],
    [6, 13],
    [14, 13],
  ] as const) {
    c.set(x, y, MOSS);
  }
  const petal = blend(color, 0xffffff, 0.2);
  const spots = [
    [4, 13],
    [17, 14],
    [2, 15],
    [19, 12],
    [14, 15],
  ] as const;
  for (const [x, y] of spots.slice(0, 1 + flowers * 2)) {
    c.set(x, y + 1, 0x4b8a3a);
    c.set(x - 1, y, petal);
    c.set(x + 1, y, petal);
    c.set(x, y - 1, petal);
    c.set(x, y, 0xffe27a);
  }
  return c;
}
