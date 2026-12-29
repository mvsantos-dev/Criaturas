import { isRude } from './rude';

/**
 * A LINGUAGEM.
 *
 * Uma criatura que aprende a dizer "água" não ganhou um enfeite: ganhou um
 * jeito de guardar o mundo dentro da cabeça sem ter o mundo na frente. É essa a
 * diferença entre lembrar de uma coisa e PENSAR nela — e é por isso que a
 * palavra tem efeito de verdade no jogo. Quem sabe a palavra "água" alcança o
 * lago de longe; quem sabe "fruta" repara em comida que os outros não veem;
 * quem sabe "você" conta aos outros o que acha de você.
 *
 * O vocabulário é pequeno e fechado de propósito. Não é um dicionário: é o
 * conjunto de coisas que existem no jardim e que uma criatura pode apontar. Uma
 * palavra sem referente no mundo seria som — e o projeto inteiro se apoia em
 * nada ser decorativo.
 *
 * O aprendizado é por ASSOCIAÇÃO, e por isso é lento: ninguém aprende uma
 * palavra vendo-a uma vez. Ela chega, se repete, e num certo ponto vira
 * conhecimento. Antes desse ponto, esquece-se sozinha.
 */

export const WORD = {
  food: 0,
  water: 1,
  tree: 2,
  rock: 3,
  player: 4,
  friend: 5,
  sleep: 6,
  danger: 7,
  baby: 8,
  home: 9,
  // --- OS VERBOS -----------------------------------------------------------
  // Entram no fim da lista: um jardim guardado antes deles tem as palavras de
  // cima nos lugares de sempre, e estas começam em zero.
  push: 10,
  pull: 11,
  stop: 12,
  yes: 13,
  no: 14,
  come: 15,
  run: 16,
  get: 17,
  drop: 18,
  what: 19,
  left: 20,
  right: 21,
  look: 22,
  eat: 23,
  drink: 24,
  play: 25,
  // --- E mais dois nomes ---------------------------------------------------
  toy: 26,
  machine: 27,
} as const;

export type WordId = (typeof WORD)[keyof typeof WORD];

/**
 * Como cada palavra se escreve, enquanto você não a rebatiza (`simulation/computer`).
 * É o que aparece na tela do computador e no balão de quem fala.
 */
export const WORD_TEXT: readonly string[] = [
  'fruta',
  'água',
  'árvore',
  'pedra',
  'você',
  'amigo',
  'dormir',
  'perigo',
  'filhote',
  'casa',
  'empurrar',
  'puxar',
  'parar',
  'sim',
  'não',
  'vir',
  'correr',
  'pegar',
  'largar',
  'o quê',
  'esquerda',
  'direita',
  'olhar',
  'comer',
  'beber',
  'brincar',
  'brinquedo',
  'máquina',
];

/**
 * O QUE O COMPUTADOR ENSINA: verbos.
 *
 * As catorze primeiras são os catorze conceitos do computador de *Creatures* (1996),
 * na ordem dele. As três últimas o original só ganhou na continuação — lá, "empurrar
 * comida" era como se mandava comer. Nome de coisa a máquina não ensina: isso é você,
 * apontando, e elas, umas às outras.
 */
export const CONCEPTS: readonly number[] = [
  WORD.push,
  WORD.pull,
  WORD.stop,
  WORD.yes,
  WORD.no,
  WORD.come,
  WORD.run,
  WORD.get,
  WORD.drop,
  WORD.what,
  WORD.left,
  WORD.right,
  WORD.sleep,
  WORD.look,
  WORD.eat,
  WORD.drink,
  WORD.play,
];

/** Os nomes: o que existe no jardim e se pode apontar. */
export const NOUNS: readonly number[] = [
  WORD.food,
  WORD.water,
  WORD.toy,
  WORD.tree,
  WORD.rock,
  WORD.home,
  WORD.machine,
  WORD.friend,
  WORD.baby,
  WORD.player,
  WORD.danger,
];

const VERBS: ReadonlySet<number> = new Set(CONCEPTS);
export const isVerb = (word: number): boolean => VERBS.has(word);

/**
 * COMO SAI DA BOCA DE QUEM AINDA NÃO SABE.
 *
 * Quem está aprendendo repete torto: primeiro só o fim da palavra, depois quase ela
 * inteira com uma sílaba trocada. É assim que se ouve o progresso sem barra nenhuma — e
 * é assim que se sabe a hora de insistir mais um pouco.
 */
export function babble(text: string, grasp: number, roll: number): string {
  if (grasp >= KNOWN) return text;
  const parts = syllables(text);
  // "rar", e não "rrar": no começo de uma palavra o erre é um só.
  const last = (parts[parts.length - 1] ?? text).replace(/^rr/, 'r');
  const near = grasp / KNOWN;
  if (parts.length === 1) return near < 0.5 ? `${last.slice(0, 2)}…` : `${last}${last.slice(-1)}?`;
  if (near < 0.34) return `${last}…`;
  // Meia palavra e sílaba trocada também caem em palavrão: "fruta" que o diga.
  const twice = isRude(last + last) ? `${last}…` : `${last}-${last}`;
  if (near < 0.67) return twice;
  const swapped = [...parts];
  const at = Math.floor(roll * parts.length) % parts.length;
  swapped[at] = SOFT[Math.floor(roll * 97) % SOFT.length]!;
  const said = swapped.join('');
  return said === text || isRude(said) ? twice : said;
}

