import { describe, it, expect } from 'vitest';
import { MEANING, POWER, POWER_COUNT, TOOL_COUNT, WORD, subjects } from '@core';
import { Transform, type World } from '@engine';
import { Creature, Emotions, Habits, Memory, Mind, Needs, Personality, Words } from '@creatures';
import {
  DayNightResource,
  ForcesResource,
  Item,
  PropsResource,
  SceneryResource,
  TerrainResource,
  WATER,
  blow,
  conjure,
  isWaterAt,
  letGo,
  spawnTrinket,
} from '@world';
import {
  Faith,
  ORDER,
  Order,
  aweOf,
  bless,
  bringLife,
  castBolt,
  castSky,
  faithOf,
  hatchNow,
  isEgg,
  issueOrder,
  judge,
  reluctance,
  shapeLand,
  speakFromAbove,
  spawnCreatures,
} from '@simulation';
import { createGarden, type Garden, FIXED_DT, WORLD_CONFIG } from './garden';

/**
 * OS PODERES.
 *
 * O que se cobra aqui não é o efeito especial: é que cada um deles seja uma coisa
 * no mundo, com consequência — e que as criaturas tenham opinião sobre ela.
 */

const run = (garden: Garden, seconds: number, each?: () => void): void => {
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    each?.();
    garden.scheduler.update(garden.world, FIXED_DT);
    garden.world.tick += 1;
  }
};

/** Um jardim com gente adulta em volta de um ponto seco. */
function village(seed: number, count = 4): { garden: Garden; ids: number[]; x: number; y: number } {
  const garden = createGarden(seed);
  const { world } = garden;
  world.store(Creature); // o ovo inicial continua lá, chocando
  const terrain = world.getResource(TerrainResource);
  let x = 0;
  let y = 0;
  search: for (let r = 300; r < 900; r += 20) {
    for (let c = 300; c < 900; c += 20) {
      let dry = true;
      for (let a = 0; a < 8 && dry; a++) {
        const px = c + Math.cos((a / 8) * Math.PI * 2) * 90;
        const py = r + Math.sin((a / 8) * Math.PI * 2) * 90;
        if (isWaterAt(terrain, px, py)) dry = false;
      }
      if (dry && !isWaterAt(terrain, c, r)) {
        x = c;
        y = r;
        break search;
      }
    }
  }
  const before = new Set<number>();
  world.store(Creature).forEach((_t, id) => before.add(id));
  spawnCreatures(world, count, { ageFraction: 0.4, near: { x, y, radius: 30 } });
  const ids: number[] = [];
  world.store(Creature).forEach((_t, id) => {
    if (!before.has(id)) ids.push(id);
  });
  for (const id of ids) {
    const needs = world.store(Needs).get(id)!;
    needs.hunger = 0.3;
    needs.thirst = 0.3;
    needs.energy = 0.9;
    const spot = world.store(Transform).get(id)!;
    spot.x = spot.prevX = x + (id % 5) * 6 - 12;
    spot.y = spot.prevY = y + (id % 3) * 6 - 6;
  }
  return { garden, ids, x, y };
}

const loves = (world: World, id: number, how = 1): void => {
  world.store(Memory).get(id)!.record(subjects.player(), how, 1);
};

describe('as forças da natureza', () => {
  it('a chuva que você chama lava, mata a sede e apaga o fogo', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    const needs = world.store(Needs).get(id)!;
    needs.dirt = 0.9;
    needs.thirst = 0.5;
    const forces = world.getResource(ForcesResource);
    forces.fires.push({ x: x + 40, y, col: -1, row: -1, life: 60, jumps: 9, spread: true });
    conjure(world, 'cloud', x, y);
    run(garden, 8, () => {
      const spot = world.store(Transform).get(id)!;
      conjure(world, 'cloud', spot.x, spot.y);
    });
    expect(needs.dirt).toBeLessThan(0.5);
    expect(needs.thirst).toBeLessThan(0.45);
    letGo(world);
    forces.fires.length = 0;
    // Solta, ela fica um pouco e se desfaz.
    run(garden, 20);
    expect(forces.clouds).toHaveLength(0);
  });

  it('o raio incendeia a árvore, e da cinza nasce uma muda', () => {
    const { garden } = village(1337);
    const { world } = garden;
    const scenery = world.getResource(SceneryResource);
    const tree = scenery.find((piece) => piece.kind === 'tree' && piece.growth >= 1)!;
    expect(castBolt(world, tree.x + 4, tree.y)).toBe('tree');
    const forces = world.getResource(ForcesResource);
    expect(forces.fires.length).toBeGreaterThan(0);
    let most = 0;
    run(garden, 60, () => {
      most = Math.max(most, forces.fires.length);
    });
    expect(forces.fires, 'o incêndio não acabou').toHaveLength(0);
    expect(most).toBeLessThan(27);
    expect(tree.growth, 'a árvore nem sentiu').toBeLessThan(0.7);
    expect(scenery).toContain(tree);
  });

  it('o vento leva o que está solto', () => {
    const { garden, x, y } = village(1337);
    const { world } = garden;
    const feather = spawnTrinket(world, 'feather', x, y);
    const spot = world.store(Transform).get(feather)!;
    for (let i = 0; i < 4; i++) {
      blow(world, spot.x, spot.y, 1, 0);
      run(garden, 0.3);
    }
    expect(world.store(Item).has(feather)).toBe(true);
    expect(spot.x - x).toBeGreaterThan(20);
  });

  it('o céu vira quando você manda, e para onde você mandou', () => {
    const { garden, x, y } = village(7);
    const { world } = garden;
    const cycle = world.getResource(DayNightResource);
    cycle.time = 0.5;
    run(garden, 0.1);
    expect(castSky(world, x, y)).toBe('night');
    run(garden, 6);
    expect(cycle.darkness).toBeGreaterThan(0.6);
    expect(castSky(world, x, y)).toBe('day');
    run(garden, 6);
    expect(cycle.darkness).toBeLessThan(0.3);
  });
});

