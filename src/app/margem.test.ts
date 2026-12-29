import { describe, expect, it } from 'vitest';
import { Transform, type World } from '@engine';
import { Creature, Egg, spawnCreature } from '@creatures';
import { TerrainResource, isWaterAt } from '@world';
import { cage, endBeginning, isCaptive, placeEgg, recentEntries } from '@simulation';
import { FIXED_DT, createGarden } from './garden';

/**
 * A MARGEM DO LAGO.
 *
 * Um casal namora na beira, o ovo fica no meio dos dois, e às vezes o meio é água. A
 * filhote nascia ali, não saía, era dada por presa "entre as suas pedras" e morria de
 * fome — num jardim em que ninguém tinha posto pedra nenhuma.
 */

const wet = (world: World, x: number, y: number): boolean =>
  isWaterAt(world.getResource(TerrainResource), x, y);

/** O ponto de água com mais água em volta. */
function middleOfLake(world: World): { x: number; y: number } {
  const { width, height } = world.config;
  let best = { x: 0, y: 0 };
  let most = -1;
  for (let y = 60; y < height - 60; y += 20) {
    for (let x = 60; x < width - 60; x += 20) {
      if (!wet(world, x, y)) continue;
      let around = 0;
      for (let i = 0; i < 24; i++) {
        const turn = (i / 24) * Math.PI * 2;
        for (const r of [20, 40, 60])
          if (wet(world, x + Math.cos(turn) * r, y + Math.sin(turn) * r)) around++;
      }
      if (around > most) {
        most = around;
        best = { x, y };
      }
    }
  }
  return best;
}

function garden(seed = 1337) {
  const { world, scheduler } = createGarden(seed);
  endBeginning(world);
  const live = (seconds: number): void => {
    for (let i = 0; i < seconds * 20; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick++;
    }
  };
  return { world, live };
}

describe('a margem do lago', () => {
  it('quem está no meio do lago nada até a margem, e não é dada por presa', () => {
    const { world, live } = garden();
    const lake = middleOfLake(world);
    const id = spawnCreature(world, lake.x, lake.y, { ageFraction: 0.3, sex: 'none' });
    expect(wet(world, lake.x, lake.y)).toBe(true);
    let caught = false;
    for (let s = 0; s < 20; s++) {
      live(1);
      caught ||= isCaptive(world, id);
    }
    const at = world.store(Transform).get(id)!;
    expect(wet(world, at.x, at.y)).toBe(false);
    expect(caught).toBe(false);
    expect(recentEntries(world, 60).some((page) => /entre as pedras/.test(page.text))).toBe(false);
  });

  it('um ovo posto na água fica no seco', () => {
    const { world } = garden();
    const lake = middleOfLake(world);
    const before = new Set<number>();
    world.store(Egg).forEach((_egg, id) => before.add(id));
    expect(placeEgg(world, lake.x, lake.y)).toBe('placed');
    let seen = 0;
    world.store(Egg).forEach((_egg, id) => {
      if (before.has(id)) return;
      seen++;
      const at = world.store(Transform).get(id)!;
      expect(wet(world, at.x, at.y)).toBe(false);
    });
    expect(seen).toBe(1);
  });

  it('e uma roda de pedras de verdade continua prendendo', () => {
    const { world, live } = garden();
    let egg = { x: 0, y: 0 };
    world.store(Egg).forEach((_egg, id) => (egg = { ...world.store(Transform).get(id)! }));
    const id = spawnCreature(world, egg.x, egg.y, { ageFraction: 0.3, sex: 'none' });
    live(1);
    expect(world.store(Creature).has(id)).toBe(true);
    expect(cage(world, id)).toBeGreaterThan(3);
    live(6);
    expect(isCaptive(world, id)).toBe(true);
  });
});
