import { describe, expect, it } from 'vitest';
import { ANCESTRAL_LOOK, BIOME, COAT, EARS, TAIL } from '@core';
import { Transform, type World } from '@engine';
import { Attributes, Appearance, Creature, Identity, Lineage, spawnCreature } from '@creatures';
import { BiomeResource, biomeIn, warmthIn } from '@world';
import {
  DeathsResource,
  LineagesResource,
  RegistryResource,
  chillAt,
  climateSystem,
  lineageOf,
  likeness,
  nameLineage,
  refugeFrom,
  lineageSystem,
  originOf,
  personOf,
  readFamily,
  registrySystem,
  renameCreature,
} from '@simulation';
import { createGarden } from './garden';

/** O ponto mais fundo (mais extremo) de um lugar do mapa. */
function heartOf(world: World, kind: number): { x: number; y: number } {
  let best = { x: 0, y: 0 };
  let extreme = -1;
  for (let y = 20; y < world.config.height; y += 20) {
    for (let x = 20; x < world.config.width; x += 20) {
      if (biomeIn(world, x, y) !== kind) continue;
      const force = Math.abs(warmthIn(world, x, y));
      if (force > extreme) {
        extreme = force;
        best = { x, y };
      }
    }
  }
  return best;
}

const dress = (world: World, id: number, insulation: number): void => {
  world.store(Attributes).get(id)!.insulation = insulation;
};

describe('o clima', () => {
  it('a lã aguenta a serra e sofre na areia; a pele lisa, o contrário', () => {
    const { world } = createGarden(1337);
    const id = spawnCreature(world, 650, 650);
    const snow = heartOf(world, BIOME.snow);
    const sand = heartOf(world, BIOME.desert);

    dress(world, id, 0.9);
    expect(chillAt(world, id, snow.x, snow.y)).toBe(0);
    expect(chillAt(world, id, sand.x, sand.y)).toBeGreaterThan(0.5);
    dress(world, id, -0.9);
    expect(chillAt(world, id, snow.x, snow.y)).toBeLessThan(-0.5);
    expect(Math.abs(chillAt(world, id, sand.x, sand.y))).toBe(0);
  });

  it('quem está mal procura onde o ar é melhor, e quem está bem fica', () => {
    const { world } = createGarden(1337);
    const snow = heartOf(world, BIOME.snow);
    const id = spawnCreature(world, snow.x, snow.y);
    dress(world, id, -0.6);
    const refuge = refugeFrom(world, id);
    expect(refuge).not.toBeNull();
    expect(Math.abs(chillAt(world, id, refuge!.x, refuge!.y))).toBeLessThan(
      Math.abs(chillAt(world, id, snow.x, snow.y)),
    );
    dress(world, id, 0.9);
    expect(refugeFrom(world, id)).toBeNull();
  });

  it('não mata: o frio sozinho nunca tira saúde', () => {
    const { world } = createGarden(1337);
    const snow = heartOf(world, BIOME.snow);
    const id = spawnCreature(world, snow.x, snow.y);
    dress(world, id, -1);
    for (let i = 0; i < 20 * 60; i++) climateSystem.update(world, 0.05);
    expect(world.store(Creature).has(id)).toBe(true);
  });

  it('num jardim sem lugares não existe clima', () => {
    const { world } = createGarden(1337);
    world.setResource(BiomeResource, undefined as never);
    // `hasResource` responde pela chave; um jardim antigo nem a tem.
    (world as unknown as { resources: Map<string, unknown> }).resources.delete(BiomeResource.name);
    const id = spawnCreature(world, 100, 100);
    expect(chillAt(world, id, 100, 100)).toBe(0);
  });
});

describe('o registro e a família', () => {
  const setup = () => {
    const { world } = createGarden(1337);
    // O ovo do começo é sempre a vida número um.
    registrySystem.update(world, 0.05);
    const mother = spawnCreature(world, 650, 650, { name: 'Amora' });
    registrySystem.update(world, 0.05);
    const child = spawnCreature(world, 660, 650, {
      name: 'Broto',
      generation: 2,
      parentA: 'Amora',
    });
    const other = spawnCreature(world, 670, 650, {
      name: 'Cisco',
      generation: 2,
      parentA: 'Amora',
    });
    registrySystem.update(world, 0.05);
    return { world, mother, child, other };
  };

  it('sabe de quem ela nasceu e quem são os irmãos', () => {
    const { world, mother, child } = setup();
    const family = readFamily(world, child);
    expect(family.parents.map((kin) => kin.name)).toEqual(['Amora']);
    expect(family.siblings.map((kin) => kin.name)).toEqual(['Cisco']);
    expect(readFamily(world, mother).children).toHaveLength(2);
    expect(originOf(world, child)).toContain('Brotou de Amora');
  });

  it('batizar a mãe não deixa os filhos órfãos', () => {
    const { world, mother, child } = setup();
    expect(renameCreature(world, mother, '  Jabuticaba ')).toBe(true);
    expect(world.store(Identity).get(mother)?.name).toBe('Jabuticaba');
    expect(world.store(Lineage).get(child)?.parentA).toBe('Jabuticaba');
    expect(readFamily(world, child).parents[0]?.name).toBe('Jabuticaba');
    // Nome vazio ou de outra viva não vale.
    expect(renameCreature(world, mother, '   ')).toBe(false);
    expect(renameCreature(world, mother, 'Broto')).toBe(false);
  });

  it('quem você batizou ganha uma pedra com o nome, e o número não se confunde', () => {
    const { world, mother, child } = setup();
    renameCreature(world, mother, 'Jabuticaba');
    const serial = personOf(world, mother)!.serial;
    const spot = world.store(Transform).get(mother)!;
    world
      .getResource(DeathsResource)
      .push({ id: mother, name: 'Jabuticaba', x: spot.x, y: spot.y, cause: 'age' });
    world.destroyEntity(mother);
    // O número da entidade é reciclado no mesmo instante, por outra criatura.
    const newborn = spawnCreature(world, 300, 300, { name: 'Outra' });
    expect(newborn).toBe(mother);
    registrySystem.update(world, 0.05);

    const { graves, people } = world.getResource(RegistryResource);
    expect(graves).toHaveLength(1);
    expect(graves[0]).toMatchObject({ name: 'Jabuticaba', serial });
    expect(graves[0]!.epitaph).toContain('2 filhotes');
    expect(people.get(serial)!.died).toBe(world.tick);
    expect(personOf(world, newborn)!.name).toBe('Outra');
    expect(readFamily(world, child).parents[0]?.alive).toBe(false);
  });
});

