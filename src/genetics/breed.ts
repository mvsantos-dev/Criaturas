import { clamp01, type Rng } from '@core';
import {
  CORE_GENES,
  FORM_GENES,
  GENE,
  GENE_COUNT,
  INNER_GENES,
  bodyRng,
  type Genome,
} from './genome';
import { copyRarity, inheritRarity, mutateRarity } from './rarity';

const MUTATION_CHANCE = 0.12;
const MUTATION_STRENGTH = 0.14;
/**
 * A COR DÁ SALTOS, não passinhos.
 *
 * Um temperamento pode derivar devagar; a cor, não: o jogador compara o filhote
 * com a mãe, e um amarelo um tico mais laranja é o mesmo amarelo. Quando a cor
 * muda, muda o bastante para alguém dizer "olha, nasceu uma verde".
 */
const COLOR_GENES: ReadonlySet<number> = new Set([
  GENE.hue,
  GENE.accent,
  GENE.eyeHue,
  GENE.features,
]);
const COLOR_LEAP = 2.6;
const leapOf = (index: number): number => (COLOR_GENES.has(index) ? COLOR_LEAP : 1);

/**
 * Os genes do corpo mutam mais, e com mais força. Uma diferença de
 * temperamento o jogador leva minutos para perceber; uma orelha nova ele vê no
 * instante em que a casca abre — e é isso que faz cada ovo valer a espera.
 */
const BODY_MUTATION_CHANCE = 0.2;
const BODY_MUTATION_STRENGTH = 0.2;

/**
 * O SALTO: de vez em quando uma forma não vem de ninguém.
 *
 * Com herança e passinhos, o olho treinado adivinha qualquer filhote — e aí o ovo
 * não guarda nada. Uma em doze tem uma parte do corpo sorteada do zero: a orelha
 * que ninguém na família teve, a cauda de uma bisavó que você nem conheceu.
 */
const LEAP_CHANCE = 0.08;
const LEAPERS: readonly number[] = [
  GENE.ears,
  GENE.tail,
  GENE.crest,
  GENE.pattern,
  GENE.hue,
  GENE.glow,
];
function leap(child: Genome, rng: Rng, wild: number): void {
  if (!rng.chance(LEAP_CHANCE * wild)) return;
  // Longe do meio, para qualquer um dos lados: um salto que cai perto do ancestral
  // não é um salto.
  child[rng.pick(LEAPERS)] = rng.chance(0.5) ? rng.range(0, 0.28) : rng.range(0.72, 1);
}

/**
 * SANGUE DISTANTE FAZ FILHOTE FORTE.
 *
 * Quem cruza sempre a mesma família paga: vida mais curta, saúde mais fraca. Quem
 * traz alguém de longe ganha. É assim com todo bicho — e é o que dá motivo para o
 * ovo de fora, para abrir a cerca, para não deixar um clã se fechar.
 */
const KIN = 0.2;
export function vigorOf(a: Genome, b: Genome): number {
  let far = 0;
  for (let i = 0; i < CORE_GENES; i++) far += Math.abs((a[i] ?? 0.5) - (b[i] ?? 0.5));
  return Math.max(-0.1, Math.min(0.1, (far / CORE_GENES - KIN) * 0.8));
}

/** Os genes de dentro: de um dos pais, com um empurrão às vezes. */
function inheritInside(child: Genome, a: Genome, b: Genome, vigor: number, rng: Rng): void {
  for (const index of INNER_GENES) {
    let gene = (rng.chance(0.5) ? a[index] : b[index]) ?? 0.5;
    if (rng.chance(BODY_MUTATION_CHANCE)) gene += rng.range(-0.2, 0.2);
    child[index] = clamp01(gene + vigor * 0.6);
  }
}

/**
 * Cruzamento uniforme: cada gene vem de um dos pais, com pequena chance de
 * mutação. Genes ocasionalmente "mesclam" (média dos pais), o que produz
 * variação contínua além do sorteio binário.
 *
 * `wild` é o quanto este jardim muta a mais, ou a menos, que o de fábrica (`core/mod`).
 */
