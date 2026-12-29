import {
  MEANING_COUNT,
  Reader,
  WORD_COUNT,
  Writer,
  clamp01,
  createTongue,
  favourite,
  fromCode,
  isRude,
  toCode,
  type TongueState,
} from '@core';
import type { Sex } from '@creatures';
import { GENE_COUNT } from '@genetics';
import { CRAFT_COUNT } from './crafts';

/**
 * O PASSAPORTE: tudo o que viaja com ela, em duzentos bytes.
 *
 * O corpo e o gênio (os genes), a idade, as palavras suas que aprendeu, os ofícios, e a
 * língua que se fala onde ela nasceu — com sotaque. É a língua que faz de uma visita uma
 * visita: ela chega chamando água de outra coisa, e em pouco tempo há quem repita.
 *
 * NADA DAQUI É DE CONFIANÇA. Um código pode ter sido escrito à mão por alguém. Tudo o que
 * se lê passa por um funil: número volta para a faixa, letra que não é de nome sai, som
 * que a boca delas não faz não entra, e o que não fizer sentido vira "não entendi".
 */
export interface Passport {
  /** Quem é ela, em qualquer jardim. É o que reconhece quem volta. */
  uid: number;
  name: string;
  genome: number[];
  generation: number;
  sex: Sex;
  /** 0..1 da vida. */
  age: number;
  words: number[];
  crafts: number[];
  sounds: { open: string; vowels: string; close: string };
  /** A palavra dela para cada coisa; vazio se não tem. */
  tongue: string[];
  /** Os jardins por onde passou, do primeiro ao último. O último é de onde vem. */
  stamps: string[];
}

const VERSION = 1;
/** 240 = 16 × 15: o meio do gene e os códigos da raridade caem em números exatos. */
const GENE_STEPS = 240;
export const NAME_MOST = 16;
export const HOME_MOST = 28;
export const STAMPS_MOST = 6;
const FORM_MOST = 10;
const SEXES: readonly Sex[] = ['none', 'M', 'F'];
/** Um código de verdade tem uns 300 caracteres. Muito mais que isto não é um. */
const CODE_MOST = 2400;

export function writePassport(one: Passport): string {
  const out = new Writer().byte(VERSION).word(one.uid);
  out.byte(one.genome.length);
  for (const gene of one.genome) out.byte(gene * GENE_STEPS);
  out.byte(one.generation >> 8).byte(one.generation & 255);
  out.byte(SEXES.indexOf(one.sex)).byte(one.age * 255);
  for (const list of [one.words, one.crafts]) {
    out.byte(list.length);
    for (const value of list) out.byte(value * 255);
  }
  out.text(one.sounds.open, 8).text(one.sounds.vowels, 5).text(one.sounds.close, 4);
  out.byte(one.tongue.length);
  for (const form of one.tongue) out.text(form, FORM_MOST);
  out.text(one.name, NAME_MOST * 2);
  const stamps = one.stamps.slice(-STAMPS_MOST);
  out.byte(stamps.length);
  for (const stamp of stamps) out.text(stamp, HOME_MOST * 2);
  return toCode(out.seal());
}

/** Abre um código. `null`: cortado, estragado, ou não é um passaporte. */
export function openPassport(code: string): Passport | null {
  if (code.length > CODE_MOST) return null;
  const bytes = fromCode(code);
  if (!bytes) return null;
  const read = new Reader(bytes);
  if (read.broken || read.byte() !== VERSION) return null;
  const list = <T>(take: () => T): T[] => {
    const items: T[] = [];
    for (let left = read.byte(); left > 0 && !read.broken; left--) items.push(take());
    return items;
  };
  const uid = read.word();
  const genome = list(() => clamp01(read.byte() / GENE_STEPS));
  const generation = read.byte() * 256 + read.byte();
  const sex = SEXES[read.byte()];
  const age = read.byte() / 255;
  const words = list(() => read.byte() / 255);
  const crafts = list(() => read.byte() / 255);
  const [open, vowels, close] = [read.text(), read.text(), read.text()];
  const tongue = list(() => read.text());
  const name = plainName(read.text(), NAME_MOST);
  const stamps = list(() => plainName(read.text(), HOME_MOST)).filter(Boolean);
  if (read.broken || genome.length === 0 || sex === undefined || name === '') return null;

  return {
    uid,
    name,
    // Um jogo mais antigo tem menos genes, e o que falta é o ancestral; a mais, ignora-se.
    genome: Array.from({ length: GENE_COUNT }, (_, i) => genome[i] ?? 0.5),
    generation: Math.max(1, Math.min(9999, generation)),
    sex,
    age: clamp01(age),
    words: words.slice(0, WORD_COUNT),
    crafts: Array.from({ length: CRAFT_COUNT }, (_, i) => crafts[i] ?? 0),
    sounds: {
      open: letters(open, 'mnbpdtkglrvzsfxj') || 'mnbtl',
      vowels: letters(vowels, 'aeiou') || 'aeo',
      close: letters(close, 'nmrlsx'),
    },
    tongue: Array.from({ length: MEANING_COUNT }, (_, i) => sayable(tongue[i] ?? '')),
    stamps: stamps.slice(-STAMPS_MOST),
  };
}

const letters = (text: string, allowed: string): string =>
  [...new Set(text)].filter((letter) => allowed.includes(letter)).join('');

/** Só o que uma boca delas diz, e nada que ninguém devia dizer. */
const sayable = (form: string): string => (/^[a-z]{2,10}$/.test(form) && !isRude(form) ? form : '');

/** Um nome é letra, número, espaço, hífen e apóstrofo. Nem controle, nem emoji, nem truque. */
export const plainName = (text: string, most: number): string =>
  text
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} '’.-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)
    .trim();

/** A língua que ela traz, pronta para morar na boca dela. */
export function tongueFrom(passport: Passport): TongueState {
  const tongue = createTongue(passport.sounds);
  passport.tongue.forEach((form, meaning) => {
    if (form) tongue.words[meaning]!.push({ form, weight: 0.8 });
  });
  return tongue;
}

/** O que ela diz para cada coisa, para pôr no passaporte. */
export const formsOf = (tongue: TongueState | undefined): string[] =>
  Array.from({ length: MEANING_COUNT }, (_, meaning) =>
    tongue ? (favourite(tongue, meaning)?.form ?? '') : '',
  );

/**
 * Acha o código no que a pessoa colou: o link inteiro, a mensagem com o link no meio, ou
 * só o código.
 */
export function findCode(text: string): string | null {
  const linked = /visita=([\w-]{40,})/.exec(text)?.[1];
  const bare = linked ?? text.split(/\s+/).find((word) => /^[\w-]{80,}$/.test(word));
  return bare ?? null;
}
