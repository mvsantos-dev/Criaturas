import { describe, expect, it } from 'vitest';
import { RARE, createRng } from '@core';
import { Transform } from '@engine';
import {
  GENE,
  breed,
  hiddenRareOf,
  rareOdds,
  rareOf,
  setRarity,
  splice,
  strangerGenome,
  type Genome,
} from '@genetics';
import { Bio, Creature, CreatureGenome, Egg, Identity, Memory, spawnCreature } from '@creatures';
import { TerrainResource, isWaterAt } from '@world';
import {
  LabResource,
  MOST_CHOICES,
  MOST_SAMPLES,
  RegionsResource,
  dropSample,
  mixSamples,
  personOf,
  placeEgg,
  readLab,
  readMixture,
  renameCreature,
  takeSample,
  type Recipe,
} from '@simulation';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

function step({ world, scheduler }: Garden, seconds: number): void {
  for (let i = 0; i < seconds * 20; i++) {
    scheduler.update(world, 1 / 20);
    world.tick += 1;
  }
}

/** Um jardim com `count` moradoras, cada uma de um sangue. */
function lab(count = 2, dress: (genome: Genome, i: number) => void = () => {}) {
  const garden = createGarden(5);
  const { world } = garden;
  world.getResource(RegionsResource).lifted.fill(1);
  const ids = Array.from({ length: count }, (_, i) => {
    const genome = strangerGenome(createRng(100 + i * 17));
    dress(genome, i);
    return spawnCreature(world, 560 + (i % 8) * 24, 600 + Math.floor(i / 8) * 24, {
      genome,
      ageFraction: 0.35,
      sex: 'none',
    });
  });
  step(garden, 0.1);
  return { garden, world, ids };
}

