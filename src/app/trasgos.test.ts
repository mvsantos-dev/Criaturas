import { describe, expect, it } from 'vitest';
import { BIOME, TRASGO_FRAMES, TRASGO_H, TRASGO_W, drawTrasgo, subjects, trasgoLook } from '@core';
import { Transform } from '@engine';
import {
  Creature,
  Egg,
  Emotions,
  Memory,
  Mind,
  Needs,
  Personality,
  spawnCreature,
} from '@creatures';
import { BiomeResource, Item, TerrainResource, biomeAt, isWaterAt, spawnFruit } from '@world';
import {
  BurrowResource,
  MOST_TRASGOS,
  RegionsResource,
  Trasgo,
  VICE,
  dropStone,
  feedTrasgo,
  grabTrasgo,
  moveTrasgo,
  petTrasgo,
  readTrasgo,
  slapTrasgo,
  spawnTrasgo,
  trasgosOf,
} from '@simulation';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

const THEM = subjects.thing(220);

function step({ world, scheduler }: Garden, seconds: number, each?: () => boolean | void): boolean {
  for (let i = 0; i < seconds * 20; i++) {
    scheduler.update(world, 1 / 20);
    world.tick += 1;
    if (each?.()) return true;
  }
  return false;
}

function dry(garden: Garden, radius = 70): { x: number; y: number } {
  const terrain = garden.world.getResource(TerrainResource);
  for (let r = 60; r < 360; r += 12) {
    for (let turn = 0; turn < 6.2; turn += 0.4) {
      const x = 650 + Math.cos(turn) * r;
      const y = 650 + Math.sin(turn) * r;
      let ok = true;
      for (let a = 0; a < 6.2 && ok; a += 0.4) {
        for (let d = 0; d <= radius; d += 14) {
          if (isWaterAt(terrain, x + Math.cos(a) * d, y + Math.sin(a) * d)) ok = false;
        }
      }
      if (ok) return { x, y };
    }
  }
  throw new Error('nenhum lugar seco');
}

/** Um pedaço de campo, algumas criaturas mansas, e um trasgo do jeito pedido. */
function scene(people = 1, genes: number[] = [0.2, 0.2, 0.2, 0.5, 0.5, 0.6, 0.6, 0.6]) {
  const garden = createGarden(5);
  const { world } = garden;
  world.getResource(RegionsResource).lifted.fill(1);
  step(garden, 0.1);
  const at = dry(garden);
  const ids = Array.from({ length: people }, (_unused, i) =>
    spawnCreature(world, at.x + 30 + i * 16, at.y, { ageFraction: 0.35, sex: 'none' }),
  );
  const id = spawnTrasgo(world, at.x, at.y, { genes });
  const one = world.store(Trasgo).get(id)!;
  Object.assign(one, { hunger: 0.1, bored: 0, tired: 0 });
  const temper = (who: number, bravery: number, aggression = 0.2): void => {
    Object.assign(world.store(Personality).get(who)!, { bravery, aggression });
  };
  return { garden, world, at, ids, id, one, temper };
}

