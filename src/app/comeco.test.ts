import { describe, expect, it } from 'vitest';
import { WORD } from '@core';
import { Creature, Egg, Identity, Words } from '@creatures';
import {
  BeginningResource,
  MomentsResource,
  SpeechResource,
  STEPS,
  beginningOf,
  did,
  endBeginning,
  hatchNow,
  pressKey,
  renameCreature,
  spawnCreatures,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/**
 * OS PRIMEIROS CINCO MINUTOS.
 *
 * A promessa é ver alguém aprender antes de cinco minutos. O teste joga como joga quem
 * chega: dá um nome, espera nascer, vai à máquina e aperta o botão.
 */
function fresh(seed: number) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  let egg = -1;
  world.store(Egg).forEach((_egg, id) => (egg = id));
  const live = (seconds: number, until?: () => boolean): number => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      world.getResource(SpeechResource).length = 0;
      if (until?.()) return i * FIXED_DT;
    }
    return Infinity;
  };
  return { garden, world, egg, live };
}

describe('o começo', () => {
  it('a primeira coisa é o nome, com ela ainda no ovo', () => {
    const { world, egg } = fresh(3);
    expect(beginningOf(world)).toMatchObject({ step: 'name', at: 0, who: egg, egg: true });
    expect(renameCreature(world, egg, 'Pipoca')).toBe(true);
    did(world, 'name');
    expect(beginningOf(world)).toMatchObject({ step: 'feed', name: 'Pipoca' });
  });

  it('com você apertando, a primeira palavra sai bem antes de cinco minutos', () => {
    for (const seed of [1, 2, 3, 1337]) {
      const { world, egg, live } = fresh(seed);
      hatchNow(world, egg);
      const born = live(10, () => world.store(Creature).has(egg));
      let since = 0;
      const learned = live(240, () => {
        since += FIXED_DT;
        if (since > 1.5) {
          since = 0;
          pressKey(world, 'repeat');
        }
        return world.store(Words).get(egg)!.size > 0;
      });
      expect(born + learned, `semente ${seed}`).toBeLessThan(150);
      expect(world.store(Words).get(egg)!.knows(WORD.push)).toBe(true);
      // E você fica sabendo: há um cartaz com o nome dela.
      const [poster] = world.getResource(MomentsResource);
      expect(poster).toMatchObject({ kind: 'word', who: egg });
      expect(poster!.text).toContain(world.store(Identity).get(egg)!.name);
      expect(world.getResource(BeginningResource).did).not.toContain('teach');
      did(world, 'name');
      did(world, 'feed');
      expect(beginningOf(world)!.step).toBe('talk');
    }
  });

  it('feito fora de ordem não se refaz, e no fim o cartão some', () => {
    const { world } = fresh(3);
    did(world, 'praise');
    did(world, 'feed');
    did(world, 'name');
    expect(beginningOf(world)!.step).toBe('teach');
    for (const step of STEPS) did(world, step);
    expect(beginningOf(world)).toBeNull();
  });

  it('dispensado, não volta — nem depois de guardar', () => {
    const { world } = fresh(3);
    did(world, 'name');
    const halfway = reopenGarden(structuredClone(packGarden(world)));
    expect(beginningOf(halfway.world)!.step).toBe('feed');
    endBeginning(world);
    const reopened = reopenGarden(structuredClone(packGarden(world)));
    expect(beginningOf(reopened.world)).toBeNull();
  });

  it('um jardim de antes disto, já com família, não ganha apresentação', () => {
    const { world, live } = fresh(3);
    spawnCreatures(world, 5, { ageFraction: 0.4 });
    live(1);
    expect(beginningOf(world)).toBeNull();
  });
});
