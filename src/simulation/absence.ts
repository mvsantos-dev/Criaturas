import { BIOME_NAME, WORD_TEXT, machineInfo, subjects, type Look, type MachineId } from '@core';
import type { World } from '@engine';
import { Appearance, Bio, Creature, Identity, Memory, Needs, Words } from '@creatures';
import { ELDER_FRACTION, LAST_WHILE, isBaby, isElder, lifeStage } from './age';
import { CATALOG, DiscoveriesResource } from './discoveries';
import { RegionsResource } from './regions';
import { RegistryResource, personOf, type Person } from './registry';

/**
 * ENQUANTO VOCÊ ESTEVE FORA.
 *
 * O jardim parava quando a aba fechava, e voltar era voltar para o mesmo instante: nada
 * tinha acontecido porque nada podia acontecer. Agora ele anda um pouco sozinho — menos
 * do que você demorou, e nunca mais que um dia — e, na volta, conta.
 *
 * COM UMA REGRA: na sua ausência ninguém morre. Fome aperta, briga acontece, gente
 * nasce, envelhece, faz amizade; mas a última hora de alguém não chega sem você. Abrir
 * o jogo e descobrir que a sua primeira criatura morreu ontem, de sede, ao lado de um
 * lago, não seria história: seria castigo por ter ido dormir.
 */
const LEAST_AWAY = 5 * 60;
/** Um minuto lá para cada seis aqui fora. */
const PACE = 6;
/** Um dia inteiro do jardim. */
const MOST_LIVED = 420;

/** Quantos segundos o jardim vive sozinho depois de tantos segundos sem você. */
export const livedAlone = (away: number): number =>
  away < LEAST_AWAY ? 0 : Math.min(MOST_LIVED, Math.round(away / PACE));

const LEAST_HEALTH = 0.4;

/** Uma vez por passo: a última hora espera você voltar. */
export function spareEveryone(world: World): void {
  world.store(Creature).forEach((_tag, id) => {
    const needs = world.store(Needs).get(id);
    if (needs && needs.health < LEAST_HEALTH) needs.health = LEAST_HEALTH;
    const bio = world.store(Bio).get(id);
    // Velhinha, sim. Até o fim, não: a despedida também espera.
    if (bio) bio.age = Math.min(bio.age, bio.lifespan - LAST_WHILE - 3);
  });
}

export interface Before {
  tick: number;
  /** Quem já tinha saído da casca, e quem existia. */
  hatched: Set<number>;
  known: Set<number>;
  /** O que cada uma já sabia dizer. */
  words: Map<number, number[]>;
  babies: Set<number>;
  elders: Set<number>;
  finds: Set<string>;
  lifted: number[];
  machines: number[];
}

export function noteBefore(world: World): Before {
  const { people } = world.getResource(RegistryResource);
  const before: Before = {
    tick: world.tick,
    hatched: new Set(),
    known: new Set(people.keys()),
    words: new Map(),
    babies: new Set(),
    elders: new Set(),
    finds: new Set(),
    lifted: [],
    machines: [],
  };
  for (const person of people.values()) if (person.hatched) before.hatched.add(person.serial);
  world.store(Creature).forEach((_tag, id) => {
    const serial = personOf(world, id)?.serial;
    const bio = world.store(Bio).get(id);
    if (serial === undefined || !bio) return;
    before.words.set(serial, world.store(Words).get(id)?.known() ?? []);
    if (isBaby(bio)) before.babies.add(serial);
    if (isElder(bio)) before.elders.add(serial);
  });
  if (world.hasResource(DiscoveriesResource)) {
    before.finds = new Set(world.getResource(DiscoveriesResource).found.keys());
  }
  if (world.hasResource(RegionsResource)) {
    const { lifted, open } = world.getResource(RegionsResource);
    before.lifted = [...lifted];
    before.machines = [...open];
  }
  return before;
}

export type NewsIcon = 'egg' | 'speech' | 'star' | 'crate' | 'leaf' | 'heart' | 'fruit';

export interface News {
  icon: NewsIcon;
  text: string;
  /** Uma fala dela, e não uma notícia. */
  quote?: boolean;
  sad?: boolean;
  /** De quem é o rosto, quando é de alguém. */
  who?: { id: number; look: Look; stage: number };
}

const MOST_NEWS = 9;
const STORIES = 3;