describe('terra, água e vida', () => {
  it('cava um lago onde havia chão, e nunca debaixo de alguém', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const terrain = world.getResource(TerrainResource);
    // Árvore segura a terra; aqui o que se testa é o chão livre.
    world.getResource(SceneryResource).length = 0;
    for (let i = 0; i < 6; i++) shapeLand(world, x + 40 + i * 6, y, 26, 'water');
    expect(isWaterAt(terrain, x + 56, y)).toBe(true);
    for (let i = 0; i < 6; i++) shapeLand(world, x, y, 40, 'water');
    for (const id of ids) {
      const spot = world.store(Transform).get(id)!;
      expect(isWaterAt(terrain, spot.x, spot.y), 'abriu a água debaixo dela').toBe(false);
    }
    // Nada que nasce em terra ficou boiando.
    const { x: gx, y: gy } = { x: x + 56, y };
    for (const prop of world.getResource(PropsResource)) {
      if (Math.hypot(prop.x - gx, prop.y - gy) < 14) expect([8, 17]).toContain(prop.kind);
    }
  });

  it('aterrar não consegue secar o jardim', () => {
    const { garden } = village(7);
    const { world } = garden;
    const terrain = world.getResource(TerrainResource);
    let refused = false;
    for (let y = 0; y < WORLD_CONFIG.height; y += 40) {
      for (let x = 0; x < WORLD_CONFIG.width; x += 40) {
        if (shapeLand(world, x, y, 32, 'land').refused === 'last-water') refused = true;
      }
    }
    const water = terrain.cells.reduce((sum, cell) => sum + (cell === WATER ? 1 : 0), 0);
    expect(refused).toBe(true);
    expect(water / terrain.cells.length).toBeGreaterThan(0.025);
  });

  it('a vida brota, mas não entope o mundo', () => {
    const { garden, x, y } = village(1337);
    const { world } = garden;
    const props = world.getResource(PropsResource);
    const before = props.length;
    const trees = world.getResource(SceneryResource).length;
    for (let i = 0; i < 60; i++) bringLife(world, x, y, 34);
    expect(props.length).toBeGreaterThan(before + 60);
    for (let i = 0; i < 2000; i++) bringLife(world, x, y, 34);
    expect(props.length).toBeLessThanOrEqual(3200);
    expect(world.getResource(SceneryResource).length - trees).toBeLessThan(4);
  });
});

