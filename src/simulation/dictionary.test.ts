import { describe, it, expect } from 'vitest';
import { MEANING, createRng } from '@core';
import { World } from '@engine';
import {
  CRACK,
  DictionaryResource,
  createDictionary,
  formsFor,
  guessWord,
  hearWord,
  meaningOf,
} from './dictionary';

const caderno = (): World => {
  const world = new World({ width: 100, height: 100 }, createRng(1));
  world.setResource(DictionaryResource, createDictionary());
  return world;
};

describe('o seu caderno', () => {
  it('uma palavra se entrega depois de ouvida o bastante na mesma cena', () => {
    const world = caderno();
    expect(hearWord(world, 'vava', MEANING.water, 'Dengo')).toBe('new');
    for (let i = 2; i < CRACK; i++) {
      expect(hearWord(world, 'vava', MEANING.water, 'Dengo')).toBe('heard');
      expect(meaningOf(world, 'vava')).toBe(-1);
    }
    expect(hearWord(world, 'vava', MEANING.water, 'Dengo')).toBe('cracked');
    expect(meaningOf(world, 'vava')).toBe(MEANING.water);
    expect(formsFor(world, MEANING.water)).toEqual(['vava']);
  });

  it('o sotaque de uma palavra que você já conhece se pega mais depressa', () => {
    const world = caderno();
    for (let i = 0; i < CRACK; i++) hearWord(world, 'vava', MEANING.water, 'Dengo');
    hearWord(world, 'vavi', MEANING.water, 'Lila');
    expect(hearWord(world, 'vavi', MEANING.water, 'Lila')).toBe('cracked');
  });

  it('adivinhar certo vale na hora; errar custa o que você tinha ouvido', () => {
    const world = caderno();
    hearWord(world, 'lidi', MEANING.want, 'Dengo');
    hearWord(world, 'lidi', MEANING.want, 'Dengo');
    expect(guessWord(world, 'lidi', MEANING.food)).toBe(false);
    expect(world.getResource(DictionaryResource).words[0]!.evidence[MEANING.want]).toBe(1);
    expect(guessWord(world, 'lidi', MEANING.want)).toBe(true);
    expect(meaningOf(world, 'lidi')).toBe(MEANING.want);
  });
});
