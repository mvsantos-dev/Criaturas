import { DEED, MACHINES, TOOL, machineInfo } from '@core';
import type { World } from '@engine';
import { Egg } from '@creatures';
import { Item } from '@world';
import { beastOf } from './beast';
import { countMachines } from './machines';
import { MAX_STONES } from './stones';
import { MAX_BALLS, MAX_EGGS, MAX_GIFTS } from './toolActions';

/**
 * O QUE JÁ ESTÁ LÁ FORA, para o cinto contar: quantas de cada, e quantas cabem.
 *
 * Largar a quarta bola não fazia nada, e nada dizia por quê.
 */
export function stockOf(world: World): Record<number, { have: number; most: number }> {
  let balls = 0;
  let gifts = 0;
  let stones = 0;
  world.store(Item).forEach((item) => {
    if (item.kind === 'ball') balls += 1;
    else if (item.kind === 'gift') gifts += 1;
    else if (item.kind === 'boulder') stones += 1;
  });
  return {
    [TOOL.ball]: { have: balls, most: MAX_BALLS },
    [TOOL.gift]: { have: gifts, most: MAX_GIFTS },
    [TOOL.egg]: {
      have: world.hasComponent(Egg) ? world.store(Egg).size : 0,
      most: MAX_EGGS,
    },
    [DEED.stone]: { have: stones, most: MAX_STONES },
    [DEED.beast]: { have: beastOf(world) ? 1 : 0, most: 1 },
    ...Object.fromEntries(
      MACHINES.map((one) => [
        one,
        { have: countMachines(world, one), most: machineInfo(one).most },
      ]),
    ),
  };
}
