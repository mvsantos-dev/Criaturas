import { Transform, type World } from '@engine';
import { Egg } from '@creatures';
import { TerrainResource, isWaterAt } from '@world';
import { misty } from './regions';
import { solids } from './solids';

/**
 * Onde um ovo pode ficar: ali mesmo, ou no chão mais perto, se ali for água ou pedra.
 *
 * Eles namoram na beira do lago, e o ponto entre os dois às vezes é o lago.
 */
export function footing(world: World, x: number, y: number): { x: number; y: number } {
  const { width, height } = world.config;
  const px = Math.max(4, Math.min(width - 4, x));
  const py = Math.max(4, Math.min(height - 4, y));
  solids.rebuild(world);
  const terrain = world.getResource(TerrainResource);
  return solids.nearestFree(terrain, px, py, 200, width, height) ?? { x: px, y: py };
}

/**
 * O chão seco, sem névoa e sem ovo em cima, mais perto dali. `null`: não há.
 *
 * Quem chega ao jardim pela interface — um ovo do laboratório, uma visita — não escolheu
 * o lugar com a mão, e a câmera pode estar no meio do lago.
 */
export function dryNear(world: World, x: number, y: number): { x: number; y: number } | null {
  const terrain = world.getResource(TerrainResource);
  const { width, height } = world.config;
  const free = (px: number, py: number): boolean => {
    if (px < 20 || py < 20 || px > width - 20 || py > height - 20) return false;
    if (isWaterAt(terrain, px, py) || misty(world, px, py)) return false;
    let clear = true;
    world.store(Egg).forEach((_egg, id) => {
      const at = world.store(Transform).get(id);
      if (at && Math.hypot(at.x - px, at.y - py) < 16) clear = false;
    });
    return clear;
  };
  for (let ring = 0; ring < 60; ring++) {
    const turns = ring === 0 ? 1 : 6 + ring;
    for (let i = 0; i < turns; i++) {
      const turn = (i / turns) * Math.PI * 2;
      const px = x + Math.cos(turn) * ring * 14;
      const py = y + Math.sin(turn) * ring * 14;
      if (free(px, py)) return { x: px, y: py };
    }
  }
  return null;
}
