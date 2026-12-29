import { defineResource, type World } from '@engine';
import { Creature, Egg, Identity, Words } from '@creatures';
import { RegistryResource } from './registry';

/**
 * OS PRIMEIROS CINCO MINUTOS.
 *
 * Um ovo num gramado não diz o que se faz com ele. São cinco coisas, na ordem em que
 * uma pessoa conhece um bicho: dar nome, dar comida, ensinar uma palavra, falar com
 * ela, e fazer carinho na hora certa. Cada uma se cumpre FAZENDO, no jardim — não há
 * botão de "próximo" — e quem fizer fora de ordem não refaz.
 *
 * O alvo é ver o primeiro aprendizado antes de cinco minutos: na máquina, com você
 * apertando, a primeira palavra sai em menos de um.
 */
export const STEPS = ['name', 'feed', 'teach', 'talk', 'praise'] as const;
export type Step = (typeof STEPS)[number];

export interface Beginning {
  did: Step[];
  /** Você já sabe jogar, e dispensou. */
  over: boolean;
}
export const BeginningResource = defineResource<Beginning>('Beginning');
export const createBeginning = (): Beginning => ({ did: [], over: false });

/** Quem já tem família não precisa de apresentação: é um jardim de antes disto. */
const SETTLED = 4;

export interface BeginningView {
  step: Step;
  at: number;
  who: number;
  name: string;
  /** Ainda está dentro do ovo. */
  egg: boolean;
}

export function did(world: World, step: Step): boolean {
  if (!world.hasResource(BeginningResource)) return false;
  const beginning = world.getResource(BeginningResource);
  if (beginning.over || beginning.did.includes(step)) return false;
  beginning.did.push(step);
  if (beginning.did.length === STEPS.length) beginning.over = true;
  return true;
}

export function endBeginning(world: World): void {
  if (world.hasResource(BeginningResource)) world.getResource(BeginningResource).over = true;
}

/** Em que pé estamos; `null` = já começou. */
export function beginningOf(world: World): BeginningView | null {
  if (!world.hasResource(BeginningResource)) return null;
  const beginning = world.getResource(BeginningResource);
  if (beginning.over) return null;
  if (beginning.did.length === 0 && world.getResource(RegistryResource).people.size >= SETTLED) {
    beginning.over = true;
    return null;
  }
  // A primeira que ainda está aqui: ovo ou não.
  let who = -1;
  const look = (_tag: unknown, id: number): void => {
    if (who < 0 || id < who) who = id;
  };
  world.store(Creature).forEach(look);
  if (who < 0) world.store(Egg).forEach(look);
  if (who < 0) return null;
  if ((world.store(Words).get(who)?.size ?? 0) > 0) did(world, 'teach');
  const step = STEPS.find((one) => !beginning.did.includes(one));
  if (!step || beginning.over) return null;
  return {
    step,
    at: STEPS.indexOf(step),
    who,
    name: world.store(Identity).get(who)?.name ?? '?',
    egg: !world.store(Creature).has(who),
  };
}
