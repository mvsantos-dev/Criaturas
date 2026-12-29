import { describe, expect, it } from 'vitest';
import { ANCESTRAL_LOOK, POSE, createRng } from '@core';
import { Behavior, Creature, Memory, spawnCreature } from '@creatures';
import { ancestralGenome, breed } from '@genetics';
import {
  CATALOG,
  DeathsResource,
  DiscoveriesResource,
  MomentsResource,
  freshFinds,
  markFindsRead,
  personOf,
  readDiscoveries,
  readGenePool,
  readLife,
  readPeople,
  renameCreature,
  spawnCreatures,
} from '@simulation';
import type { SystemScheduler, World } from '@engine';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

const pass = (world: World, scheduler: SystemScheduler, seconds: number): void => {
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    world.tick += 1;
    scheduler.update(world, FIXED_DT);
  }
};
const everyone = (world: World): number[] => {
  const ids: number[] = [];
  world.store(Creature).forEach((_tag, id) => ids.push(id));
  return ids;
};

describe('a vida de cada uma', () => {
  it('guarda o que importou, na voz dela, e só isso', () => {
    const { world, scheduler } = createGarden(5);
    spawnCreatures(world, 1, { ageFraction: 0.4 });
    pass(world, scheduler, 1.5);
    const id = everyone(world)[0]!;
    const memory = world.store(Memory).get(id)!;
    const add = (text: string, valence: number, intensity: number): void =>
      memory.addEpisode({ text, valence, intensity, tick: world.tick });
    add('Você me tirou da água', 0.9, 0.9);
    add('Passou uma borboleta', 0.1, 0.1);
    pass(world, scheduler, 1.5);
    add('Você me tirou da água', 0.9, 0.9);
    pass(world, scheduler, 1.5);
    const life = readLife(world, personOf(world, id)!.serial)!;
    expect(life.story[0]!.text).toContain('Saí da casca');
    const lines = life.story.map((line) => line.text);
    expect(lines).not.toContain('Passou uma borboleta');
    // Duas vezes a mesma coisa é uma linha que diz "2 vezes".
    expect(lines.filter((line) => line === 'Você me tirou da água')).toHaveLength(1);
    expect(life.story.find((line) => line.text === 'Você me tirou da água')!.times).toBe(2);
  });

  it('continua contada depois que ela se foi, e atravessa três gerações', () => {
    const { world, scheduler } = createGarden(5);
    const rng = createRng(3);
    const genome = ancestralGenome(rng);
    const born = (name: string, generation: number, parent?: string): number => {
      const id = spawnCreature(world, 640, 640, {
        genome: breed(genome, genome, rng),
        ageFraction: 0.4,
        generation,
        ...(parent ? { parentA: parent, parentB: null } : {}),
      });
      pass(world, scheduler, 0.1);
      renameCreature(world, id, name);
      return id;
    };
    const old = born('Avó', 1);
    const mother = born('Mãe', 2, 'Avó');
    const child = born('Neta', 3, 'Mãe');
    pass(world, scheduler, 2);
    const serial = personOf(world, old)!.serial;
    world.getResource(DeathsResource).push({
      id: old,
      name: 'Avó',
      cause: 'age',
      x: 640,
      y: 640,
    } as never);
    world.destroyEntity(old);
    pass(world, scheduler, 1);

    const gone = readLife(world, serial)!;
    expect(gone.alive).toBe(false);
    expect(gone.ending).toContain('velhice');
    expect(gone.story.length).toBeGreaterThan(0);
    // Pode ter vindo mais alguém nesse meio-tempo: elas não esperam o teste acabar.
    expect(gone.children.map((one) => one.name)).toContain('Mãe');
    expect(gone.grandchildren).toBeGreaterThanOrEqual(1);

    const young = readLife(world, personOf(world, child)!.serial)!;
    expect(young.parents.map((one) => one.name)).toEqual(['Mãe']);
    expect(young.grandparents.map((one) => one.name)).toEqual(['Avó']);
    expect(young.steps).toBe(2);
    expect(personOf(world, mother)!.children).toBeGreaterThanOrEqual(1);
    expect(readPeople(world).map((one) => one.name)).toContain('Avó');

    // E o livro volta igual do cofre.
    const { world: again } = reopenGarden(structuredClone(packGarden(world)));
    expect(readLife(again, serial)).toEqual(gone);
  });

  it('uma refeição ruim é uma lembrança, e não uma por mordida', () => {
    const { world, scheduler } = createGarden(5);
    spawnCreatures(world, 3, { ageFraction: 0.4 });
    pass(world, scheduler, 60);
    for (const id of everyone(world)) {
      const bad = world
        .store(Memory)
        .get(id)!
        .episodes.filter((one) => one.text.includes('passei mal'))
        .map((one) => `${one.text}|${Math.floor(one.tick / 800)}`);
      expect(new Set(bad).size).toBe(bad.length);
    }
  });

  it('uma vida comprida não estoura o livro, e não perde o começo', () => {
    const { world, scheduler } = createGarden(5);
    spawnCreatures(world, 1, { ageFraction: 0.4 });
    pass(world, scheduler, 1.5);
    const id = everyone(world)[0]!;
    for (let i = 0; i < 60; i++) {
      world
        .store(Memory)
        .get(id)!
        .addEpisode({
          text: `Coisa ${i}`,
          valence: 0.8,
          intensity: 0.6 + (i % 7) * 0.05,
          tick: world.tick,
        });
      pass(world, scheduler, 1);
    }
    const { story } = readLife(world, personOf(world, id)!.serial)!;
    expect(story.length).toBeLessThanOrEqual(22);
    expect(story[0]!.text).toContain('Saí da casca');
  });
});

