import { PLAIN_RULES, type ModPack, type ModRules, type ModThing } from '@core';
import { defineResource, type World } from '@engine';
import { biomeIn } from './biomes';

/**
 * O QUE VEIO DE FORA E MORA AQUI.
 *
 * O mod inteiro fica guardado DENTRO do jardim, e não numa pasta ao lado: um jardim
 * reaberto daqui a um ano tem de saber desenhar o brigadeiro que ficou no chão.
 *
 * Cada coisa ganha um número só dela, o mesmo que todo objeto já tinha (`Item.variant`).
 * É por ele que uma criatura lembra que gosta, e por isso o número não muda enquanto o
 * mod estiver aqui, nem desligado.
 */
export interface Installed {
  pack: ModPack;
  on: boolean;
  /** O número de cada coisa de `pack.things`, na mesma ordem. */
  slots: number[];
}
export interface Mods {
  packs: Installed[];
  /** As regras de todos os que estão ligados, já multiplicadas. */
  rules: ModRules;
}
export const ModsResource = defineResource<Mods>('Mods');
export const createMods = (): Mods => ({ packs: [], rules: { ...PLAIN_RULES } });

/** Abaixo disto são os do jardim; acima, o byte do desenho acaba. */
export const MOD_FIRST = 40;
export const MOD_LAST = 249;
/** Uma fruta do jardim em cada quatro, pelo menos: mod acrescenta, não apaga. */
const OWN_SHARE = 0.25;

export const modsOf = (world: World): Mods | null =>
  world.hasResource(ModsResource) ? world.getResource(ModsResource) : null;

/** A coisa de mod que tem este número. De mod desligado também: a lembrança tem nome. */
export function modThing(world: World, variant: number): ModThing | undefined {
  if (variant < MOD_FIRST) return undefined;
  for (const { pack, slots } of modsOf(world)?.packs ?? []) {
    const at = slots.indexOf(variant);
    if (at >= 0) return pack.things[at];
  }
  return undefined;
}

export const modRules = (world: World): Readonly<ModRules> => modsOf(world)?.rules ?? PLAIN_RULES;

/** Tudo o que os mods ligados põem no jardim. */
export function forEachModThing(
  world: World,
  visit: (thing: ModThing, variant: number) => void,
): void {
  for (const { pack, on, slots } of modsOf(world)?.packs ?? []) {
    if (on) pack.things.forEach((thing, i) => visit(thing, slots[i]!));
  }
}

/**
 * O que cai daqui: uma fruta do jardim (−1) ou uma coisa de mod.
 *
 * Sem mod nenhum não se sorteia nada — a fila de acasos do mundo é a mesma de sempre, e
 * um jardim sem mods é, tique a tique, o jardim que era antes de haver mods.
 */
export function pickModThing(
  world: World,
  kind: ModThing['kind'],
  own: number,
  x: number,
  y: number,
  poison = false,
): number {
  const found: { variant: number; often: number }[] = [];
  let total = 0;
  forEachModThing(world, (thing, variant) => {
    if (thing.kind !== kind || thing.poison !== poison || thing.often <= 0) return;
    if (thing.biome >= 0 && kind === 'food' && thing.biome !== biomeIn(world, x, y)) return;
    found.push({ variant, often: thing.often });
    total += thing.often;
  });
  if (total === 0) return -1;
  const mine = Math.max(own, (total * OWN_SHARE) / (1 - OWN_SHARE));
  let roll = world.rng.range(0, mine + total) - mine;
  if (roll < 0) return -1;
  for (const { variant, often } of found) {
    roll -= often;
    if (roll < 0) return variant;
  }
  return -1;
}
