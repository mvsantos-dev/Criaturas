import { describe, expect, it } from 'vitest';
import { BIOME, MACHINE, MACHINES, WORD } from '@core';
import { Transform } from '@engine';
import { Creature, Egg, Emotions, Mind, Needs, Words } from '@creatures';
import { BiomeResource, Item, TerrainResource, biomeIn, isWaterAt } from '@world';
import {
  Machine,
  MomentsResource,
  ORDER,
  RegionsResource,
  Visit,
  chronicle,
  isOpen,
  issueOrder,
  misty,
  placeEgg,
  placeMachine,
  pressMachine,
  hatchNow,
  forEachEgg,
  putAway,
  spawnCreatures,
} from '@simulation';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

const DT = 1 / 20;

function run(garden: Garden, seconds: number, until?: () => boolean): boolean {
  for (let i = 0; i < seconds * 20; i++) {
    garden.scheduler.update(garden.world, DT);
    garden.world.tick += 1;
    if (until?.()) return true;
  }
  return false;
}

/** Um jardim com o ovo já aberto e tudo à vista: o que se testa é a máquina. */
function open(seed = 5): Garden & { id: number } {
  const garden = createGarden(seed);
  const { world } = garden;
  forEachEgg(world, (id) => hatchNow(world, id));
  run(garden, 5);
  const regions = world.getResource(RegionsResource);
  regions.lifted.fill(1);
  for (const one of MACHINES) if (!regions.open.includes(one)) regions.open.push(one);
  let id = -1;
  world.store(Creature).forEach((_tag, one) => (id = one));
  return { ...garden, id };
}

/** Um lugar seco perto dela. */
function dryNear(garden: Garden & { id: number }, far = 60): { x: number; y: number } {
  const { world, id } = garden;
  const here = world.store(Transform).get(id)!;
  const terrain = world.getResource(TerrainResource);
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const x = here.x + Math.cos(angle) * far;
    const y = here.y + Math.sin(angle) * far;
    if (!isWaterAt(terrain, x, y) && !isWaterAt(terrain, x + 16, y + 16)) return { x, y };
  }
  throw new Error('sem chão seco');
}

function content(garden: Garden & { id: number }): void {
  const needs = garden.world.store(Needs).get(garden.id)!;
  needs.hunger = 0.1;
  needs.thirst = 0.1;
  needs.energy = 0.9;
  needs.play = 0.1;
}

function placeOf(garden: Garden, biome: number): { x: number; y: number } {
  const { world } = garden;
  const terrain = world.getResource(TerrainResource);
  for (let y = 60; y < 1240; y += 20) {
    for (let x = 60; x < 1240; x += 20) {
      // Bem para dentro: na beirada, dois passos já são outro lugar.
      const deep = [-50, 0, 50].every((dx) =>
        [-50, 0, 50].every((dy) => biomeIn(world, x + dx, y + dy) === biome),
      );
      if (deep && !isWaterAt(terrain, x, y)) return { x, y };
    }
  }
  throw new Error('sem esse lugar');
}