const SOFT = ['pu', 'ba', 'mi', 'lu', 'ta', 'ne'] as const;

/** Pedaços que se dizem de uma vez. Não é gramática: é o bastante para gaguejar. */
function syllables(text: string): string[] {
  return (
    text
      .replace(/\s+/g, '')
      .match(/[^aeiouáâãéêíóôõú]*[aeiouáâãéêíóôõú]+(?:[rlsnm](?![aeiouáâãéêíóôõúhr]))?/gi) ?? [text]
  );
}

export const WORD_COUNT = WORD_TEXT.length;

/**
 * A partir de quanto uma palavra deixa de ser som e passa a ser conhecimento.
 *
 * Abaixo disso ela ainda está sendo aprendida — e some se ninguém repetir.
 * Acima, é para sempre: uma palavra aprendida não se desaprende, mesmo que a
 * criatura passe o resto da vida sem ouvi-la.
 */
export const KNOWN = 0.6;

/**
 * O quanto uma palavra meio aprendida esvanece por segundo.
 *
 * Da ordem do esquecimento da memória associativa (0,0012/s), e por bom motivo:
 * na primeira versão era três vezes maior, e o resultado medido foi que NINGUÉM
 * aprendia nada em vinte e cinco minutos de jardim. As criaturas estudavam aos
 * poucos, saíam para comer e beber, e ao voltarem já haviam perdido o caminho
 * andado. Aprender é intermitente; o esquecimento tem de ser mais lento que os
 * intervalos da vida, senão não existe aprendizado nenhum.
 */
const FADE_PER_SECOND = 0.0008;

export class Lexicon {
  /** Domínio de cada palavra, 0..1, indexado por `WORD`. */
  private readonly grasp = new Float32Array(WORD_COUNT);

  toRecord(): number[] {
    return [...this.grasp];
  }

  /** Vocabulário menor, de uma versão antiga: as palavras novas começam em zero. */
  static fromRecord(record: readonly number[]): Lexicon {
    const lexicon = new Lexicon();
    record.slice(0, WORD_COUNT).forEach((value, word) => {
      lexicon.grasp[word] = value;
    });
    return lexicon;
  }

  /**
   * Ouve uma palavra. Devolve `true` se foi AGORA que ela virou conhecimento —
   * o instante que merece ir para o livro da história.
   */
  hear(word: number, amount: number): boolean {
    if (word < 0 || word >= WORD_COUNT || amount <= 0) return false;
    const before = this.grasp[word]!;
    if (before >= 1) return false;
    const after = Math.min(1, before + amount);
    this.grasp[word] = after;
    return before < KNOWN && after >= KNOWN;
  }

  /** A palavra mudou de nome: o que ela sabia dela recua, e ela aprende de novo. */
  blur(word: number, to: number): void {
    if (word < 0 || word >= WORD_COUNT) return;
    this.grasp[word] = Math.min(this.grasp[word]!, to);
  }

  /** O quanto ela domina a palavra, 0..1. */
  graspOf(word: number): number {
    return word >= 0 && word < WORD_COUNT ? this.grasp[word]! : 0;
  }

  knows(word: number): boolean {
    return this.graspOf(word) >= KNOWN;
  }

  /** Quantas palavras ela realmente sabe. */
  get size(): number {
    let count = 0;
    for (let i = 0; i < WORD_COUNT; i++) if (this.grasp[i]! >= KNOWN) count += 1;
    return count;
  }

  /** As palavras que ela sabe, na ordem do vocabulário. */
  known(): number[] {
    const words: number[] = [];
    for (let i = 0; i < WORD_COUNT; i++) if (this.grasp[i]! >= KNOWN) words.push(i);
    return words;
  }

  /** Uma palavra que ela sabe e a outra não — o que há para ensinar. */
  somethingToTeach(other: Lexicon): number {
    for (let i = 0; i < WORD_COUNT; i++) {
      if (this.grasp[i]! >= KNOWN && other.grasp[i]! < KNOWN) return i;
    }
    return -1;
  }

  /**
   * O esquecimento do que ficou pela metade.
   *
   * Só o que ainda não virou conhecimento esvanece. É o que impede que ouvir
   * uma palavra solta uma vez na vida conte como saber falar — e é o que faz a
   * repetição ser o método, não o atalho.
   */
  fade(dt: number): void {
    for (let i = 0; i < WORD_COUNT; i++) {
      const value = this.grasp[i]!;
      if (value > 0 && value < KNOWN) this.grasp[i] = Math.max(0, value - FADE_PER_SECOND * dt);
    }
  }

  /** Herança cultural: o filhote já nasce com parte do que o pai sabia dizer. */
  inheritFrom(other: Lexicon, fraction: number): void {
    for (let i = 0; i < WORD_COUNT; i++) {
      this.grasp[i] = Math.max(this.grasp[i]!, other.grasp[i]! * fraction);
    }
  }
}
