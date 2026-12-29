import { describe, it, expect } from 'vitest';
import { ANCESTRAL_LOOK, createRng, lookKey, silhouetteKey, toOklch } from '@core';
import { ancestralGenome, breed, express, expressLook, mutate, randomGenome } from './index';
import { CORE_GENES, GENE, bodyRng } from './genome';

/**
 * A EVOLUÇÃO TEM DE SER VISTA.
 *
 * Os genes de cor sempre foram herdados e mutados — e ninguém nunca viu, porque
 * o corpo era pintado com cores fixas. Estes testes cobram as duas pontas: o
 * começo é sempre o mesmo, e o fim nunca é.
 */
describe('todo jardim começa no mesmo corpo', () => {
  it('o genoma ancestral se expressa EXATAMENTE como o Tintim', () => {
    for (let seed = 1; seed <= 20; seed++) {
      expect(lookKey(expressLook(ancestralGenome(createRng(seed))))).toBe(lookKey(ANCESTRAL_LOOK));
    }
  });

  it('mas não com o mesmo temperamento: o primeiro de cada jardim é alguém', () => {
    const speeds = new Set<number>();
    for (let seed = 1; seed <= 10; seed++) speeds.add(express(ancestralGenome(createRng(seed))).speed);
    expect(speeds.size).toBeGreaterThan(8);
  });

  it('o ancestral não é feito para lugar nenhum: isolamento zero', () => {
    expect(express(ancestralGenome(createRng(3))).insulation).toBe(0);
  });
});

describe('a descendência se afasta dele', () => {
  /** Uma linhagem de brotos, um de cada vez. */
  const lineage = (seed: number, generations: number): string[] => {
    const rng = createRng(seed);
    let genome = ancestralGenome(rng);
    const shapes = [silhouetteKey(expressLook(genome))];
    for (let g = 0; g < generations; g++) {
      genome = mutate(genome, rng);
      shapes.push(silhouetteKey(expressLook(genome)));
    }
    return shapes;
  };

  it('em oito gerações, quase toda linhagem já tem outra silhueta', () => {
    let changed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const shapes = lineage(seed, 8);
      if (shapes[8] !== shapes[0]) changed += 1;
    }
    expect(changed, 'linhagens que mudaram de forma').toBeGreaterThan(30);
  });

  it('e o primeiro filho costuma ser DIFERENTE do pai à vista, nem que seja na cor', () => {
    let visible = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed);
      const child = expressLook(mutate(ancestralGenome(rng), rng));
      if (lookKey(child) !== lookKey(ANCESTRAL_LOOK)) visible += 1;
    }
    // Nem sempre: uma mutação que acontece toda vez deixa de ser notícia.
    expect(visible).toBeGreaterThan(20);
    expect(visible).toBeLessThan(58);
  });

  it('o filhote tem a orelha da mãe ou a do pai, nunca a média das duas', () => {
    const rng = createRng(9);
    const a = randomGenome(rng);
    const b = randomGenome(rng);
    a[GENE.ears] = 0.02;
    b[GENE.ears] = 0.98;
    let middle = 0;
    for (let i = 0; i < 200; i++) {
      const ear = breed(a, b, rng)[GENE.ears]!;
      if (ear > 0.3 && ear < 0.7) middle += 1;
    }
    expect(middle, 'orelhas no meio do caminho').toBe(0);
  });

  it('nenhuma cor de corpo é escura demais para se ler o rosto, nem lavada demais', () => {
    const rng = createRng(77);
    for (let i = 0; i < 400; i++) {
      const [l] = toOklch(expressLook(randomGenome(rng)).body);
      expect(l).toBeGreaterThan(0.36);
      expect(l).toBeLessThan(0.99);
    }
  });
});

describe('o corpo não rouba sorte de ninguém', () => {
  it('sortear os genes do corpo não avança o gerador do mundo', () => {
    const rng = createRng(5);
    const before = rng.getState();
    bodyRng(rng, new Float32Array(CORE_GENES)).next();
    expect(rng.getState()).toBe(before);
  });
});