describe('A NÉVOA', () => {
  it('um jardim novo só tem o campo à vista, e a caixa vazia', () => {
    const garden = createGarden(5);
    run(garden, 1);
    const { lifted, open: arrived } = garden.world.getResource(RegionsResource);
    expect(lifted[BIOME.meadow]).toBe(1);
    expect(lifted.filter((one) => one === 0)).toHaveLength(4);
    expect(arrived).toHaveLength(0);
    const far = placeOf(garden, BIOME.forest);
    expect(misty(garden.world, far.x, far.y)).toBe(true);
    expect(placeMachine(garden.world, MACHINE.swing, 650, 650)).toBe('locked');
  });

  it('quem abre um lugar é quem passa tempo lá, e ele deixa a máquina dele', () => {
    const garden = createGarden(5);
    const { world } = garden;
    forEachEgg(world, (id) => hatchNow(world, id));
    run(garden, 5);
    let id = -1;
    world.store(Creature).forEach((_tag, one) => (id = one));
    const spot = placeOf(garden, BIOME.forest);
    const opened = (): boolean => world.getResource(RegionsResource).lifted[BIOME.forest]! >= 1;
    let half = 0;
    const posters: string[] = [];
    for (let i = 0; i < 120 && !opened(); i++) {
      Object.assign(world.store(Transform).get(id)!, spot, { prevX: spot.x, prevY: spot.y });
      content({ ...garden, id });
      run(garden, 1);
      posters.push(...world.getResource(MomentsResource).map((one) => one.title));
      world.getResource(MomentsResource).length = 0;
      if (i === 30) half = world.getResource(RegionsResource).lifted[BIOME.forest]!;
    }
    expect(half).toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.8);
    expect(opened()).toBe(true);
    expect(isOpen(world, MACHINE.swing)).toBe(true);
    expect(isOpen(world, MACHINE.door)).toBe(false);
    expect(posters.some((title) => title.includes('balanço'))).toBe(true);
    expect(misty(world, spot.x, spot.y)).toBe(false);
  }, 60_000);

  it('a primeira palavra traz a vitrola; tudo aberto traz o portal', () => {
    const garden = createGarden(5);
    const { world } = garden;
    forEachEgg(world, (id) => hatchNow(world, id));
    run(garden, 5);
    expect(isOpen(world, MACHINE.music)).toBe(false);
    world.store(Creature).forEach((_tag, id) => {
      const words = world.store(Words).get(id)!;
      for (let i = 0; i < 12; i++) words.hear(WORD.food, 0.5);
    });
    run(garden, 2);
    expect(isOpen(world, MACHINE.music)).toBe(true);
    world.getResource(RegionsResource).lifted.fill(1);
    run(garden, 2);
    expect(isOpen(world, MACHINE.door)).toBe(true);
    expect(isOpen(world, MACHINE.incubator)).toBe(false);
  });

  it('um jardim de antes disto não perde nada', () => {
    const garden = createGarden(5);
    const record = packGarden(garden.world);
    record.world.tick = 90_000;
    // O registro antigo não sabia o que era névoa.
    record.world.resources = record.world.resources.filter((one) => one.name !== 'Regions');
    const old = reopenGarden(record);
    old.world.tick = 90_000;
    run(old, 2);
    const { lifted, open: arrived } = old.world.getResource(RegionsResource);
    expect(lifted.every((one) => one === 1)).toBe(true);
    expect(arrived).toContain(MACHINE.swing);
    expect(arrived).toContain(MACHINE.door);
  });
});

