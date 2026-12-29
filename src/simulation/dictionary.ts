import { MEANING_COUNT, MEANING_TEXT } from '@core';
import { defineResource, type World } from '@engine';
import { chronicle } from './chronicle';

/**
 * O SEU CADERNO — o que VOCÊ já entendeu da língua delas.
 *
 * Elas não vêm com legenda. A primeira vez que uma criatura diz "mubu", é só um
 * barulho; na quarta vez que alguém diz "mubu" diante do lago, você já sabe. É
 * assim que se aprende uma língua sem professor, e é isso que o caderno conta:
 * quantas vezes você ouviu, e diante de quê.
 *
 * Quem prefere adivinhar, adivinha: acertar vale a palavra na hora, errar custa
 * parte do que já se tinha ouvido.
 *
 * Mora no mundo, e não na interface, porque é parte do jardim: fechar o jogo não
 * pode fazer você desaprender.
 */
export interface HeardWord {
  form: string;
  /** Quantas vezes você ouviu, para cada significado. */
  evidence: number[];
  /** O significado, quando você já sabe. -1 até lá. */
  meaning: number;
  /** Quem disse primeiro. */
  by: string;
  tick: number;
}

export interface Dictionary {
  words: HeardWord[];
}
export const DictionaryResource = defineResource<Dictionary>('Dictionary');
export const createDictionary = (): Dictionary => ({ words: [] });

/** Quantas vezes ouvir até entender. */
export const CRACK = 4;
/** E quando você já conhece outro jeito de dizer a mesma coisa. */
const CRACK_AGAIN = 2;
/** O caderno não é infinito: quando enche, sai o que foi ouvido uma vez só. */
const PAGES = 240;

export type HeardReply = 'new' | 'heard' | 'cracked' | 'known';

const pageOf = (world: World, form: string): HeardWord | undefined =>
  world.hasResource(DictionaryResource)
    ? world.getResource(DictionaryResource).words.find((word) => word.form === form)
    : undefined;

/** O que aquela palavra quer dizer, se você já sabe. -1 se não. */
export const meaningOf = (world: World, form: string): number => pageOf(world, form)?.meaning ?? -1;

/** Você já sabe algum jeito de dizer isto na língua delas? */
export const hasWordFor = (world: World, meaning: number): boolean =>
  world.hasResource(DictionaryResource) &&
  world.getResource(DictionaryResource).words.some((word) => word.meaning === meaning);

/** As formas que você conhece para um significado, da mais ouvida para a menos. */
export function formsFor(world: World, meaning: number): string[] {
  if (!world.hasResource(DictionaryResource)) return [];
  return world
    .getResource(DictionaryResource)
    .words.filter((word) => word.meaning === meaning)
    .sort((a, b) => (b.evidence[meaning] ?? 0) - (a.evidence[meaning] ?? 0))
    .map((word) => word.form);
}

/** Você ouviu alguém dizer isto, e viu do que se tratava. */
export function hearWord(world: World, form: string, meaning: number, by: string): HeardReply {
  if (!world.hasResource(DictionaryResource)) return 'heard';
  const book = world.getResource(DictionaryResource);
  let page = pageOf(world, form);
  if (!page) {
    page = {
      form,
      evidence: new Array<number>(MEANING_COUNT).fill(0),
      meaning: -1,
      by,
      tick: world.tick,
    };
    page.evidence[meaning] = 1;
    book.words.push(page);
    if (book.words.length > PAGES) forgetOne(book);
    return 'new';
  }
  page.evidence[meaning] = Math.min(99, (page.evidence[meaning] ?? 0) + 1);
  if (page.meaning >= 0) return 'known';
  const enough = hasWordFor(world, meaning) ? CRACK_AGAIN : CRACK;
  if (page.evidence[meaning]! < enough) return 'heard';
  learn(world, page, meaning);
  return 'cracked';
}

/** Você arriscou. */
export function guessWord(world: World, form: string, meaning: number): boolean {
  const page = pageOf(world, form);
  if (!page || page.meaning >= 0) return false;
  // O que ela quer dizer é o que você mais ouviu: é a única verdade que há aqui.
  let truth = 0;
  for (let i = 1; i < page.evidence.length; i++) {
    if (page.evidence[i]! > page.evidence[truth]!) truth = i;
  }
  if (truth === meaning) {
    learn(world, page, meaning);
    return true;
  }
  page.evidence[truth] = Math.max(1, Math.floor(page.evidence[truth]! / 2));
  return false;
}

function learn(world: World, page: HeardWord, meaning: number): void {
  page.meaning = meaning;
  const text = MEANING_TEXT[meaning]!;
  chronicle(
    world,
    'primeira-decifrada',
    `Você entendeu a primeira palavra delas: “${page.form}” é ${text}`,
    true,
  );
  chronicle(world, `decifrada-${page.form}`, `Você entendeu: “${page.form}” quer dizer ${text}`);
}

function forgetOne(book: Dictionary): void {
  let worst = -1;
  let least = Infinity;
  // A última é a que acabou de entrar.
  for (let i = 0; i < book.words.length - 1; i++) {
    const page = book.words[i]!;
    if (page.meaning >= 0) continue;
    const total = page.evidence.reduce((sum, times) => sum + times, 0);
    if (total < least) {
      least = total;
      worst = i;
    }
  }
  book.words.splice(Math.max(0, worst), 1);
}