describe('o que elas pensam disso', () => {
  it('milagre repetido deixa de ser milagre', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    const gains: number[] = [];
    for (let i = 0; i < 6; i++) {
      const before = aweOf(world, id);
      castSky(world, x, y);
      gains.push(aweOf(world, id) - before);
      faithOf(world, id).quiet.fill(0);
    }
    expect(gains[0]!).toBeGreaterThan(0.12);
    expect(gains[5]!).toBeLessThan(gains[0]! * 0.35);
    expect(faithOf(world, id).seen[POWER.sky - TOOL_COUNT]).toBe(6);
  });

  it('quem nunca viu nada não ganha ficha só de ser olhada', () => {
    const { garden, ids } = village(1337);
    expect(aweOf(garden.world, ids[0]!)).toBe(0);
    run(garden, 2);
    expect(garden.world.store(Faith).has(ids[0]!)).toBe(false);
  });

  it('raio perto apavora; raio em cima machuca, e ela sabe quem foi', () => {
    const { garden, ids } = village(1337);
    const { world } = garden;
    const [hit, near] = [ids[0]!, ids[1]!];
    const spot = world.store(Transform).get(hit)!;
    const other = world.store(Transform).get(near)!;
    other.x = other.prevX = spot.x + 60;
    other.y = other.prevY = spot.y;
    const before = world.store(Memory).get(hit)!.valenceOf(subjects.player());
    castBolt(world, spot.x, spot.y);
    run(garden, FIXED_DT);
    expect(world.store(Emotions).get(hit)!.pain).toBeGreaterThan(0.5);
    expect(world.store(Needs).get(hit)!.health).toBeGreaterThan(0);
    expect(world.store(Memory).get(hit)!.valenceOf(subjects.player())).toBeLessThan(before - 0.3);
    expect(world.store(Mind).get(near)!.intent).toBe('flee');
    expect(world.store(Emotions).get(near)!.fear).toBeGreaterThan(0.2);
  });

  it('a bênção cura uma vez, e a gratidão é do tamanho do que doía', () => {
    const { garden, ids } = village(1337);
    const { world } = garden;
    const [hurt, well] = [ids[0]!, ids[1]!];
    world.store(Needs).get(hurt)!.health = 0.1;
    world.store(Emotions).get(hurt)!.pain = 0.9;
    expect(bless(world, hurt)).toBe('healed');
    expect(bless(world, hurt)).toBe('resting');
    expect(bless(world, well)).toBe('healed');
    expect(world.store(Emotions).get(hurt)!.pain).toBe(0);
    const love = (id: number): number => world.store(Memory).get(id)!.valenceOf(subjects.player());
    expect(love(hurt)).toBeGreaterThan(love(well));
    // E no ovo, apressa.
    let egg = -1;
    world.store(Transform).forEach((_t, id) => {
      if (egg < 0 && isEgg(world, id)) egg = id;
    });
    expect(egg).toBeGreaterThanOrEqual(0);
    expect(bless(world, egg)).toBe('egg');
    hatchNow(world, egg);
  });
});

describe('mandar, e ser obedecido ou não', () => {
  it('quem está com fome recusa andar, mas aceita comer', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    loves(world, id);
    world.store(Needs).get(id)!.hunger = 0.9;
    expect(reluctance(world, id, ORDER.move)).toBe('hunger');
    expect(issueOrder(world, id, ORDER.move, x, y)).toBe('refused');
    expect(reluctance(world, id, ORDER.eat)).toBeNull();
  });

  it('a de gênio ruim que não te conhece não está a fim; a que te ama vai', () => {
    const { garden, ids } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    const traits = world.store(Personality).get(id)!;
    traits.aggression = 1;
    traits.kindness = 0;
    world.store(Habits).get(id)!.whim = 0;
    expect(reluctance(world, id, ORDER.come)).toBe('stubborn');
    loves(world, id);
    expect(reluctance(world, id, ORDER.come)).toBeNull();
  });

  it('e há o outro jeito de ser obedecido: pelo espanto', () => {
    const { garden, ids } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    loves(world, id, -1);
    expect(reluctance(world, id, ORDER.move)).toBe('distrust');
    faithOf(world, id).awe = 0.95;
    expect(reluctance(world, id, ORDER.move)).toBeNull();
  });

  it('manda buscar, e ela traz até a sua mão', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    loves(world, id);
    const stick = spawnTrinket(world, 'stick', x + 50, y + 10);
    expect(issueOrder(world, id, ORDER.bring, x - 50, y, stick)).toBe('accepted');
    let carried = false;
    run(garden, 30, () => {
      if (world.store(Item).get(stick)?.carriedBy === id) carried = true;
    });
    expect(carried, 'nem pegou').toBe(true);
    const spot = world.store(Transform).get(stick)!;
    expect(Math.hypot(spot.x - (x - 50), spot.y - y)).toBeLessThan(40);
    expect(world.store(Order).has(id)).toBe(false);
  });

  it('elogio e bronca mudam o gosto pelo que ela está fazendo', () => {
    const { garden, ids } = village(1337);
    const { world } = garden;
    const id = ids[0]!;
    loves(world, id);
    const mind = world.store(Mind).get(id)!;
    mind.intent = 'play';
    const first = judge(world, id, 1)!;
    expect(first.text).toBe('brincar');
    expect(first.value).toBeGreaterThan(0.55);
    judge(world, id, -1);
    judge(world, id, -1);
    expect(judge(world, id, -1)!.value).toBeLessThan(0.4);
  });

  it('a voz só alcança quem a entende', () => {
    const { garden, ids, x, y } = village(1337);
    const { world } = garden;
    const [scholar, other] = [ids[0]!, ids[1]!];
    loves(world, scholar, 0.1);
    world.store(Words).get(scholar)!.hear(WORD.home, 1);
    world.store(Words).get(scholar)!.hear(WORD.sleep, 1);
    const heard = speakFromAbove(world, MEANING.sleep, x, y, 200);
    expect(heard.find((one) => one.id === scholar)!.reply).toBe('accepted');
    expect(heard.find((one) => one.id === other)!.reply).toBe('puzzled');
    expect(world.store(Order).get(scholar)!.kind).toBe(ORDER.sleep);
  });

  it('o número de poderes e o de lembranças é o mesmo', () => {
    const { garden, ids } = village(1337);
    expect(faithOf(garden.world, ids[0]!).seen).toHaveLength(POWER_COUNT);
  });
});
