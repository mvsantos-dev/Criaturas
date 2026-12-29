import { BIOME, clamp, clamp01, makeNoise } from '@core';
import { defineResource, type World } from '@engine';

/**
 * OS LUGARES.
 *
 * O jardim era um gramado só, igual de ponta a ponta — e num lugar igual não
 * há motivo para ninguém ser diferente. Aqui ele ganha quatro cantos e um meio:
 * frio em cima, calor à direita, mata à esquerda, água embaixo e o campo no
 * centro, onde a primeira nasce.
 *
 * O bioma não proíbe nada. Qualquer criatura anda por qualquer lugar. O que ele
 * tem é TEMPERATURA, e é ela que pesa: quem tem lã sofre no deserto, quem tem
 * pele nua sofre na neve, e quem sofre brota menos. Ninguém é escolhido; só vai
 * sobrando mais de quem combina com o lugar.
 */
export interface BiomeMap {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  /** `BIOME` de cada célula. */
  readonly kind: Uint8Array;
  /** 0 na fronteira, 1 no coração do lugar. No campo é sempre 0. */
  readonly depth: Float32Array;
  /** −1 gelado … +1 escaldante. */
  readonly warmth: Float32Array;
}

export const BiomeResource = defineResource<BiomeMap>('Biomes');

/** Grade fina o bastante para a fronteira ser curva, grossa o bastante para ser barata. */
const CELL = 20;
/** Alcance de cada canto, em fração do lado do mundo. O resto é campo. */
const REACH = 0.47;

/** Os cantos, em fração do mundo. Na vista isométrica (0,0) é o alto da tela. */
const CORNERS = [
  { kind: BIOME.snow, x: 0, y: 0, edge: -0.3, heart: -1 },
  { kind: BIOME.desert, x: 1, y: 0, edge: 0.3, heart: 1 },
  { kind: BIOME.forest, x: 0, y: 1, edge: -0.05, heart: -0.25 },
  { kind: BIOME.wetland, x: 1, y: 1, edge: 0.05, heart: 0.3 },
] as const;

export function generateBiomes(width: number, height: number, seed: number): BiomeMap {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const kind = new Uint8Array(cols * rows);
  const depth = new Float32Array(cols * rows);
  const warmth = new Float32Array(cols * rows);
  const noise = makeNoise(seed ^ 0xb10e5);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u = (col + 0.5) / cols;
      const v = (row + 0.5) / rows;
      // A fronteira ondula: o ruído empurra o ponto antes de medir a distância,
      // e por isso um bioma avança em língua sobre o outro em vez de terminar
      // num quarto de círculo.
      const du = u + noise(u * 7, v * 7) * 0.055;
      const dv = v + noise(u * 7 + 31, v * 7 + 11) * 0.055;
      let best = 0;
      let corner: (typeof CORNERS)[number] | null = null;
      for (const c of CORNERS) {
        const inside = 1 - Math.hypot(du - c.x, dv - c.y) / REACH;
        if (inside > best) {
          best = inside;
          corner = c;
        }
      }
      const i = row * cols + col;
      if (!corner) continue;
      kind[i] = corner.kind;
      depth[i] = clamp01(best * 1.5);
      warmth[i] = corner.edge + (corner.heart - corner.edge) * clamp01(best * 1.5);
    }
  }
  return { cols, rows, cellSize: CELL, kind, depth, warmth };
}

const cellAt = (map: BiomeMap, x: number, y: number): number => {
  const col = clamp(Math.floor(x / map.cellSize), 0, map.cols - 1);
  const row = clamp(Math.floor(y / map.cellSize), 0, map.rows - 1);
  return row * map.cols + col;
};

/** Em que lugar fica este ponto. */
export const biomeAt = (map: BiomeMap, x: number, y: number): number =>
  map.kind[cellAt(map, x, y)]!;

/** Quão quente é este ponto, −1..1. */
export const warmthAt = (map: BiomeMap, x: number, y: number): number =>
  map.warmth[cellAt(map, x, y)]!;

/** O mesmo, para quem só tem o mundo — e um jardim sem biomas é campo inteiro. */
export const biomeIn = (world: World, x: number, y: number): number =>
  world.hasResource(BiomeResource) ? biomeAt(world.getResource(BiomeResource), x, y) : BIOME.meadow;
export const warmthIn = (world: World, x: number, y: number): number =>
  world.hasResource(BiomeResource) ? warmthAt(world.getResource(BiomeResource), x, y) : 0;