describe('O LABORATÓRIO', () => {
  it('um fio por criatura: ela sente, lembra, e a geladeira tem fundo', () => {
    const { world, ids } = lab(MOST_SAMPLES + 1);
    expect(takeSample(world, ids[0]!)).toBe('taken');
    expect(takeSample(world, ids[0]!)).toBe('have');
    const said = world
      .store(Memory)
      .get(ids[0]!)!
      .episodes.map((one) => one.text);
    expect(said.some((text) => text.includes('fio'))).toBe(true);
    for (const id of ids.slice(1, MOST_SAMPLES)) expect(takeSample(world, id)).toBe('taken');
    expect(takeSample(world, ids[MOST_SAMPLES]!)).toBe('full');
    expect(dropSample(world, readLab(world).samples[3]!.id)).toBe(true);
    expect(takeSample(world, ids[MOST_SAMPLES]!)).toBe('taken');
    let egg = -1;
    world.store(Egg).forEach((_shell, id) => (egg = id));
    expect(takeSample(world, egg)).toBe('gone');
  });

  it('o fio de quem morreu continua, e com o nome que ela tinha no fim', () => {
    const { garden, world, ids } = lab(2);
    takeSample(world, ids[0]!);
    renameCreature(world, ids[0]!, 'Jurema');
    const genes = Array.from(world.store(CreatureGenome).get(ids[0]!)!);
    const bio = world.store(Bio).get(ids[0]!)!;
    bio.age = bio.lifespan + 60;
    for (let i = 0; i < 60 && world.store(Creature).has(ids[0]!); i++) step(garden, 1);
    expect(world.store(Creature).has(ids[0]!)).toBe(false);
    step(garden, 0.2);
    const [sample] = readLab(world).samples;
    expect(sample).toMatchObject({ name: 'Jurema', entity: -1 });
    const { reply, egg } = mixSamples(world, sample!.id, null, {}, 650, 650);
    expect(reply).toBe('placed');
    step(garden, 0.1);
    // É filha dela na árvore, tem o corpo dela, e é outra pessoa.
    const child = personOf(world, egg)!;
    expect(child.generation).toBe(2);
    expect(child.name).not.toBe('Jurema');
    const born = world.store(CreatureGenome).get(egg)!;
    const alike = genes.filter((gene, i) => Math.abs(gene - born[i]!) < 0.001).length;
    expect(alike).toBeGreaterThan(15);
  });

  it('o gene escolhido vem de quem se escolheu, e a raridade não obedece', () => {
    const a = strangerGenome(createRng(1));
    const b = strangerGenome(createRng(2));
    a[GENE.ears] = 0.9;
    b[GENE.ears] = 0.1;
    setRarity(a, RARE.golden, RARE.golden);
    setRarity(b, 0, 0);
    for (let i = 0; i < 40; i++) {
      expect(splice(a, b, { ears: 'a' }, createRng(i))[GENE.ears]).toBeCloseTo(0.9, 5);
      expect(splice(a, b, { ears: 'b' }, createRng(i))[GENE.ears]).toBeCloseTo(0.1, 5);
    }
    const forced = { rareA: 'a', rareB: 'a' } as Recipe;
    const golden = Array.from({ length: 200 }, (_, i) =>
      rareOf(splice(a, b, forced, createRng(i))),
    ).filter((rare) => rare === RARE.golden);
    expect(golden.length).toBeLessThan(12);
  });

  it('a conta da raridade é a que acontece', () => {
    const a = strangerGenome(createRng(1));
    const b = strangerGenome(createRng(2));
    setRarity(a, RARE.crystal, 0);
    setRarity(b, RARE.crystal, RARE.rainbow);
    const odds = rareOdds(a, b);
    expect(odds.find((one) => one.rare === RARE.crystal)).toEqual({
      rare: RARE.crystal,
      shown: 0.25,
      hidden: 0.5,
    });
    let shown = 0;
    let hidden = 0;
    const many = 4000;
    const rng = createRng(77);
    for (let i = 0; i < many; i++) {
      const child = breed(a, b, rng);
      if (rareOf(child) === RARE.crystal) shown += 1;
      if (hiddenRareOf(child) === RARE.crystal) hidden += 1;
    }
    // A mutação do nada mexe um pouco nisto, e só um pouco.
    expect(shown / many).toBeCloseTo(0.25, 1);
    expect(hidden / many).toBeCloseTo(0.5, 1);
  });

  it('o ovo cai em chão seco, tem mãe e pai, e a máquina descansa', () => {
    const { garden, world, ids } = lab(2);
    ids.forEach((id) => takeSample(world, id));
    const [a, b] = readLab(world).samples;
    const terrain = world.getResource(TerrainResource);
    // Pede no meio do lago, para ver se ela procura a margem.
    let lake = { x: 0, y: 0 };
    for (let x = 200; x < 1100; x += 10) {
      for (let y = 200; y < 1100; y += 10) if (isWaterAt(terrain, x, y)) lake = { x, y };
    }
    const { reply, egg } = mixSamples(world, a!.id, b!.id, {}, lake.x, lake.y);
    expect(reply).toBe('placed');
    const spot = world.store(Transform).get(egg)!;
    expect(isWaterAt(terrain, spot.x, spot.y)).toBe(false);
    step(garden, 0.1);
    const child = personOf(world, egg)!;
    const names = ids.map((id) => personOf(world, id)!.serial);
    expect([child.parentA, child.parentB]).toEqual(names);
    expect(mixSamples(world, a!.id, b!.id, {}, 650, 650).reply).toBe('busy');
    expect(readLab(world).rest).toBeGreaterThan(60);
    step(garden, 80);
    expect(mixSamples(world, a!.id, b!.id, {}, 650, 650).reply).toBe('placed');
  });

  it('mandar custa: cada gene escolhido faz o ovo demorar, e só cabem seis', () => {
    const { world, ids } = lab(2);
    ids.forEach((id) => takeSample(world, id));
    const [a, b] = readLab(world).samples;
    const all = Object.fromEntries(
      readMixture(world, a!.id, b!.id, {})!.lines.map((line) => [line.key, 'a']),
    ) as Recipe;
    const mixture = readMixture(world, a!.id, b!.id, all)!;
    expect(mixture.extra).toBe(MOST_CHOICES * 14);
    expect(mixture.litter).toHaveLength(6);
    // Olhar de novo não muda o que se vê.
    expect(readMixture(world, a!.id, b!.id, all)).toEqual(mixture);
    const twin = structuredClone(world.getResource(LabResource));
    const plain = mixSamples(world, a!.id, b!.id, {}, 600, 650).egg;
    world.setResource(LabResource, twin);
    const picked = mixSamples(world, a!.id, b!.id, all, 700, 650).egg;
    const shell = (id: number): number => world.store(Egg).get(id)!.duration;
    expect(shell(picked)).toBeGreaterThan(shell(plain) + 40);
  });

  it('cópia de uma só vive menos', () => {
    const { world, ids } = lab(1, (genome) => (genome[GENE.longevity] = 0.6));
    takeSample(world, ids[0]!);
    const [only] = readLab(world).samples;
    expect(readMixture(world, only!.id, null, {})!.blood).toBe(-1);
    const { egg } = mixSamples(world, only!.id, null, {}, 650, 650);
    expect(world.store(Bio).get(egg)!.lifespan).toBeLessThan(
      world.store(Bio).get(ids[0]!)!.lifespan,
    );
    expect(world.store(Identity).get(egg)!.name).toBeTruthy();
  });

  it('num jardim adulto ainda cabe sangue novo', () => {
    const { world } = lab(60);
    expect(placeEgg(world, 650, 650)).toBe('placed');
  });

  it('guarda e volta igual; e o jardim que não tinha laboratório ganha um', () => {
    const { garden, world, ids } = lab(2);
    ids.forEach((id) => takeSample(world, id));
    const [a, b] = readLab(world).samples;
    const record = structuredClone(packGarden(world));
    const again = reopenGarden(structuredClone(record));
    expect(readLab(again.world)).toEqual(readLab(world));
    const one = mixSamples(world, a!.id, b!.id, {}, 650, 650).egg;
    const two = mixSamples(again.world, a!.id, b!.id, {}, 650, 650).egg;
    expect(again.world.store(CreatureGenome).get(two)).toEqual(
      world.store(CreatureGenome).get(one),
    );
    step(garden, 1);
    record.world.resources = record.world.resources.filter(({ name }) => name !== 'Lab');
    expect(readLab(reopenGarden(record).world).samples).toEqual([]);
  });
});