/** O que mudou, do mais importante ao menos. */
export function readNews(world: World, before: Before): News[] {
  const news: News[] = [];
  const { people } = world.getResource(RegistryResource);
  const all = [...people.values()];
  const face = (person: Person): Pick<News, 'who'> => {
    const bio = world.store(Bio).get(person.entity);
    return person.died === null && bio
      ? { who: { id: person.entity, look: person.look, stage: lifeStage(bio) } }
      : {};
  };

  const born = all.filter((one) => one.hatched && !before.hatched.has(one.serial));
  if (born.length > 0) {
    const [first] = born;
    news.push({
      icon: 'egg',
      text:
        born.length === 1
          ? `${first!.name} saiu da casca`
          : `Saíram da casca: ${few(born.map((one) => one.name))}`,
      ...face(first!),
    });
  }
  const eggs = all.filter((one) => !one.hatched && !before.known.has(one.serial)).length;
  if (eggs > 0) {
    news.push({ icon: 'egg', text: eggs === 1 ? 'Tem um ovo novo' : `Tem ${eggs} ovos novos` });
  }

  // --- O que aprenderam a dizer
  const learned: Array<{ person: Person; words: number[] }> = [];
  world.store(Creature).forEach((_tag, id) => {
    const person = personOf(world, id);
    if (!person) return;
    const old = before.words.get(person.serial) ?? [];
    const words = (world.store(Words).get(id)?.known() ?? []).filter((one) => !old.includes(one));
    if (words.length > 0) learned.push({ person, words });
  });
  learned.sort((a, b) => b.words.length - a.words.length || a.person.serial - b.person.serial);
  for (const { person, words } of learned.slice(0, 2)) {
    const said = words.slice(0, 4).map((one) => `“${WORD_TEXT[one] ?? '?'}”`);
    news.push({ icon: 'speech', text: `${person.name} aprendeu ${list(said)}`, ...face(person) });
  }

  // --- Lugares e máquinas
  if (world.hasResource(RegionsResource)) {
    const { lifted, open } = world.getResource(RegionsResource);
    lifted.forEach((now, biome) => {
      const was = before.lifted[biome] ?? 1;
      if (was < 1 && now >= 1) {
        news.push({ icon: 'leaf', text: `Sem névoa: ${BIOME_NAME[biome]}` });
      }
    });
    const arrived = open.filter((one) => !before.machines.includes(one));
    if (arrived.length > 0) {
      const names = arrived.map((one) => machineInfo(one as MachineId).name);
      news.push({ icon: 'crate', text: `Chegou na caixa: ${list(names)}` });
    }
  }

  // --- O que nunca se tinha visto
  if (world.hasResource(DiscoveriesResource)) {
    const { found } = world.getResource(DiscoveriesResource);
    const names = CATALOG.filter((one) => found.has(one.key) && !before.finds.has(one.key)).map(
      (one) => one.name,
    );
    if (names.length > 0) {
      news.push({
        icon: 'star',
        text: `Pela primeira vez: ${few(names)}`,
      });
    }
  }

  // --- O que elas contariam
  const stories = all
    .filter((one) => one.died === null)
    .flatMap((person) =>
      (person.story ?? [])
        .filter((line) => line.tick > before.tick && line.key !== 'birth' && line.key !== 'elder')
        .map((line) => ({ person, line })),
    )
    .sort((a, b) => b.line.weight - a.line.weight || b.line.tick - a.line.tick);
  const told = new Set<string>();
  const heard = new Set<number>();
  for (const { person, line } of stories) {
    if (heard.size >= STORIES) break;
    // Uma de cada, e nunca a mesma história em duas bocas.
    if (told.has(line.text) || heard.has(person.serial)) continue;
    told.add(line.text);
    heard.add(person.serial);
    news.push({
      icon: line.sad ? 'fruit' : 'heart',
      text: `${person.name}: ${line.text}`,
      quote: true,
      ...(line.sad ? { sad: true } : {}),
      ...face(person),
    });
  }

  // --- O tempo passou por elas
  const grown: string[] = [];
  const old: string[] = [];
  let hungry = 0;
  world.store(Creature).forEach((_tag, id) => {
    const person = personOf(world, id);
    const bio = world.store(Bio).get(id);
    if (!person || !bio) return;
    if (before.babies.has(person.serial) && !isBaby(bio)) grown.push(person.name);
    if (!before.elders.has(person.serial) && bio.age > bio.lifespan * ELDER_FRACTION) {
      old.push(person.name);
    }
    if ((world.store(Needs).get(id)?.hunger ?? 0) > 0.7) hungry += 1;
  });
  if (grown.length > 0) {
    news.push({
      icon: 'leaf',
      text: `${few(grown)} ${grown.length === 1 ? 'cresceu' : 'cresceram'}`,
    });
  }
  if (old.length > 0) {
    news.push({
      icon: 'leaf',
      text: `${few(old)} ${old.length === 1 ? 'ficou velha' : 'ficaram velhas'}`,
    });
  }
  const shown = news.slice(0, MOST_NEWS);
  // O que ela precisa agora fica por último, e fica sempre: é por onde se recomeça.
  if (hungry > 0) {
    shown.push({
      icon: 'fruit',
      sad: true,
      text: hungry === 1 ? 'Uma delas está com fome' : `${hungry} estão com fome`,
    });
  }
  return shown;
}

/** Quem mais gosta de você, e o quanto; ou `null` num jardim vazio. */
export function fondestOf(world: World): { id: number; name: string; fondness: number } | null {
  let best: { id: number; name: string; fondness: number } | null = null;
  world.store(Creature).forEach((_tag, id) => {
    if (!world.store(Appearance).has(id)) return;
    const fondness = world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0;
    if (best && fondness <= best.fondness) return;
    best = { id, name: world.store(Identity).get(id)?.name ?? 'Alguém', fondness };
  });
  return best;
}

const list = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
/** Cinco nomes se leem; vinte, não. */
const few = (names: readonly string[]): string =>
  list(names.length > 5 ? [...names.slice(0, 4), `mais ${names.length - 4}`] : names);
