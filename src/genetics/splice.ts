import type { Rng } from '@core';
import { breed } from './breed';
import { FORM_GENES, GENE, INNER_GENES, type Genome } from './genome';
import { rareAlleles } from './rarity';

/**
 * O CRUZAMENTO À MÃO.
 *
 * É o mesmo de sempre — a mesma sorte, a mesma mutação, o mesmo preço por juntar
 * parentes —, só que alguns genes alguém escolheu de quem vêm. O resto continua
 * sendo o que é: um sorteio. A raridade não entra na escolha, e é de propósito: se
 * desse para mandar, a primeira dourada seria a última surpresa do jardim.
 */
export type Donor = 'a' | 'b';
export type GeneKey = keyof typeof GENE;
export type Recipe = Readonly<Partial<Record<GeneKey, Donor>>>;

/** Os que se podem escolher: tudo que é uma medida. O código da raridade não é. */
const CHOOSABLE: ReadonlySet<number> = new Set([
  ...Array.from({ length: FORM_GENES }, (_, i) => i),
  ...INNER_GENES,
]);

export function splice(a: Genome, b: Genome, recipe: Recipe, rng: Rng): Genome {
  const child = breed(a, b, rng);
  for (const [key, donor] of Object.entries(recipe) as Array<[GeneKey, Donor]>) {
    const index = GENE[key];
    if (index === undefined || !CHOOSABLE.has(index)) continue;
    child[index] = (donor === 'a' ? a : b)[index] ?? 0.5;
  }
  return child;
}

export interface RareOdds {
  rare: number;
  /** A chance de nascer assim, e a de carregar sem mostrar. */
  shown: number;
  hidden: number;
}

/**
 * A CONTA QUE O CRIADOR FAZ DE CABEÇA: uma cópia de cada um, quatro combinações.
 *
 * Só o que vem dos pais. A mutação do nada também existe, e não cabe em conta.
 */
export function rareOdds(a: Genome, b: Genome): RareOdds[] {
  const odds = new Map<number, RareOdds>();
  const add = (rare: number, as: 'shown' | 'hidden'): void => {
    if (rare === 0) return;
    const line = odds.get(rare) ?? { rare, shown: 0, hidden: 0 };
    line[as] += 0.25;
    odds.set(rare, line);
  };
  for (const one of rareAlleles(a)) {
    for (const two of rareAlleles(b)) {
      const both = one !== 0 && two !== 0;
      add(both ? Math.max(one, two) : 0, 'shown');
      if (one !== two) add(both ? Math.min(one, two) : Math.max(one, two), 'hidden');
    }
  }
  return [...odds.values()].sort((x, y) => y.shown - x.shown || y.hidden - x.hidden);
}
