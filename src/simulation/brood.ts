import { EARS, EGG_CRACK_AT, clamp01, type Look } from '@core';
import type { World } from '@engine';
import { Appearance, Attributes, Egg, Identity } from '@creatures';
import { describeLook, personOf, RegistryResource } from './registry';

/**
 * A ESPERA.
 *
 * Um ovo que só tem um relógio é uma barra de carregamento. O que faz alguém ficar
 * em volta de um ovo é não saber — e ir sabendo aos poucos. Então a casca conta
 * uma coisa de cada vez: primeiro que há alguém, depois o tamanho, depois a sombra
 * das orelhas contra a luz, e só no fim o contorno inteiro. A cor, nunca: isso é
 * para quando ela sair.
 */
export interface Brood {
  id: number;
  name: string;
  look: Look;
  /** 0..1 até romper. */
  progress: number;
  /** Segundos que faltam, sem ninguém esquentando. */
  left: number;
  warmth: number;
  /** 0 um borrão, 1 um corpo, 2 orelhas e cauda, 3 mexendo. */
  clarity: number;
  /** O que dá para adivinhar agora. */
  hint: string;
  parents: string[];
}

export const CLEAR = [0.22, 0.48, EGG_CRACK_AT] as const;

export function broodOf(world: World, id: number): Brood | null {
  const egg = world.hasComponent(Egg) ? world.store(Egg).get(id) : undefined;
  const look = world.store(Appearance).get(id)?.look;
  const name = world.store(Identity).get(id)?.name;
  if (!egg || !look || !name) return null;
  const progress = clamp01(egg.time / egg.duration);
  const clarity = CLEAR.filter((at) => progress >= at).length;
  const person = personOf(world, id);
  const { people } = world.getResource(RegistryResource);
  return {
    id,
    name,
    look,
    progress,
    left: Math.max(0, egg.duration - egg.time),
    warmth: egg.warmth,
    clarity,
    hint: hintOf(world, id, look, clarity, egg.warmth),
    parents: person
      ? [person.parentA, person.parentB]
          .map((serial) => people.get(serial)?.name)
          .filter((one): one is string => !!one)
      : [],
  };
}

function hintOf(world: World, id: number, look: Look, clarity: number, warmth: number): string {
  const size = world.store(Attributes).get(id)?.size ?? 11;
  if (clarity === 0) {
    return look.rare
      ? 'Contra a luz, só um borrão. Mas a casca… brilha?'
      : 'Contra a luz, por enquanto, só um borrão.';
  }
  if (clarity === 1) {
    if (size > 16) return 'Mal cabe na casca. Quem é que está aí dentro?';
    if (size > 13) return 'É grande, quem está aí dentro.';
    if (size < 9.5) return 'É bem pequena, quem está aí dentro.';
    return warmth > 0.3 ? 'Encolheu para perto da sua mão.' : 'Já dá para ver um corpinho.';
  }
  if (clarity === 2) {
    const shape = describeLook(look);
    if (look.ears === EARS.antennae && shape === 'o corpo do começo de tudo') {
      return 'Duas bolinhas na cabeça: puxou à primeira de todas.';
    }
    return `Uma sombra com ${shape}.`;
  }
  return 'Está batendo na casca!';
}

/** Quem está a caminho, do que falta menos ao que falta mais. */
export function broods(world: World): Brood[] {
  const all: Brood[] = [];
  if (!world.hasComponent(Egg)) return all;
  world.store(Egg).forEach((_egg, id) => {
    const one = broodOf(world, id);
    if (one) all.push(one);
  });
  return all.sort((a, b) => a.left - b.left);
}