describe('OS TRASGOS', () => {
  it('cada quadro é outro desenho, e nenhum sai da folha', () => {
    const seen = new Set<string>();
    for (let frame = 0; frame < TRASGO_FRAMES; frame++) {
      const grid = new Map<string, number>();
      drawTrasgo((x, y, rgb) => grid.set(`${x},${y}`, rgb), trasgoLook([0, 0, 0, 0.5]), frame);
      for (const key of grid.keys()) {
        const [x, y] = key.split(',').map(Number);
        expect(x! >= 0 && x! < TRASGO_W && y! >= 0 && y! < TRASGO_H).toBe(true);
      }
      expect(grid.size).toBeGreaterThan(120);
      seen.add([...grid].sort().join());
    }
    expect(seen.size).toBe(TRASGO_FRAMES);
  });

  it('moram no brejo, e só aparecem quando a névoa sai e há gente', () => {
    const garden = createGarden(5);
    const { world } = garden;
    const at = dry(garden);
    for (let i = 0; i < 5; i++) {
      spawnCreature(world, at.x + i * 14, at.y, { ageFraction: 0.35, sex: 'none' });
    }
    step(garden, 40);
    expect(trasgosOf(world)).toBe(0);
    world.getResource(RegionsResource).lifted[BIOME.wetland] = 1;
    step(garden, 40);
    expect(trasgosOf(world)).toBe(1);
    const { x, y, dug } = world.getResource(BurrowResource);
    expect(dug).toBe(true);
    expect(biomeAt(world.getResource(BiomeResource), x, y)).toBe(BIOME.wetland);
    expect(isWaterAt(world.getResource(TerrainResource), x, y)).toBe(false);
  }, 20_000);

  it('com fome, rouba a fruta e leva para a toca; e você pode tomar da mão dele', () => {
    const { garden, world, at, one } = scene();
    one.hunger = 0.7;
    const fruit = spawnFruit(world, at.x + 40, at.y + 20, { toxic: false });
    expect(step(garden, 15, () => one.load === fruit)).toBe(true);
    const item = world.store(Item).get(fruit)!;
    expect(item.held).toBe(true);
    step(garden, 1);
    // A sua mão pega a fruta: ela zera a pilha, e ele percebe.
    item.stack = 0;
    step(garden, 0.2);
    expect(one.load).toBe(-1);
    expect(world.store(Item).has(fruit)).toBe(true);
  });

  it('entediado, bate em quem está sozinha; ela guarda, foge e não morre', () => {
    const { garden, world, ids, one, temper } = scene();
    const prey = ids[0]!;
    temper(prey, 0.2);
    one.habits[VICE.hit] = 1;
    const hit = step(garden, 60, () => {
      one.bored = Math.max(one.bored, 0.9);
      Object.assign(world.store(Needs).get(prey)!, { hunger: 0.1, thirst: 0.1, energy: 0.9 });
      return one.blows > 0;
    });
    expect(hit).toBe(true);
    const memory = world.store(Memory).get(prey)!;
    expect(memory.valenceOf(THEM)).toBeLessThan(-0.1);
    expect(memory.episodes.some((episode) => episode.text.includes('me bateu'))).toBe(true);
    expect(world.store(Mind).get(prey)!.intent).toBe('flee');
    // Por mais que bata, ninguém morre disso.
    step(garden, 90, () => {
      one.bored = 1;
      one.last = -1;
    });
    expect(world.store(Creature).has(prey)).toBe(true);
    expect(world.store(Needs).get(prey)!.health).toBeGreaterThan(0.2);
  });

  it('quem tem coragem devolve, e ele aprende com isso', () => {
    const { garden, ids, one, temper } = scene();
    temper(ids[0]!, 0.95, 0.8);
    one.habits[VICE.hit] = 1;
    step(garden, 60, () => {
      one.bored = Math.max(one.bored, 0.9);
      return one.blows > 0;
    });
    expect(one.blows).toBe(1);
    expect(one.habits[VICE.hit]).toBeLessThan(0.9);
    expect(one.health).toBeLessThan(1);
  });

  it('tapa na hora ensina; tapa fora de hora só assusta', () => {
    const { world, at, id, one } = scene();
    one.habits = [0.8, 0.8, 0.8];
    one.deed = VICE.steal;
    one.since = 1;
    expect(readTrasgo(world, id)!.fresh).toBe('roubar');
    expect(slapTrasgo(world, id, at.x + 5, at.y)!.lesson).toBe('roubar');
    expect(one.habits[VICE.steal]).toBeLessThan(0.5);
    expect(one.habits[VICE.hit]).toBe(0.8);
    const { trust } = one;
    const { fear } = one;
    one.trust = 0.5;
    expect(slapTrasgo(world, id, at.x + 5, at.y)!.lesson).toBeNull();
    expect(one.trust).toBeLessThan(0.5);
    expect(one.fear).toBeGreaterThan(fear);
    expect(trust).toBeGreaterThanOrEqual(0);
  });

  it('agrado depois da travessura ensina a travessura', () => {
    const { world, id, one } = scene();
    one.habits = [0.3, 0.3, 0.3];
    Object.assign(one, { deed: VICE.hit, since: 1, trust: 0.4, fear: 0 });
    petTrasgo(world, id);
    expect(one.habits[VICE.hit]).toBeGreaterThan(0.4);
  });

  it('com comida e paciência vira amigo: para de bater, e leva fruta a quem tem fome', () => {
    const { garden, world, at, ids, id, one } = scene();
    let said = '';
    for (let i = 0; i < 14 && said !== 'friend'; i++) {
      one.hunger = 0.7;
      said = feedTrasgo(world, id);
      step(garden, 3);
    }
    expect(said).toBe('friend');
    expect(one.habits[VICE.hit]).toBeLessThan(0.1);

    const needy = ids[0]!;
    world.store(Memory).get(needy)!.record(THEM, -0.8, 0.3);
    const before = world.store(Memory).get(needy)!.valenceOf(THEM);
    const given = step(garden, 120, () => {
      Object.assign(one, { hunger: 0.1, tired: 0, bored: 0 });
      Object.assign(world.store(Needs).get(needy)!, { hunger: 0.66, thirst: 0.1, energy: 0.9 });
      Object.assign(world.store(Transform).get(needy)!, { x: at.x + 40, y: at.y });
      if (world.tick % 200 === 0) spawnFruit(world, at.x - 70, at.y - 20, { toxic: false });
      return one.gifts > 0;
    });
    expect(given).toBe(true);
    expect(world.store(Memory).get(needy)!.valenceOf(THEM)).toBeGreaterThan(before);
  }, 20_000);

  it('leva um ovo sozinho; quem nasce na toca não tem medo deles', () => {
    const { garden, world, one } = scene(6);
    const { x, y } = world.getResource(BurrowResource);
    const egg = spawnCreature(world, x + 90, y + 20, { asEgg: true, sex: 'none', eggSeconds: 70 });
    const spot = world.store(Transform).get([...idsOf(world)][0]!)!;
    expect(spot).toBeDefined();
    const self = [...trasgoIds(world)][0]!;
    Object.assign(world.store(Transform).get(self)!, { x: x + 60, y });
    one.habits[VICE.nest] = 1;
    const brought = step(garden, 60, () => {
      Object.assign(one, { hunger: 0.1, tired: 0, bored: 0 });
      return world.getResource(BurrowResource).guest === egg;
    });
    expect(brought).toBe(true);
    step(garden, 90, () => world.store(Creature).has(egg));
    step(garden, 0.2);
    expect(world.store(Egg).has(egg)).toBe(false);
    expect(world.store(Memory).get(egg)!.valenceOf(THEM)).toBeGreaterThan(0.5);
  }, 20_000);

  it('uma roda de pedras o segura, como segura qualquer um', () => {
    const { garden, world, at, id, one } = scene();
    // Doze pedras, a 44: a mesma roda que o poder de cercar levanta.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      dropStone(world, at.x + Math.cos(a) * 44, at.y + Math.sin(a) * 44);
    }
    step(garden, 2);
    step(garden, 40, () => {
      one.bored = 1;
      one.tired = 0;
    });
    const spot = world.store(Transform).get(id)!;
    expect(Math.hypot(spot.x - at.x, spot.y - at.y)).toBeLessThan(46);
  });

  it('na sua mão ele esperneia, e morde se você demora', () => {
    const { garden, world, at, id, one } = scene();
    expect(grabTrasgo(world, id)).toBe(true);
    expect(moveTrasgo(world, id, at.x + 30, at.y)).toBe(true);
    let bitten = false;
    step(garden, 6, () => {
      if (!moveTrasgo(world, id, at.x + 30, at.y)) bitten = true;
      return bitten;
    });
    expect(bitten).toBe(true);
    expect(one.doing).toBe('dizzy');
  });

  it('nunca são muitos, morrem de velhos, e o próximo puxa ao que se foi', () => {
    const { garden, world, id, one } = scene(5);
    const burrow = world.getResource(BurrowResource);
    burrow.larder = 99;
    step(garden, 140, () => {
      burrow.larder = 99;
      world.store(Trasgo).forEach((each) => (each.hunger = 0.2));
    });
    expect(trasgosOf(world)).toBe(2);
    expect(trasgosOf(world)).toBeLessThanOrEqual(MOST_TRASGOS);
    const { genes } = one;
    world.store(Trasgo).forEach((each) => (each.age = each.lifespan));
    step(garden, 0.2);
    expect(world.store(Trasgo).has(id)).toBe(false);
    expect(trasgosOf(world)).toBe(0);
    expect(burrow.coming).toBeGreaterThan(0);
    step(garden, 135);
    expect(trasgosOf(world)).toBe(1);
    world.store(Trasgo).forEach((each) => {
      const off = each.genes.reduce((sum, gene, i) => sum + Math.abs(gene - genes[i]!), 0) / 8;
      expect(off).toBeLessThan(0.3);
      expect(each.generation).toBeGreaterThan(1);
    });
  }, 30_000);

  it('o jardim guardado reabre com eles, e um de antes ganha a toca', () => {
    const { garden, world, ids, one, at } = scene(3);
    one.hunger = 0.7;
    spawnFruit(world, at.x + 20, at.y, { toxic: false });
    step(garden, 4);
    const record = structuredClone(packGarden(world));
    const again = reopenGarden(structuredClone(record));
    step(garden, 20);
    step(again, 20);
    const both = [world, again.world].map((each) => {
      const seen: unknown[] = [];
      each.store(Trasgo).forEach((who, id) => seen.push([who, each.store(Transform).get(id)]));
      return seen;
    });
    expect(both[1]).toEqual(both[0]);

    record.world.stores = record.world.stores.filter(({ name }) => name !== 'Trasgo');
    record.world.resources = record.world.resources.filter(({ name }) => name !== 'Burrow');
    const old = reopenGarden(record);
    step(old, 5);
    expect(old.world.getResource(BurrowResource).dug).toBe(true);
    expect(old.world.store(Creature).has(ids[0]!)).toBe(true);
    expect(old.world.store(Emotions).has(ids[0]!)).toBe(true);
  }, 20_000);
});

const idsOf = (world: Garden['world']): Set<number> => {
  const ids = new Set<number>();
  world.store(Creature).forEach((_tag, id) => ids.add(id));
  return ids;
};
const trasgoIds = (world: Garden['world']): Set<number> => {
  const ids = new Set<number>();
  world.store(Trasgo).forEach((_one, id) => ids.add(id));
  return ids;
};
