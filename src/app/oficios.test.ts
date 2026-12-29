import { describe, expect, it } from 'vitest';
import { POSE, subjects } from '@core';
import { Transform } from '@engine';
import {
  Behavior,
  Bond,
  Creature,
  Emotions,
  Memory,
  Mind,
  Needs,
  Nest,
  Personality,
} from '@creatures';
import {
  DayNightResource,
  Item,
  SceneryResource,
  TerrainResource,
  isWaterAt,
  spawnFruit,
  spawnGift,
  spawnTrinket,
  VARIANT,
} from '@world';
import {
  CRAFT,
  Crafts,
  ChronicleResource,
  KNOWS,
  ROUTINE,
  Plan,
  WatchedResource,
  craftsOf,
  judge,
  knows,
  knowOf,
  readCrafts,
  showHow,
  spawnCreatures,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/**
 * OS OFÍCIOS.
 *
 * O que se cobra é a cadeia inteira: a coisa no chão, a curiosidade, o entendimento,
 * o uso, e alguém que estava olhando. Um elo solto e o graveto volta a ser graveto.
 */
function setting(count = 1, seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const terrain = world.getResource(TerrainResource);
  // Uma árvore com chão seco em volta: é ali que tudo acontece.
  const tree = world.getResource(SceneryResource).find((piece) => {
    if (piece.kind !== 'tree' || piece.x < 260 || piece.y < 260) return false;
    if (piece.x > 1040 || piece.y > 1040) return false;
    for (let a = 0; a < 8; a++) {
      const turn = (a / 8) * Math.PI * 2;
      if (isWaterAt(terrain, piece.x + Math.cos(turn) * 90, piece.y + Math.sin(turn) * 90)) {
        return false;
      }
    }
    return true;
  })!;
  const at = { x: tree.x + 60, y: tree.y + 30 };
  spawnCreatures(world, count, { sex: 'none', ageFraction: 0.4, near: { ...at, radius: 12 } });
  const ids: number[] = [];
  world.store(Creature).forEach((_tag, one) => ids.push(one));
  const sweep = (): void => world.store(Item).forEach((_item, one) => world.destroyEntity(one));
  sweep();
  for (const id of ids) {
    Object.assign(world.store(Needs).get(id)!, { hunger: 0.1, thirst: 0.05, energy: 1, play: 0 });
    Object.assign(world.store(Emotions).get(id)!, { fear: 0, pain: 0, loneliness: 0, stress: 0 });
  }
  const live = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      if (until?.()) return true;
    }
    return false;
  };
  const spot = (id: number) => world.store(Transform).get(id)!;
  const routine = (id: number): number => world.store(Plan).get(id)?.routine ?? 0;
  const book = (): string[] => world.getResource(ChronicleResource).entries.map((one) => one.text);
  return { garden, world, tree, ids, id: ids[0]!, live, spot, routine, sweep, book };
}