describe('a enciclopédia', () => {
  it('anota quem fez primeiro, uma vez só, e avisa', () => {
    const { world, scheduler } = createGarden(5);
    spawnCreatures(world, 2, { ageFraction: 0.4 });
    pass(world, scheduler, 1);
    const [a, b] = everyone(world) as [number, number];
    world.getResource(MomentsResource).length = 0;
    markFindsRead(world);
    expect(freshFinds(world)).toBe(0);
    for (const id of [a, b]) {
      const behavior = world.store(Behavior).get(id)!;
      behavior.pose = POSE.laugh;
      behavior.elapsed = 0;
      behavior.duration = 6;
      pass(world, scheduler, 0.6);
    }
    const find = readDiscoveries(world).find((one) => one.key === 'act:laugh')!;
    expect(find.found?.serial).toBe(personOf(world, a)!.serial);
    expect(freshFinds(world)).toBeGreaterThan(0);
    const posters = world.getResource(MomentsResource).filter((one) => one.kind === 'discovery');
    expect(posters.filter((one) => one.title === 'rir de cócegas')).toHaveLength(1);
  });

  it('o que ninguém viu não entrega nada além da pista', () => {
    const { world } = createGarden(5);
    const all = readDiscoveries(world);
    expect(all).toHaveLength(CATALOG.length);
    expect(new Set(CATALOG.map((one) => one.key)).size, 'chave repetida').toBe(CATALOG.length);
    for (const one of all) {
      expect(one.found).toBeNull();
      expect(one.hint.length).toBeGreaterThan(5);
      expect(one.text.length).toBeGreaterThan(5);
      expect(one.hint.toLowerCase()).not.toContain(one.name.toLowerCase());
    }
  });

  it('num jardim que já existia, ninguém "foi a primeira" e não chove cartaz', () => {
    const { world, scheduler } = createGarden(5);
    spawnCreatures(world, 12, { ageFraction: 0.4 });
    pass(world, scheduler, 30);
    const record = structuredClone(packGarden(world));
    const { world: old, scheduler: next } = reopenGarden(record);
    // O registro de antes da enciclopédia não tinha nada disto.
    Object.assign(old.getResource(DiscoveriesResource), { found: new Map(), read: 0, since: -1 });
    old.getResource(MomentsResource).length = 0;
    pass(old, next, 0.5);
    const book = old.getResource(DiscoveriesResource);
    expect(book.found.size).toBeGreaterThan(3);
    for (const find of book.found.values()) expect(find.by).toBe('');
    expect(old.getResource(MomentsResource).filter((one) => one.kind === 'discovery')).toEqual([]);
  });

  it('os genes do jardim são medidos em quem está vivo', () => {
    const { world } = createGarden(5);
    expect(readGenePool(world)).toEqual([]);
    spawnCreatures(world, 6, { ageFraction: 0.4 });
    for (const one of readGenePool(world)) {
      expect(one.from).toBeLessThanOrEqual(one.mean);
      expect(one.mean).toBeLessThanOrEqual(one.to);
    }
    expect(ANCESTRAL_LOOK.rare).toBeUndefined();
  });
});
