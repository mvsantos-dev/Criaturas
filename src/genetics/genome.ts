import { createRng, type Rng } from '@core';
import { mutateRarity } from './rarity';

/**
 * Genoma: vetor de genes normalizados em 0..1.
 *
 * Manter os genes num array indexado (e não em campos nomeados) torna
 * cruzamento e mutação operações genéricas — adicionar um gene novo não exige
 * tocar na lógica de herança, só na expressão (`express.ts`).
 */
export const GENE = {
  hue: 0,
  features: 1,
  size: 2,
  speed: 3,
  vision: 4,
  metabolism: 5,
  fertility: 6,
  longevity: 7,
  curiosity: 8,
  bravery: 9,
  aggression: 10,
  kindness: 11,
  sociability: 12,
  activity: 13,
  territoriality: 14,
  playfulness: 15,
  species: 16,
  accent: 17,
  eyeHue: 18,
  // --- O CORPO QUE EVOLUI ------------------------------------------------
  // Os genes daqui para baixo são os que o jogador VÊ mudar. Meio (0,5) é
  // sempre o ancestral; quanto mais longe do meio, mais longe dele.
  /** Isolamento térmico: pele lisa (0) … lã grossa (1). Decide onde se vive bem. */
  fur: 19,
  ears: 20,
  tail: 21,
  crest: 22,
  pattern: 23,
  markHue: 24,
  glow: 25,
  // --- AS DUAS CÓPIAS DA RARIDADE -----------------------------------------
  // Não são uma medida, são um código: ver `rarity.ts`. Zero é nenhuma.
  rareA: 26,
  rareB: 27,
  // --- O QUE SE TEM POR DENTRO --------------------------------------------
  /** Defesa contra doença: 0 pega tudo, 1 quase nada. */
  immunity: 28,
  /** O quanto o estômago aguenta o que não devia ter comido. */
  stomach: 29,
} as const;

/**
 * Os genes de antes do corpo evoluir.
 *
 * A fronteira importa por causa do sorteio: tudo no jardim é semeado, e um
 * único número a mais tirado do gerador do mundo desloca a vida inteira de quem
 * vem depois. Os genes de temperamento continuam consumindo exatamente os
 * mesmos números de sempre; os do corpo saem de um gerador próprio.
 */
export const CORE_GENES = 19;
/** Onde acabam os genes que são uma medida em torno do ancestral. */
export const FORM_GENES = 26;
export const GENE_COUNT = 30;

/** Os de dentro: não se veem, e se herdam como os do corpo. */
export const INNER_GENES: readonly number[] = [GENE.immunity, GENE.stomach];

export type Genome = Float32Array;

/**
 * Um gerador à parte para os genes do corpo, derivado do que já foi sorteado.
 *
 * Lê o estado do gerador do mundo SEM avançá-lo: mesma semente, mesmo corpo —
 * e nenhum número roubado de ninguém.
 */
export function bodyRng(rng: Rng, core: Genome): Rng {
  let hash = rng.getState() ^ 0x9e3779b9;
  for (let i = 0; i < CORE_GENES; i++) {
    hash = Math.imul(hash ^ Math.round((core[i] ?? 0) * 65535), 0x01000193);
  }
  return createRng(hash >>> 0);
}

export function randomGenome(rng: Rng): Genome {
  const genes = new Float32Array(GENE_COUNT);
  for (let i = 0; i < CORE_GENES; i++) genes[i] = rng.next();
  const body = bodyRng(rng, genes);
  for (let i = CORE_GENES; i < FORM_GENES; i++) genes[i] = body.next();
  for (const index of INNER_GENES) genes[index] = body.next();
  return genes;
}

/**
 * O GENOMA DO PRIMEIRO.
 *
 * O temperamento é sorteado — a primeira criatura de cada jardim é alguém —,
 * mas o corpo é sempre o mesmo: o do Tintim, com todos os genes visíveis
 * exatamente no meio. É o que dá sentido à palavra "evolução" aqui: existe um
 * ponto de partida que o jogador conhece de cor, e tudo que ele vir de
 * diferente daí em diante ACONTECEU no jardim dele.
 */
export function ancestralGenome(rng: Rng): Genome {
  const genes = randomGenome(rng);
  for (const index of [GENE.hue, GENE.features, GENE.accent, GENE.eyeHue]) genes[index] = 0.5;
  for (let i = CORE_GENES; i < FORM_GENES; i++) genes[i] = 0.5;
  for (const index of INNER_GENES) genes[index] = 0.5;
  return genes;
}

/**
 * O GENOMA DE UM ESTRANGEIRO — o ovo que o jogador traz de fora.
 *
 * Um parente distante: a mesma espécie, depois de gerações em outro jardim. Já
 * vem com um ou dois traços que ninguém daqui tem, e é isso que faz do ovo na
 * mão uma escolha: ele não é mais um, é sangue novo.
 */
export function strangerGenome(rng: Rng): Genome {
  const genes = ancestralGenome(rng);
  const body = bodyRng(rng, genes);
  const visible: number[] = [GENE.hue, GENE.features, GENE.accent, GENE.eyeHue];
  for (let i = CORE_GENES; i < FORM_GENES; i++) visible.push(i);
  for (const index of visible) {
    if (body.chance(0.45)) genes[index] = 0.5 + body.range(-0.36, 0.36);
  }
  for (const index of INNER_GENES) genes[index] = body.next();
  // Sangue novo traz segredo de longe.
  mutateRarity(genes, body, 2.5);
  return genes;
}
