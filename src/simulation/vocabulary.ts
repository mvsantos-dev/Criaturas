import { WORD_TEXT } from '@core';
import { defineResource, type World } from '@engine';
import { Words } from '@creatures';

/**
 * COMO SE DIZ, NESTE JARDIM.
 *
 * As palavras têm um jeito de se escrever de fábrica (`core/language`), e você pode
 * trocar qualquer uma: no botão de escrever do computador, para os verbos, ou apontando
 * uma coisa e dizendo outro nome. Todo mundo que mostra uma palavra pergunta aqui.
 */

/** Rebatizada a palavra, o que sobra do que sabiam dela. */
const RELEARN = 0.25;
/** Uma palavra cabe na tela. */
export const WORD_LENGTH = 14;

export interface Echo {
  id: number;
  word: number;
  wait: number;
  /** Foi você quem apertou: o balão dela aparece sempre. */
  asked: boolean;
}

/** O que está no ar na sala de aula: as palavras com outro nome, e quem vai repetir. */
export interface Classroom {
  /** As palavras que você rebatizou. Vazia: a tela só mostra o desenho, e nada se ensina. */
  names: Record<number, string>;
  echoes: Echo[];
}
export const ClassroomResource = defineResource<Classroom>('Classroom');
export const createClassroom = (): Classroom => ({ names: {}, echoes: [] });

/** Como se diz isto neste jardim. */
export function wordText(world: World, word: number): string {
  const names = world.hasResource(ClassroomResource)
    ? world.getResource(ClassroomResource).names
    : undefined;
  return names?.[word] ?? WORD_TEXT[word] ?? '';
}

/** Dá outra palavra a uma coisa. Quem já sabia a antiga recomeça quase do zero. */
export function renameWord(world: World, word: number, wanted: string): boolean {
  if (!world.hasResource(ClassroomResource) || WORD_TEXT[word] === undefined) return false;
  const text = wanted.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, WORD_LENGTH);
  if (text === wordText(world, word)) return false;
  // Duas coisas com o mesmo nome e ninguém mais se entende.
  for (let other = 0; text !== '' && other < WORD_TEXT.length; other++) {
    if (other !== word && wordText(world, other) === text) return false;
  }
  const { names } = world.getResource(ClassroomResource);
  if (text === WORD_TEXT[word]) delete names[word];
  else names[word] = text;
  world.store(Words).forEach((lexicon) => lexicon.blur(word, RELEARN));
  return true;
}

/**
 * ONDE SE FICA PARA LER A TELA: na frente do teclado.
 *
 * O jardim é visto de quina, então "na frente" é para baixo e um pouco para a esquerda
 * na sua tela. Antes era ao lado, e a aluna assistia à aula por trás do monitor.
 */
export const AT_DESK = { x: 12, y: 32 } as const;
