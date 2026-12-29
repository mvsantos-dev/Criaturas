import { CHEM, MOD_RULES, PLAIN_RULES, WORD_TEXT, clamp, clamp01, subjects } from '@core';
import type { ModPack, ModPicture, ModThing } from '@core';
import { Transform, type World } from '@engine';
import { Creature, Emotions, ExtraNames, Identity, Memory } from '@creatures';
import {
  Item,
  MOD_FIRST,
  MOD_LAST,
  forEachModThing,
  loose,
  maxItems,
  modThing,
  modsOf,
  spawnFruit,
  spawnGift,
  type Installed,
  type Mods,
} from '@world';
import { dose } from './bloodCard';
import { chronicle } from './chronicle';
import { dryNear } from './ground';
import { renameWord, wordText } from './vocabulary';

/**
 * PÔR E TIRAR UM MOD, com o jardim vivo.
 *
 * Nada reinicia. As coisas de fora caem das árvores como as de dentro, os próximos
 * batizados usam os nomes novos, e as regras valem do passo seguinte em diante. Desligar
 * desfaz tudo menos o que elas viveram: quem gostou de brigadeiro continua gostando, e só
 * não acha mais nenhum.
 */
export const PACKS_MOST = 12;

export type AddReply = 'added' | 'updated' | 'full';

export function addMod(world: World, pack: ModPack): AddReply {
  const mods = modsOf(world);
  if (!mods) return 'full';
  const at = mods.packs.findIndex((one) => one.pack.id === pack.id);
  const old = mods.packs[at];
  if (!old && mods.packs.length >= PACKS_MOST) return 'full';

  // O que continua no mod continua com o mesmo número: a opinião delas é sobre ele.
  const taken = new Set(mods.packs.flatMap((one) => one.slots));
  const slots: number[] = [];
  for (const thing of pack.things) {
    const before = old?.pack.things.findIndex((other) => other.name === thing.name) ?? -1;
    let slot = before >= 0 ? old!.slots[before]! : MOD_FIRST;
    if (before < 0) while (taken.has(slot)) slot += 1;
    if (slot > MOD_LAST) return 'full';
    taken.add(slot);
    slots.push(slot);
  }
  if (old) {
    if (old.on) undo(world, old);
    forget(
      world,
      old.slots.filter((slot) => !slots.includes(slot)),
    );
  }
  const fresh: Installed = { pack, on: true, slots };
  if (old) mods.packs[at] = fresh;
  else mods.packs.push(fresh);
  // Uma comida que virou presente, ou o contrário: o que está no chão é da versão velha.
  sweep(world, old?.slots ?? []);
  apply(world, fresh);
  settleMods(world, mods);
  chronicle(world, `mod-${pack.id}`, `Chegou ao jardim o que vem de “${pack.name}”`, true);
  return old ? 'updated' : 'added';
}

export function setMod(world: World, id: string, on: boolean): void {
  const mods = modsOf(world);
  const one = mods?.packs.find((other) => other.pack.id === id);
  if (!mods || !one || one.on === on) return;
  one.on = on;
  if (on) apply(world, one);
  else {
    undo(world, one);
    sweep(world, one.slots);
  }
  settleMods(world, mods);
}

/** Vai embora de vez, e a lembrança vai junto: o número dela será de outra coisa. */
export function removeMod(world: World, id: string): void {
  const mods = modsOf(world);
  const at = mods?.packs.findIndex((other) => other.pack.id === id) ?? -1;
  const one = mods?.packs[at];
  if (!mods || !one) return;
  if (one.on) undo(world, one);
  sweep(world, one.slots);
  forget(world, one.slots);
  mods.packs.splice(at, 1);
  settleMods(world, mods);
}

/** As palavras do mod, uma a uma: quem já sabia a antiga reaprende. */
function apply(world: World, { pack }: Installed): void {
  for (const [word, text] of pack.words) renameWord(world, word, text);
}

/** Devolve as palavras — menos as que você mesmo rebatizou depois. */
function undo(world: World, { pack }: Installed): void {
  for (const [word, text] of pack.words) {
    if (wordText(world, word) === text) renameWord(world, word, WORD_TEXT[word]!);
  }
}

function sweep(world: World, slots: readonly number[]): void {
  const gone: number[] = [];
  world.store(Item).forEach((item, id) => {
    if (slots.includes(item.variant)) gone.push(id);
  });
  for (const id of gone) world.destroyEntity(id);
}

function forget(world: World, slots: readonly number[]): void {
  world.store(Memory).forEach((memory) => {
    for (const slot of slots) {
      memory.forget(subjects.food(slot));
      memory.forget(subjects.thing(slot));
    }
  });
}

