import { createRng } from './rng';

/**
 * Ruído suave em duas oitavas, −1..1, sem depender de biblioteca nenhuma.
 *
 * Mora no kernel porque duas camadas que não se conhecem desenham com ele: o
 * mundo, a fronteira dos biomas; o renderer, a textura do chão.
 */
export function makeNoise(seed: number): (x: number, y: number) => number {
  const rng = createRng(seed);
  const SIZE = 64;
  const grid = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < grid.length; i++) grid[i] = rng.range(-1, 1);
  const at = (x: number, y: number): number =>
    grid[(((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE)]!;
  const layer = (x: number, y: number): number => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  return (x, y) => layer(x, y) * 0.68 + layer(x * 2.13 + 17.3, y * 2.13 + 5.1) * 0.32;
}
