import { RARE_COUNT, type Rng } from '@core';
import { GENE, type Genome } from './genome';

/**
 * O GENE ESCONDIDO.
 *
 * As outras coisas do corpo são contínuas: uma orelha um pouco maior, uma cor um
 * pouco mais fria. A raridade não — ou se é dourada ou não se é. E ela obedece à
 * regra que faz a criação de bicho ser um jogo há séculos: vem em DUAS cópias, uma
 * de cada pai, e só aparece quando as duas dizem a mesma coisa.
 *
 * Então duas amarelas comuns podem ter uma filha de cristal, se as duas carregam o
 * segredo; e a filha de uma dourada pode nascer comum, e ter uma neta dourada. O
 * jogador que percebe isso começa a escolher quem fica perto de quem.
 *
 * Zero é "nada". O genoma de um jardim antigo não tem estes genes, e não tê-los é
 * também "nada".
 */
const STEPS = 16;
const alleleAt = (genome: Genome, index: number): number => {
  const code = Math.round((genome[index] ?? 0) * STEPS);
  return code >= 1 && code < RARE_COUNT ? code : 0;
};
const write = (genome: Genome, index: number, rare: number): void => {
  genome[index] = rare / STEPS;
};

/** As duas cópias que ela tem. */
export const rareAlleles = (genome: Genome): readonly [number, number] => [
  alleleAt(genome, GENE.rareA),
  alleleAt(genome, GENE.rareB),
];

/** A que se vê: 0 é nenhuma. */
export function rareOf(genome: Genome): number {
  const [a, b] = rareAlleles(genome);
  // Duas raridades diferentes na mesma criatura: a mais forte aparece, a outra
  // continua escondida ali, para os netos.
  return a !== 0 && b !== 0 ? Math.max(a, b) : 0;
}

/** A que ela carrega sem mostrar: 0 é nenhuma. */
export function hiddenRareOf(genome: Genome): number {
  const [a, b] = rareAlleles(genome);
  if (a === b) return 0;
  return a !== 0 && b !== 0 ? Math.min(a, b) : Math.max(a, b);
}

/** Uma em cinquenta nasce diferente de todo mundo, sem ninguém ter culpa. */
const OUT_OF_NOWHERE = 0.02;
/** E uma em quinze ganha uma cópia só: não aparece, mas fica. */
const A_SECRET = 0.07;

const anyRare = (rng: Rng): number => 1 + Math.floor(rng.next() * (RARE_COUNT - 1));

/** Uma mutação nova. `luck` multiplica: o ovo de fora tem mais. */
export function mutateRarity(genome: Genome, rng: Rng, luck = 1): void {
  const roll = rng.next();
  const rare = anyRare(rng);
  if (roll < OUT_OF_NOWHERE * luck) {
    write(genome, GENE.rareA, rare);
    write(genome, GENE.rareB, rare);
  } else if (roll < (OUT_OF_NOWHERE + A_SECRET) * luck) {
    write(genome, rng.chance(0.5) ? GENE.rareA : GENE.rareB, rare);
  }
}

/** De dois pais: uma cópia de cada um, sorteada entre as duas que ele tem. */
export function inheritRarity(child: Genome, a: Genome, b: Genome, rng: Rng): void {
  write(child, GENE.rareA, rareAlleles(a)[rng.chance(0.5) ? 0 : 1]);
  write(child, GENE.rareB, rareAlleles(b)[rng.chance(0.5) ? 0 : 1]);
}

/**
 * De um só: a cópia do broto sai falha metade das vezes.
 *
 * Se saísse inteira, a primeira dourada de um jardim que ainda se duplica encheria
 * o jardim de douradas, e em meia hora ninguém olharia para elas.
 */
export function copyRarity(child: Genome, parent: Genome, rng: Rng): void {
  const [a, b] = rareAlleles(parent);
  write(child, GENE.rareA, a);
  write(child, GENE.rareB, rng.chance(0.5) ? b : 0);
}

/** Põe uma raridade de propósito: o laboratório e os testes. */
export function setRarity(genome: Genome, a: number, b: number): void {
  write(genome, GENE.rareA, a);
  write(genome, GENE.rareB, b);
}
