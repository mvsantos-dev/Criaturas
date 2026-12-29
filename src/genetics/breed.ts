import { clamp01, type Rng } from '@core';
import { CORE_GENES, GENE, GENE_COUNT, bodyRng, type Genome } from './genome';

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
 * Cruzamento uniforme: cada gene vem de um dos pais, com pequena chance de
 * mutação. Genes ocasionalmente "mesclam" (média dos pais), o que produz
 * variação contínua além do sorteio binário.
 */
export function breed(parentA: Genome, parentB: Genome, rng: Rng): Genome {
  const child = new Float32Array(GENE_COUNT);
  for (let i = 0; i < CORE_GENES; i++) {
    const a = parentA[i] ?? 0.5;
    const b = parentB[i] ?? 0.5;
    let gene = rng.chance(0.25) ? (a + b) / 2 : rng.chance(0.5) ? a : b;
    if (rng.chance(MUTATION_CHANCE)) {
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
  for (let i = CORE_GENES; i < GENE_COUNT; i++) {
    let gene = (body.chance(0.5) ? parentA[i] : parentB[i]) ?? 0.5;
    if (body.chance(BODY_MUTATION_CHANCE)) {
      gene += body.range(-BODY_MUTATION_STRENGTH, BODY_MUTATION_STRENGTH);
    }
    child[i] = clamp01(gene);
  }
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

export function mutate(parent: Genome, rng: Rng): Genome {
  const child = new Float32Array(GENE_COUNT);
  for (let i = 0; i < CORE_GENES; i++) {
    let gene = parent[i] ?? 0.5;
    if (rng.chance(COLOR_GENES.has(i) ? BUD_BODY_CHANCE : BUD_MUTATION_CHANCE)) {
      const strength = BUD_MUTATION_STRENGTH * leapOf(i);
      gene += rng.range(-strength, strength);
    }
    child[i] = clamp01(gene);
  }
  const body = bodyRng(rng, child);
  for (let i = CORE_GENES; i < GENE_COUNT; i++) {
    let gene = parent[i] ?? 0.5;
    if (body.chance(BUD_BODY_CHANCE)) {
      gene += body.range(-BUD_BODY_STRENGTH, BUD_BODY_STRENGTH);
    }
    child[i] = clamp01(gene);
  }
  return child;
}