describe('AS MÁQUINAS', () => {
  it('não cabe na água, nem em cima da outra, nem além da conta', () => {
    const garden = open();
    const { world } = garden;
    const spot = dryNear(garden);
    expect(placeMachine(world, MACHINE.door, spot.x, spot.y)).toBe('placed');
    expect(placeMachine(world, MACHINE.fire, spot.x + 6, spot.y)).toBe('taken');
    const terrain = world.getResource(TerrainResource);
    let wet: { x: number; y: number } | null = null;
    for (let y = 20; y < 1280 && !wet; y += 10) {
      for (let x = 20; x < 1280 && !wet; x += 10) if (isWaterAt(terrain, x, y)) wet = { x, y };
    }
    expect(placeMachine(world, MACHINE.fire, wet!.x, wet!.y)).toBe('water');
    expect(placeMachine(world, MACHINE.door, spot.x + 80, spot.y)).not.toBe('full');
    const all: number[] = [];
    world.store(Machine).forEach((_one, id) => all.push(id));
    for (const id of all) putAway(world, id);
    expect(world.store(Machine).size).toBe(0);
  });

  it('quem está entediada sobe sozinha no balanço, e o tédio passa', () => {
    const garden = open();
    const { world, id } = garden;
    content(garden);
    const spot = dryNear(garden);
    placeMachine(world, MACHINE.swing, spot.x, spot.y);
    const needs = world.store(Needs).get(id)!;
    needs.play = 0.9;
    let rode = false;
    run(garden, 60, () => {
      world.store(Machine).forEach((one) => (rode ||= one.rider === id));
      return rode;
    });
    expect(rode).toBe(true);
    const before = needs.play;
    run(garden, 12);
    expect(needs.play).toBeLessThan(before - 0.2);
    // E ninguém fica preso nele.
    run(garden, 10, () => !world.store(Visit).has(id));
    expect(world.store(Visit).has(id)).toBe(false);
  });

  it('longe do lago, o bebedouro mata a sede', () => {
    const garden = open();
    const { world, id } = garden;
    content(garden);
    const spot = dryNear(garden);
    placeMachine(world, MACHINE.fountain, spot.x, spot.y);
    const needs = world.store(Needs).get(id)!;
    needs.thirst = 0.75;
    let used = false;
    run(garden, 40, () => {
      world.store(Machine).forEach((one) => (used ||= one.uses > 0));
      return used;
    });
    expect(used).toBe(true);
    run(garden, 8);
    expect(needs.thirst).toBeLessThan(0.3);
  });

  it('a de fruta dá uma, e depois descansa', () => {
    const garden = open();
    const { world } = garden;
    const spot = dryNear(garden);
    placeMachine(world, MACHINE.fruiter, spot.x, spot.y);
    let machine = -1;
    world.store(Machine).forEach((_one, id) => (machine = id));
    const fruit = (): number => {
      let count = 0;
      world.store(Item).forEach((item) => (count += item.kind === 'fruit' ? 1 : 0));
      return count;
    };
    const before = fruit();
    expect(pressMachine(world, machine)).toBe('runs');
    expect(fruit()).toBe(before + 1);
    world.store(Machine).get(machine)!.running = 0;
    expect(pressMachine(world, machine)).toBe('empty');
    expect(fruit()).toBe(before + 1);
  });

  it('a música chama quem está perto', () => {
    const garden = open();
    const { world, id } = garden;
    content(garden);
    const here = world.store(Transform).get(id)!;
    spawnCreatures(world, 3, { sex: 'none', near: { x: here.x, y: here.y, radius: 40 } });
    const spot = dryNear(garden, 40);
    placeMachine(world, MACHINE.music, spot.x, spot.y);
    let machine = -1;
    world.store(Machine).forEach((_one, one) => (machine = one));
    world.store(Creature).forEach((_tag, one) => {
      Object.assign(world.store(Needs).get(one)!, { hunger: 0.1, thirst: 0.1, energy: 0.9 });
      world.store(Emotions).get(one)!.fear = 0;
    });
    let most = 0;
    pressMachine(world, machine);
    run(garden, 17, () => {
      most = Math.max(most, world.store(Visit).size);
      return false;
    });
    expect(most).toBeGreaterThanOrEqual(2);
    run(garden, 20);
    world.store(Visit).forEach((visit) => expect(visit.using).toBeLessThan(18));
  });

  it('a chocadeira dobra o passo do ovo', () => {
    const time = (nursed: boolean): number => {
      const garden = open();
      const { world } = garden;
      const spot = dryNear(garden);
      placeEgg(world, spot.x, spot.y);
      if (nursed) placeMachine(world, MACHINE.incubator, spot.x + 20, spot.y);
      run(garden, 10);
      let most = 0;
      world.store(Egg).forEach((egg) => (most = Math.max(most, egg.time)));
      return most;
    };
    const cold = time(false);
    const warm = time(true);
    expect(cold).toBeGreaterThan(8);
    expect(warm).toBeGreaterThan(cold * 1.8);
  });

  it('quem entra num portal sai no outro', () => {
    const garden = open();
    const { world, id } = garden;
    content(garden);
    const spot = dryNear(garden, 50);
    const there = placeOf(garden, BIOME.desert);
    expect(placeMachine(world, MACHINE.door, spot.x, spot.y)).toBe('placed');
    expect(placeMachine(world, MACHINE.door, there.x, there.y)).toBe('placed');
    let near = -1;
    world.store(Machine).forEach((_one, one) => {
      const at = world.store(Transform).get(one)!;
      if (Math.hypot(at.x - spot.x, at.y - spot.y) < 1) near = one;
    });
    expect(issueOrder(world, id, ORDER.use, spot.x, spot.y, near)).toBe('accepted');
    const arrived = run(garden, 25, () => {
      const at = world.store(Transform).get(id)!;
      return Math.hypot(at.x - there.x, at.y - there.y) < 60;
    });
    expect(arrived).toBe(true);
    expect(world.store(Mind).get(id)).toBeDefined();
  });

  it('o que está de pé no jardim continua de pé depois de guardar', () => {
    const garden = open();
    const spot = dryNear(garden);
    placeMachine(garden.world, MACHINE.fire, spot.x, spot.y);
    garden.world.store(Machine).forEach((one) => (one.held = true));
    chronicle(garden.world, 'teste', 'teste');
    const again = reopenGarden(structuredClone(packGarden(garden.world)));
    let kept: Machine | null = null;
    again.world.store(Machine).forEach((one) => (kept = one));
    expect(kept).toMatchObject({ kind: MACHINE.fire, held: false });
    expect(again.world.getResource(RegionsResource).open).toContain(MACHINE.fire);
    expect(again.world.hasResource(BiomeResource)).toBe(true);
  });
});
