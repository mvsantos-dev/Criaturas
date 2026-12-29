import { describe, it, expect } from 'vitest';
import { WORD, type WordId } from '@core';
import type { World } from '@engine';
import { createWorld } from '@world';
import { Creature, Emotions, Needs, Words } from '@creatures';
import { innerVoice } from './innerVoice';
import { spawnCreatures } from './spawnCreatures';

/** A fala dela é a recompensa de ensinar: sem palavra, gesto; com palavra, voz. */
const garden = (): { world: World; id: number } => {
  const world = createWorld({ width: 900, height: 900 }, 3);
  spawnCreatures(world, 1);
  let id = -1;
  world.store(Creature).forEach((_tag, entity) => {
    id = entity;
  });
  return { world, id };
};
const teach = (world: World, id: number, ...words: WordId[]): void => {
  const lexicon = world.store(Words).get(id)!;
  for (const word of words) for (let i = 0; i < 40; i++) lexicon.hear(word, 1);
};

describe('a voz de dentro', () => {
  it('quem não sabe palavra nenhuma se explica com o corpo', () => {
    const { world, id } = garden();
    world.store(Needs).get(id)!.hunger = 0.9;
    expect(innerVoice(world, id).how).toBe('body');
  });

  it('com sede e sabendo "água", ela pede água', () => {
    const { world, id } = garden();
    world.store(Needs).get(id)!.thirst = 0.95;
    teach(world, id, WORD.water);
    const voice = innerVoice(world, id);
    expect(voice.how).toBe('words');
    expect(voice.text.toLowerCase()).toContain('água');
  });

  it('com oito palavras na cabeça, já são frases', () => {
    const { world, id } = garden();
    teach(world, id, WORD.water, WORD.food, WORD.tree, WORD.friend);
    teach(world, id, WORD.come, WORD.eat, WORD.push, WORD.yes);
    world.store(Emotions).get(id)!.happiness = 0.9;
    expect(innerVoice(world, id).how).toBe('speech');
  });

  it('a frase não muda a cada quadro: ela tem tempo de ser lida', () => {
    const { world, id } = garden();
    const said = new Set<string>();
    for (let i = 0; i < 40; i++) {
      said.add(innerVoice(world, id).text);
      world.tick += 1;
    }
    expect(said.size).toBeLessThanOrEqual(2);
  });
});
