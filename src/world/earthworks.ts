import { clamp } from '@core';
import { Transform, type World } from '@engine';
import { Plant } from './components';
import { Item } from './items';
import { PROP, PropsResource } from './props';
import { SceneryResource } from './scenery';
import { GROUND, WATER } from './terrain';
import { TerrainResource } from './terrainResource';

/**
 * CAVAR E ATERRAR.
 *
 * Mudar onde há água é o poder mais fundo de todos, porque a água é de onde tudo
 * aqui depende: quem bebe onde, quem consegue passar, onde a espécie se instala.
 * Um lago no deserto é um povo a mais.
 *
 * Só há três coisas que a terra não faz por ordem sua: não se abre debaixo de
 * quem está em pé nela, não engole uma árvore, e não deixa o jardim sem água.
 */

/** Água que o jardim nunca perde, em fração das casas. */
const LAST_WATER = 0.03;
/** O mundo tem beirada: um lago nela partiria a costa. */
const SHOREFRONT = 26;

export interface Reshaped {
  /** Quantas células mudaram. */
  changed: number;
  /** Alguma recusou, e por quê. */
  refused: 'nobody' | 'occupied' | 'last-water';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function reshape(
  world: World,
  x: number,
  y: number,
  radius: number,
  into: 'water' | 'land',
  /** Alguém em pé ali? Quem sabe de criaturas é quem chama. */
  occupied: (x: number, y: number) => boolean = () => false,
): Reshaped {
  const terrain = world.getResource(TerrainResource);
  const { cols, rows, cellSize, cells } = terrain;
  const result: Reshaped = {
    changed: 0,
    refused: 'nobody',
    x1: Infinity,
    y1: Infinity,
    x2: -Infinity,
    y2: -Infinity,
  };
  const wanted = into === 'water' ? WATER : GROUND;
  const scenery = world.getResource(SceneryResource);
  let water = 0;
  for (const cell of cells) if (cell === WATER) water += 1;

  const reach = Math.ceil(radius / cellSize);
  const middleC = Math.floor(x / cellSize);
  const middleR = Math.floor(y / cellSize);
  // A primeira mexida guarda como o mundo nasceu: as trilhas são daquele tempo.
  const before = terrain.born ? null : cells.slice();

  for (let r = middleR - reach; r <= middleR + reach; r++) {
    for (let c = middleC - reach; c <= middleC + reach; c++) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
      const wx = (c + 0.5) * cellSize;
      const wy = (r + 0.5) * cellSize;
      if (Math.hypot(wx - x, wy - y) > radius) continue;
      const i = r * cols + c;
      if (cells[i] === wanted) continue;
      if (into === 'water') {
        const edge =
          wx < SHOREFRONT ||
          wy < SHOREFRONT ||
          wx > world.config.width - SHOREFRONT ||
          wy > world.config.height - SHOREFRONT;
        if (edge) continue;
        const rooted = scenery.some((one) => Math.hypot(one.x - wx, one.y - wy) < 22);
        if (rooted || occupied(wx, wy)) {
          result.refused = 'occupied';
          continue;
        }
        water += 1;
      } else {
        if (water <= cells.length * LAST_WATER) {
          result.refused = 'last-water';
          continue;
        }
        water -= 1;
      }
      cells[i] = wanted;
      result.changed += 1;
      result.x1 = Math.min(result.x1, c * cellSize);
      result.y1 = Math.min(result.y1, r * cellSize);
      result.x2 = Math.max(result.x2, (c + 1) * cellSize);
      result.y2 = Math.max(result.y2, (r + 1) * cellSize);
    }
  }
  if (result.changed === 0) return result;
  if (before) terrain.born = before;
  settleIn(world, result, into);
  return result;
}

/** O que estava ali se ajeita: capim não boia, vitória-régia não anda. */
function settleIn(world: World, area: Reshaped, into: 'water' | 'land'): void {
  const terrain = world.getResource(TerrainResource);
  const wet = (x: number, y: number): boolean => {
    const c = Math.floor(x / terrain.cellSize);
    const r = Math.floor(y / terrain.cellSize);
    return terrain.cells[r * terrain.cols + c] === WATER;
  };
  const inside = (x: number, y: number): boolean =>
    x >= area.x1 && x <= area.x2 && y >= area.y1 && y <= area.y2;

  const props = world.getResource(PropsResource);
  for (let i = props.length - 1; i >= 0; i--) {
    const prop = props[i]!;
    if (!inside(prop.x, prop.y)) continue;
    const floats = prop.kind === PROP.lilyPad || prop.kind === PROP.iceFloe;
    if (floats !== wet(prop.x, prop.y)) props.splice(i, 1);
  }
  if (into === 'land') return;

  const transforms = world.store(Transform);
  const drowned: number[] = [];
  world.store(Plant).forEach((_plant, entity) => {
    const spot = transforms.get(entity);
    if (spot && inside(spot.x, spot.y) && wet(spot.x, spot.y)) drowned.push(entity);
  });
  for (const entity of drowned) world.destroyEntity(entity);

  // Os objetos vão parar na margem.
  const middleX = (area.x1 + area.x2) / 2;
  const middleY = (area.y1 + area.y2) / 2;
  world.store(Item).forEach((item, entity) => {
    const spot = transforms.get(entity);
    if (!spot || item.held || item.carriedBy >= 0) return;
    if (!inside(spot.x, spot.y) || !wet(spot.x, spot.y)) return;
    const angle = Math.atan2(spot.y - middleY, spot.x - middleX);
    for (let step = 10; step < 160; step += 10) {
      const x = clamp(spot.x + Math.cos(angle) * step, 8, world.config.width - 8);
      const y = clamp(spot.y + Math.sin(angle) * step, 8, world.config.height - 8);
      if (wet(x, y)) continue;
      spot.x = spot.prevX = x;
      spot.y = spot.prevY = y;
      return;
    }
  });
}
