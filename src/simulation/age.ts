import { defineComponent, type World } from '@engine';
import type { Bio } from '@creatures';

/** Fração da vida em que a criatura ainda é filhote (menor, e protegida). */
export const BABY_FRACTION = 0.14;

export const isBaby = (bio: Bio): boolean => bio.age < bio.lifespan * BABY_FRACTION;

/** A partir daqui a criatura é considerada idosa. */
export const ELDER_FRACTION = 0.75;

export const isElder = (bio: Bio): boolean => bio.age > bio.lifespan * ELDER_FRACTION;

/**
 * O passo de quem já viveu muito: cheio até a velhice chegar, e daí vai encurtando até
 * pouco mais da metade. É por aqui que se sabe a idade de alguém de longe.
 */
export function agePace(bio: Bio): number {
  const old = (bio.age / bio.lifespan - ELDER_FRACTION) / (1 - ELDER_FRACTION);
  return old <= 0 ? 1 : 1 - 0.42 * Math.min(1, old);
}

/** 0 = filhote, 1 = adulto, 2 = idoso. */
export function lifeStage(bio: Bio): 0 | 1 | 2 {
  if (isBaby(bio)) return 0;
  return isElder(bio) ? 2 : 1;
}

/** Escala de tamanho por idade: filhotes nascem pequenos e crescem. */
export function growthScale(bio: Bio): number {
  const t = Math.min(1, bio.age / (bio.lifespan * BABY_FRACTION));
  return 0.55 + 0.45 * t;
}

// --- O ÚLTIMO TEMPO (ver `parting.ts`) -------------------------------------------

export interface Parting {
  age: number;
  /** Onde ela resolveu ficar. */
  x: number;
  y: number;
  /** Quem veio; -1 enquanto ninguém. */
  friend: number;
  /** Você fez carinho nela aqui. */
  you: boolean;
}
export const Parting = defineComponent<Parting>('Parting');

/** Segundos entre deitar e ir. */
export const LAST_WHILE = 40;

export const isParting = (world: World, id: number): boolean =>
  world.hasComponent(Parting) && world.store(Parting).has(id);