describe('as linhagens', () => {
  const lanky = { ...ANCESTRAL_LOOK, ears: EARS.bunny, coat: COAT.woolly };

  it('uma é acaso, quatro são um povo — e o fim delas é escrito', () => {
    const { world } = createGarden(1337);
    const snow = heartOf(world, BIOME.snow);
    const ids: number[] = [];
    const add = (): void => {
      const id = spawnCreature(world, snow.x, snow.y);
      world.store(Appearance).get(id)!.look = lanky;
      ids.push(id);
    };
    for (let i = 0; i < 3; i++) add();
    registrySystem.update(world, 4);
    lineageSystem.update(world, 4);
    expect(lineageOf(world, ids[0]!)).toBeNull();

    add();
    registrySystem.update(world, 4);
    lineageSystem.update(world, 4);
    const lineage = lineageOf(world, ids[0]!)!;
    expect(lineage.name).toBe('Coelhudas da Serra');
    expect(lineage.parent).toBe(0);
    expect(lineage.alive).toBe(4);

    for (const id of ids) world.destroyEntity(id);
    world.tick += 100;
    lineageSystem.update(world, 4);
    expect(lineage.extinct).toBe(world.tick);
    expect(world.getResource(LineagesResource).list).toHaveLength(2);
  });

  it('primas ganham nomes diferentes, pelo segundo traço do corpo', () => {
    const first = nameLineage(lanky, BIOME.snow, new Set());
    const second = nameLineage({ ...lanky, tail: TAIL.cat }, BIOME.snow, new Set([first]));
    expect(second).toBe('Coelhudas de rabo comprido da Serra');
  });

  it('iguais se parecem por inteiro; diferentes, menos', () => {
    expect(likeness(lanky, lanky)).toBe(1);
    expect(likeness(lanky, ANCESTRAL_LOOK)).toBeLessThan(0.7);
  });
});

describe('a seleção', () => {
  /**
   * A MEDIDA QUE IMPORTA. Ninguém escreveu "bicho lanudo nasce na neve": o que
   * está escrito é que passar frio gasta. O resto tem de acontecer sozinho —
   * e aqui se confere que acontece, com o jogo inteiro rodando.
   *
   * Um jardim povoado ao acaso, meio a meio, e dois minutos e meio. Em tão
   * pouco tempo o que se vê é a metade mais rápida do processo — cada corpo
   * achando o seu lugar. A outra metade, quem deixa filhos onde, leva gerações.
   */
  it('separa os corpos pelos lugares sem que nada mande', () => {
    const { world, scheduler } = createGarden(1337);
    for (let i = 0; i < 60; i++) {
      const id = spawnCreature(world, 120 + (i % 8) * 150, 120 + Math.floor(i / 8) * 150);
      dress(world, id, i % 2 === 0 ? 0.8 : -0.8);
    }
    for (let i = 0; i < 20 * 150; i++) {
      scheduler.update(world, 0.05);
      world.tick += 1;
    }
    let cold = 0;
    let coldN = 0;
    let hot = 0;
    let hotN = 0;
    world.store(Creature).forEach((_tag, id) => {
      const spot = world.store(Transform).get(id)!;
      const warmth = warmthIn(world, spot.x, spot.y);
      const insulation = world.store(Attributes).get(id)!.insulation;
      if (warmth < -0.15) {
        cold += insulation;
        coldN += 1;
      } else if (warmth > 0.15) {
        hot += insulation;
        hotN += 1;
      }
    });
    console.log(
      `isolamento médio no frio ${(cold / coldN).toFixed(2)} (${coldN}), ` +
        `no calor ${(hot / hotN).toFixed(2)} (${hotN})`,
    );
    expect(coldN).toBeGreaterThan(2);
    expect(hotN).toBeGreaterThan(2);
    expect(cold / coldN).toBeGreaterThan(hot / hotN + 0.4);
  }, 60_000);
});