describe('os ofícios', () => {
  it('uma curiosa revira o graveto e entende para que ele serve', () => {
    const { world, id, live, spot, routine, book } = setting();
    world.store(Personality).get(id)!.curiosity = 0.95;
    spawnTrinket(world, 'stick', spot(id).x + 40, spot(id).y);
    expect(live(30, () => routine(id) === ROUTINE.examine)).toBe(true);
    // Ela para diante da coisa e olha.
    expect(live(15, () => world.store(Behavior).get(id)!.pose === POSE.examine)).toBe(true);
    expect(live(6, () => knows(world, id, CRAFT.knock))).toBe(true);
    expect(book().some((text) => text.includes('descobriu como derrubar fruta'))).toBe(true);
    // Entendido, não é mais novidade.
    expect(craftsOf(world, id).seen).toContain(VARIANT.stick);
  });

  it('quem não é curiosa fica no quase, e a ficha diz isso', () => {
    const { world, id, live, spot } = setting();
    world.store(Personality).get(id)!.curiosity = 0.3;
    world.store(Emotions).get(id)!.curiosity = 0.9;
    spawnTrinket(world, 'stick', spot(id).x + 40, spot(id).y);
    live(45, () => knowOf(world, id, CRAFT.knock) > 0);
    const [view] = readCrafts(world, id);
    expect(view!.know).toBeGreaterThan(0);
    expect(view!.know).toBeLessThan(KNOWS);
    expect(craftsOf(world, id).seen).not.toContain(VARIANT.stick);
  });

  it('com fome, quem sabe leva o graveto até a árvore e a fruta cai', () => {
    const { world, id, live, spot, tree, routine } = setting();
    craftsOf(world, id).know[CRAFT.knock] = 1;
    world.store(Needs).get(id)!.hunger = 0.6;
    spawnTrinket(world, 'stick', spot(id).x + 30, spot(id).y + 10);
    let pulled = false;
    let dropped = false;
    live(60, () => {
      if (routine(id) !== ROUTINE.knock) world.store(Mind).get(id)!.commitment = 0;
      pulled ||= world.store(Behavior).get(id)!.pose === POSE.pull;
      world.store(Item).forEach((item, one) => {
        const fruit = world.store(Transform).get(one)!;
        if (item.kind === 'fruit' && Math.hypot(fruit.x - tree.x, fruit.y - tree.y) < 30) {
          dropped ||= pulled;
        }
      });
      return dropped;
    });
    expect(pulled).toBe(true);
    expect(dropped).toBe(true);
    const { episodes } = world.store(Memory).get(id)!;
    expect(episodes.some((one) => one.text === 'Derrubei uma fruta com o graveto')).toBe(true);
  });

  it('aprende-se olhando: a outra, e você', () => {
    const { world, ids, spot, book } = setting(2);
    const [maker, other] = ids as [number, number];
    for (let i = 0; i < 6; i++) {
      showHow(world, CRAFT.knock, spot(maker).x, spot(maker).y, maker);
    }
    expect(knows(world, other, CRAFT.knock)).toBe(true);
    // Quem fez não aprende consigo mesma: praticar é outra conta.
    expect(knowOf(world, maker, CRAFT.knock)).toBe(0);
    for (let i = 0; i < 6; i++) showHow(world, CRAFT.plant, spot(maker).x, spot(maker).y, -1);
    expect(knows(world, maker, CRAFT.plant)).toBe(true);
    expect(book().some((text) => text.endsWith('plantar uma semente olhando você'))).toBe(true);
  });

  it('longe demais, não viu', () => {
    const { world, id, spot } = setting();
    showHow(world, CRAFT.plant, spot(id).x + 400, spot(id).y, -1);
    expect(knowOf(world, id, CRAFT.plant)).toBe(0);
  });

  it('quem sabe planta, e o jardim ganha uma árvore que ninguém mandou plantar', () => {
    const { world, id, live, spot, book } = setting();
    craftsOf(world, id).know[CRAFT.plant] = 1;
    world.store(Personality).get(id)!.kindness = 0.9;
    const scenery = world.getResource(SceneryResource);
    const before = scenery.length;
    const seed = spawnTrinket(world, 'seed', spot(id).x + 30, spot(id).y);
    craftsOf(world, id).seen.push(VARIANT.seed);
    expect(live(90, () => scenery.length > before)).toBe(true);
    expect(world.store(Item).has(seed)).toBe(false);
    const sapling = scenery[scenery.length - 1]!;
    expect(sapling.kind).toBe('tree');
    expect(sapling.growth).toBeLessThan(0.2);
    expect(book().some((text) => text.includes('plantou uma árvore'))).toBe(true);
  });

  it('ao entardecer, quem já passou fome de noite leva uma fruta para casa', () => {
    const { world, id, live, spot, sweep, tree } = setting();
    craftsOf(world, id).know[CRAFT.stash] = 1;
    const here = spot(id);
    const home = { x: tree.x - 60, y: tree.y + 40 };
    Object.assign(world.store(Nest).get(id) ?? {}, home);
    if (!world.store(Nest).get(id)) world.store(Nest).set(id, { ...home, attachment: 1 } as never);
    sweep();
    const fruit = spawnFruit(world, here.x + 20, here.y, { toxic: false, variant: 0 });
    let kept = false;
    live(60, () => {
      world.getResource(DayNightResource).time = 0.6;
      Object.assign(world.store(Nest).get(id)!, home);
      world.store(Needs).get(id)!.hunger = 0.1;
      const place = world.store(Transform).get(fruit);
      kept =
        !!place &&
        world.store(Item).get(fruit)!.carriedBy < 0 &&
        Math.hypot(place.x - home.x, place.y - home.y) < 44;
      return kept;
    });
    expect(kept).toBe(true);
  });

  it('uma noite de barriga vazia ensina a guardar', () => {
    const { world, id, live } = setting();
    live(60, () => {
      world.getResource(DayNightResource).time = 0;
      world.store(Needs).get(id)!.hunger = 0.6;
      return knows(world, id, CRAFT.stash);
    });
    expect(knows(world, id, CRAFT.stash)).toBe(true);
  });

  it('o ursinho serve para abraçar, e abraçar passa', () => {
    const { world, id, live, spot, routine } = setting();
    craftsOf(world, id).know[CRAFT.cuddle] = 1;
    const bear = spawnGift(world, spot(id).x + 40, spot(id).y, VARIANT.bear);
    const nest = world.store(Nest).get(id);
    if (nest) Object.assign(nest, { x: spot(id).x + 40, y: spot(id).y });
    const feel = world.store(Emotions).get(id)!;
    expect(
      live(40, () => {
        feel.loneliness = 0.8;
        return routine(id) === ROUTINE.cuddle;
      }),
    ).toBe(true);
    expect(live(20, () => world.store(Item).get(bear)!.carriedBy === id)).toBe(true);
    feel.loneliness = 0.8;
    live(12, () => routine(id) !== ROUTINE.cuddle);
    expect(feel.loneliness).toBeLessThan(0.6);
  });

  it('dá uma coisa bonita para a amiga, e as duas se lembram', () => {
    const { world, ids, live, spot } = setting(2);
    const [giver, friend] = ids as [number, number];
    world.store(Personality).get(giver)!.kindness = 1;
    for (const [a, b] of [
      [giver, friend],
      [friend, giver],
    ] as const) {
      world.store(Memory).get(a)!.record(subjects.creature(b), 1, 0.9);
    }
    craftsOf(world, giver).seen.push(VARIANT.shell);
    craftsOf(world, friend).seen.push(VARIANT.shell);
    spawnTrinket(world, 'shell', spot(giver).x + 25, spot(giver).y);
    // Qualquer uma das duas pode ter a ideia primeiro: a amizade é dos dois lados.
    const gifted = (): number =>
      ids.find((one) =>
        world
          .store(Memory)
          .get(one)!
          .episodes.some((thing) => / me deu uma /.test(thing.text)),
      ) ?? -1;
    live(120, () => {
      for (const [a, b] of [
        [giver, friend],
        [friend, giver],
      ] as const) {
        const bond = world.store(Bond).get(a);
        if (bond) Object.assign(bond, { friend: b, friendship: 0.9 });
      }
      return gifted() >= 0;
    });
    const lucky = gifted();
    expect(lucky).toBeGreaterThanOrEqual(0);
    // Quem ganhou passa a gostar daquilo, e leva para casa em vez de devolver.
    live(0.2);
    const plan = world.store(Plan).get(lucky)!;
    expect(plan.routine).toBe(ROUTINE.keepGift);
    const { variant } = world.store(Item).get(plan.item)!;
    expect(world.store(Memory).get(lucky)!.valenceOf(subjects.thing(variant))).toBeGreaterThan(0.1);
    live(60, () => plan.routine !== ROUTINE.keepGift);
    const kept = world
      .store(Memory)
      .get(lucky)!
      .episodes.map((one) => one.text);
    expect(kept.some((text) => /^Guardei uma .* que .* me deu$/.test(text))).toBe(true);
  });

  it('um carinho logo depois do feito fala do feito; um tapa também', () => {
    const { world, id } = setting();
    const crafts = craftsOf(world, id);
    crafts.know[CRAFT.plant] = 0.6;
    Object.assign(crafts, { last: CRAFT.plant, ago: 2 });
    expect(judge(world, id, 1)?.text).toBe('plantar uma semente');
    expect(crafts.know[CRAFT.plant]).toBeGreaterThan(0.6);
    // Já foi elogiada por aquilo: o próximo carinho fala de outra coisa.
    expect(judge(world, id, 1)?.text).not.toBe('plantar uma semente');
    Object.assign(crafts, { last: CRAFT.plant, ago: 2 });
    const before = crafts.know[CRAFT.plant]!;
    judge(world, id, -1);
    expect(crafts.know[CRAFT.plant]).toBeLessThan(before);
  });

  it('previne-se: meia fome, que de manhã espera, ao entardecer não', () => {
    /** O quanto comer pesa na cabeça dela a esta hora do dia. */
    const weighs = (time: number): number => {
      const { world, id, live, spot } = setting();
      spawnFruit(world, spot(id).x + 60, spot(id).y, { toxic: false, variant: 0 });
      const watched = world.getResource(WatchedResource);
      watched.id = id;
      const needs = world.store(Needs).get(id)!;
      const set = (): boolean => {
        world.getResource(DayNightResource).time = time;
        needs.hunger = 0.42;
        return false;
      };
      set();
      live(3, set);
      return watched.options.find((one) => one.intent === 'seekFood')?.score ?? 0;
    };
    const morning = weighs(0.3);
    expect(morning).toBeGreaterThan(0);
    expect(weighs(0.72)).toBeGreaterThan(morning * 1.8);
  });

  it('o que ela sabe fica guardado, e um jardim antigo abre sem saber nada', () => {
    const { garden, world, id, live } = setting();
    craftsOf(world, id).know[CRAFT.knock] = 0.8;
    live(1);
    const reopened = reopenGarden(structuredClone(packGarden(garden.world)));
    expect(knowOf(reopened.world, id, CRAFT.knock)).toBeCloseTo(0.8, 5);
    reopened.world.store(Crafts).remove(id);
    for (let i = 0; i < 100; i++) reopened.scheduler.update(reopened.world, FIXED_DT);
    expect(knows(reopened.world, id, CRAFT.knock)).toBe(false);
  });
});