function settleMods(world: World, mods: Mods): void {
  const on = mods.packs.filter((one) => one.on);
  world.setResource(
    ExtraNames,
    on.flatMap((one) => one.pack.names),
  );
  const rules = { ...PLAIN_RULES };
  for (const key of Object.values(MOD_RULES)) {
    // Dois mods de "metade da fome" dão um quarto; dez não dão fome nenhuma.
    rules[key] = clamp(
      on.reduce((all, one) => all * one.pack.rules[key], 1),
      0.1,
      8,
    );
  }
  mods.rules = rules;
}

// --- NO CORPO DELAS ------------------------------------------------------------------

/** Quanto enche: 1 é uma fruta do jardim. */
export const feedsOf = (world: World, variant: number): number =>
  modThing(world, variant)?.feeds ?? 1;

/** A opinião que fica de uma mordida. */
export function tasteOf(world: World, variant: number): number {
  const thing = modThing(world, variant);
  if (!thing) return 0.6;
  if (thing.effect === CHEM.rot || thing.effect === CHEM.sting) return -0.5;
  return clamp(0.6 + thing.joy * (thing.joy > 0 ? 0.3 : 1.2), -1, 1);
}

/** O que a comida de fora faz além de encher. `share`: que parte dela foi esta mordida. */
export function savour(world: World, id: number, variant: number, share: number): void {
  const thing = modThing(world, variant);
  const emotions = world.store(Emotions).get(id);
  if (!thing || !emotions) return;
  emotions.happiness = clamp01(emotions.happiness + thing.joy * 0.3 * share);
  if (thing.effect >= 0) dose(world, id, thing.effect, thing.dose * share);
  const name = world.store(Identity).get(id)?.name ?? 'Alguém';
  const first = chronicle(
    world,
    `prova-${thing.name}`,
    `${name} foi a primeira a provar ${thing.one}`,
    true,
  );
  if (!first) return;
  const at = world.store(Transform).get(id);
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text: `Provei ${thing.one}, e ninguém tinha provado antes`,
      valence: tasteOf(world, variant),
      intensity: 0.6,
      emotion: thing.joy < 0 ? 'nojo' : 'surpresa',
      tick: world.tick,
      x: at?.x ?? 0,
      y: at?.y ?? 0,
    });
}

// --- NA TELA -------------------------------------------------------------------------

export type PlaceReply = 'placed' | 'full' | 'nowhere';

/** Você põe um, perto dali. */
export function placeModThing(world: World, variant: number, x: number, y: number): PlaceReply {
  const thing = modThing(world, variant);
  if (!thing) return 'nowhere';
  let mine = 0;
  world.store(Item).forEach((item) => {
    if (item.variant === variant) mine += 1;
  });
  if (mine >= EACH_MOST || (thing.kind === 'food' && loose(world) >= maxItems(world.config) + 6)) {
    return 'full';
  }
  const spot = dryNear(world, x + world.rng.range(-26, 26), y + world.rng.range(-26, 26));
  if (!spot) return 'nowhere';
  if (thing.kind === 'food') spawnFruit(world, spot.x, spot.y, { variant, toxic: thing.poison });
  else spawnGift(world, spot.x, spot.y, variant);
  return 'placed';
}
const EACH_MOST = 6;

export interface ModView {
  pack: ModPack;
  on: boolean;
  things: { thing: ModThing; variant: number; fans: number }[];
}

export function readMods(world: World): ModView[] {
  return (modsOf(world)?.packs ?? []).map(({ pack, on, slots }) => ({
    pack,
    on,
    things: pack.things.map((thing, i) => ({
      thing,
      variant: slots[i]!,
      fans: fansOf(world, thing, slots[i]!),
    })),
  }));
}

/** Quantas, das vivas, gostam disto. */
function fansOf(world: World, thing: ModThing, variant: number): number {
  const about = thing.kind === 'food' ? subjects.food(variant) : subjects.thing(variant);
  let fans = 0;
  world.store(Creature).forEach((_tag, id) => {
    if ((world.store(Memory).get(id)?.valenceOf(about) ?? 0) > 0.3) fans += 1;
  });
  return fans;
}

/** Os desenhos, para quem pinta o jardim. */
export function modPictures(world: World): { variant: number; picture: ModPicture }[] {
  const out: { variant: number; picture: ModPicture }[] = [];
  forEachModThing(world, (thing, variant) => out.push({ variant, picture: thing.picture }));
  return out;
}
