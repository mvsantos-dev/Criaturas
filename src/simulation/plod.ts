import { clamp } from '@core';
import type { World } from '@engine';
import { TerrainResource, isWaterAt } from '@world';
import { solids } from './solids';

/** De quem anda sem cabeça para calcular rota: há quanto está barrado, e por que lado insiste. */
export interface Gait {
  stuck: number;
  side: number;
}

/**
 * UM PASSO de quem não é criatura: a fera e os trasgos.
 *
 * Pedra para os dois — é o que faz uma roda de pedras servir de casa. Água para a fera;
 * o trasgo nasceu no brejo, e atravessa (`wades`), só que devagar.
 */
export function plod(
  world: World,
  spot: { x: number; y: number },
  gait: Gait,
  x: number,
  y: number,
  speed: number,
  dt: number,
  wades = false,
): void {
  const terrain = world.getResource(TerrainResource);
  let angle = Math.atan2(y - spot.y, x - spot.x);
  // Barrado, contorna: a mesma teimosia de lado que as criaturas têm.
  if (gait.stuck > 0.2) angle += gait.side * Math.min(1.9, 0.9 + gait.stuck * 0.5);
  const wet = wades && isWaterAt(terrain, spot.x, spot.y);
  const step = speed * dt * (wet ? 0.55 : 1);
  const nx = clamp(spot.x + Math.cos(angle) * step, 4, world.config.width - 4);
  const ny = clamp(spot.y + Math.sin(angle) * step, 4, world.config.height - 4);
  const free = (px: number, py: number): boolean =>
    wades ? !solids.stony(px, py) : !solids.blocked(terrain, px, py);
  if (free(nx, ny) || !free(spot.x, spot.y)) {
    spot.x = nx;
    spot.y = ny;
    gait.stuck = Math.max(0, gait.stuck - dt * 0.7);
    return;
  }
  if (free(nx, spot.y)) spot.x = nx;
  else if (free(spot.x, ny)) spot.y = ny;
  gait.stuck += dt;
  if (gait.stuck > 3.5) {
    gait.side = -gait.side;
    gait.stuck = 0.3;
  }
}
