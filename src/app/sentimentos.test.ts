import { describe, expect, it } from 'vitest';
import { FEEL_ART, FEEL_INK, FEEL_NAMES, type Feel } from '@core';
import { Creature, Emotions, Mind, Needs } from '@creatures';
import { feltBy, readCreatureSnapshot, spawnCreatures } from '@simulation';
import { createGarden, FIXED_DT } from './garden';
import { feelingOf } from './voices';

/** Uma criatura em paz: nada incomoda, nada alegra demais. */
function calm(seed = 5) {
  const { world, scheduler } = createGarden(seed);
  spawnCreatures(world, 1, { ageFraction: 0.4, sex: 'none' });
  let id = -1;
  world.store(Creature).forEach((_tag, one) => (id = one));
  const needs = world.store(Needs).get(id)!;
  const emotions = world.store(Emotions).get(id)!;
  const mind = world.store(Mind).get(id)!;
  const rest = (): void => {
    Object.assign(needs, { hunger: 0.1, thirst: 0.1, energy: 1, health: 1, play: 0.1, dirt: 0 });
    Object.assign(emotions, {
      ...{ fear: 0, pain: 0, anger: 0, stress: 0, loneliness: 0.1, sleepiness: 0.1 },
      ...{ happiness: 0.6, trauma: 0, scar: 0 },
    });
    Object.assign(mind, { intent: 'wander', affection: 0, attention: 0, surprise: 0 });
  };
  rest();
  return { world, scheduler, id, needs, emotions, mind, rest };
}

describe('o que ela sente', () => {
  it('cada sentimento tem um desenho inteiro, e nenhum é igual a outro', () => {
    const seen = new Set<string>();
    for (const feel of FEEL_NAMES) {
      const art = FEEL_ART[feel];
      expect(art, feel).toHaveLength(9);
      for (const row of art) {
        expect(row, feel).toHaveLength(9);
        for (const letter of row) {
          if (letter !== '.') expect(FEEL_INK[letter], `${feel}: ${letter}`).toBeDefined();
        }
      }
      seen.add(art.join('/'));
    }
    expect(seen.size).toBe(FEEL_NAMES.length);
  });

  it('as seis necessidades aparecem, cada uma com o nome e o som dela', () => {
    const { world, id, needs, emotions, rest } = calm();
    const cases: Array<[Feel, () => void]> = [
      ['hungry', () => (needs.hunger = 0.9)],
      ['thirsty', () => (needs.thirst = 0.9)],
      ['sleepy', () => (emotions.sleepiness = 0.95)],
      ['afraid', () => (emotions.fear = 0.9)],
      ['bored', () => (needs.play = 0.95)],
      ['lonely', () => (emotions.loneliness = 0.95)],
      ['hurt', () => (emotions.pain = 0.8)],
    ];
    const sounds = new Set<string>();
    for (const [feel, cause] of cases) {
      rest();
      cause();
      const felt = feltBy(world, id);
      expect(felt.feel).toBe(feel);
      expect(felt.strength, feel).toBeGreaterThan(0.5);
      expect(readCreatureSnapshot(world, id)!.felt.text).toBe(felt.text);
      sounds.add(feelingOf(world, id));
    }
    expect(sounds.size, 'dois incômodos com o mesmo som').toBe(cases.length);
  });

  it('o corpo fala antes do humor, e a dor antes de tudo', () => {
    const { world, id, needs, emotions, mind } = calm();
    mind.affection = 1;
    expect(feltBy(world, id).feel).toBe('loved');
    needs.thirst = 0.95;
    expect(feltBy(world, id).feel).toBe('thirsty');
    emotions.pain = 0.9;
    expect(feltBy(world, id).feel).toBe('hurt');
    mind.intent = 'sleep';
    emotions.pain = 0;
    expect(feltBy(world, id)).toMatchObject({ feel: 'sleepy', text: 'dormindo' });
  });

  it('entediada e com dor chegam ao rosto', () => {
    const { world, scheduler, id, needs, emotions, mind, rest } = calm();
    const live = (): void => {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
    };
    rest();
    emotions.pain = 0.9;
    live();
    expect(['hurt', 'afraid', 'sleepy']).toContain(mind.mood);
    rest();
    needs.play = 1;
    live();
    expect(feltBy(world, id).feel).not.toBe('hurt');
  });
});