export function breed(parentA: Genome, parentB: Genome, rng: Rng, wild = 1): Genome {
  const child = new Float32Array(GENE_COUNT);
  for (let i = 0; i < CORE_GENES; i++) {
    const a = parentA[i] ?? 0.5;
    const b = parentB[i] ?? 0.5;
    let gene = rng.chance(0.25) ? (a + b) / 2 : rng.chance(0.5) ? a : b;
    if (rng.chance(MUTATION_CHANCE * wild)) {
      const strength = MUTATION_STRENGTH * leapOf(i);
      gene += rng.range(-strength, strength);
    }
    child[i] = clamp01(gene);
  }
  // O CORPO SE HERDA INTEIRO, NÃO MISTURADO. O filhote tem a orelha da mãe ou a
  // do pai — nunca a média das duas. Se misturasse, toda forma nova se diluiria
  // de volta no meio em três gerações, e o meio é o corpo do ancestral: a
  // espécie passaria a vida inventando e desinventando a mesma orelha.
  const body = bodyRng(rng, child);
  for (let i = CORE_GENES; i < FORM_GENES; i++) {
    let gene = (body.chance(0.5) ? parentA[i] : parentB[i]) ?? 0.5;
    if (body.chance(BODY_MUTATION_CHANCE * wild)) {
      gene += body.range(-BODY_MUTATION_STRENGTH, BODY_MUTATION_STRENGTH);
    }
    child[i] = clamp01(gene);
  }
  const vigor = vigorOf(parentA, parentB);
  child[GENE.longevity] = clamp01(child[GENE.longevity]! + vigor);
  inheritInside(child, parentA, parentB, vigor, body);
  leap(child, body, wild);
  inheritRarity(child, parentA, parentB, body);
  mutateRarity(child, body);
  return child;
}

/**
 * Mutação de um genitor só — o DNA do brotamento.
 *
 * `breed` mistura dois genomas; aqui não há com quem misturar. A cópia sai do
 * mesmo DNA com um empurrão em alguns genes, e é DESSE empurrão que vem toda a
 * diversidade da espécie enquanto ela ainda é assexuada: cor, tamanho,
 * metabolismo, coragem, curiosidade, velocidade.
 *
 * A chance de mutação é maior que a do cruzamento de propósito. Com dois pais,
 * a recombinação já produz variedade sozinha; com um só, a mutação é a ÚNICA
 * fonte de diferença — no valor do cruzamento, os brotos sairiam clones.
 */
const BUD_MUTATION_CHANCE = 0.16;
const BUD_MUTATION_STRENGTH = 0.14;
/** Sem segundo genitor, o corpo só varia se a mutação for generosa. */
const BUD_BODY_CHANCE = 0.32;
const BUD_BODY_STRENGTH = 0.26;

export function mutate(parent: Genome, rng: Rng, wild = 1): Genome {
  const child = new Float32Array(GENE_COUNT);
  for (let i = 0; i < CORE_GENES; i++) {
    let gene = parent[i] ?? 0.5;
    if (rng.chance((COLOR_GENES.has(i) ? BUD_BODY_CHANCE : BUD_MUTATION_CHANCE) * wild)) {
      const strength = BUD_MUTATION_STRENGTH * leapOf(i);
      gene += rng.range(-strength, strength);
    }
    child[i] = clamp01(gene);
  }
  const body = bodyRng(rng, child);
  for (let i = CORE_GENES; i < FORM_GENES; i++) {
    let gene = parent[i] ?? 0.5;
    if (body.chance(BUD_BODY_CHANCE * wild)) {
      gene += body.range(-BUD_BODY_STRENGTH, BUD_BODY_STRENGTH);
    }
    child[i] = clamp01(gene);
  }
  inheritInside(child, parent, parent, 0, body);
  leap(child, body, wild);
  copyRarity(child, parent, body);
  mutateRarity(child, body);
  return child;
}
