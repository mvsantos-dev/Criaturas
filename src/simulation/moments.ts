import { defineResource, type World } from '@engine';

/**
 * OS MOMENTOS.
 *
 * O livro guarda tudo; isto é o que faz você levantar a cabeça. A primeira palavra, uma
 * mutação que nunca se viu, uma porta que se abriu: acontece poucas vezes, e quando
 * acontece merece um cartaz com o retrato de quem foi.
 *
 * Quem escreve aqui é a simulação; quem mostra e apaga é a interface. Não se guarda —
 * o que importa também foi para o livro.
 */
export type MomentKind =
  'word' | 'mutation' | 'discovery' | 'unlock' | 'birth' | 'danger' | 'parting';

export interface Moment {
  kind: MomentKind;
  title: string;
  text: string;
  /** De quem é o retrato; -1 = de ninguém. */
  who: number;
}

export const MomentsResource = defineResource<Moment[]>('Moments');
/** Numa marcha rápida cabem muitos num segundo. Os primeiros são os que se leem. */
const MOST = 6;

export function moment(world: World, one: Moment): void {
  if (!world.hasResource(MomentsResource)) return;
  const list = world.getResource(MomentsResource);
  if (list.length < MOST) list.push(one);
}
