import { describe, expect, it } from 'vitest';
import { Transform } from '@engine';
import { Bio, Creature, Needs } from '@creatures';
import { RegistryResource, livedAlone, noteBefore, readNews, spawnCreatures } from '@simulation';
import { liveAlone } from './absence';
import { createGarden, type Garden } from './garden';

function village(seed = 3): Garden {
  const garden = createGarden(seed);
  spawnCreatures(garden.world, 6, {
    sex: 'none',
    ageFraction: 0.12,
    near: { x: 650, y: 650, radius: 90 },
  });
  for (let i = 0; i < 40; i++) {
    garden.scheduler.update(garden.world, 1 / 20);
    garden.world.tick += 1;
  }
  return garden;
}

describe('ENQUANTO VOCÊ ESTEVE FORA', () => {
  it('uma página recarregada não é uma ausência, e um mês não é um mês', () => {
    expect(livedAlone(20)).toBe(0);
    expect(livedAlone(4 * 60)).toBe(0);
    expect(livedAlone(12 * 60)).toBe(120);
    expect(livedAlone(8 * 3600)).toBe(420);
    expect(livedAlone(30 * 86400)).toBe(420);
  });

  it('o jardim vive, em fatias, e conta o que aconteceu', () => {
    const garden = village();
    const { world } = garden;
    const born = world.tick;
    const life = liveAlone(garden, 200);
    let slices = 0;
    while (life.advance(6) < 1) slices += 1;
    expect(slices).toBeGreaterThan(1);
    expect(world.tick - born).toBe(4000);
    expect(life.lived).toBeCloseTo(200);
    const news = life.news();
    expect(news.length).toBeGreaterThan(1);
    expect(news.length).toBeLessThanOrEqual(10);
    for (const one of news) expect(one.text.length).toBeGreaterThan(6);
    // Quem aparece ainda está aqui: dá para ir até lá.
    for (const one of news) if (one.who) expect(world.store(Creature).has(one.who.id)).toBe(true);
  }, 60_000);

  it('na sua ausência ninguém morre, nem de fome, nem de velhice', () => {
    const garden = village(9);
    const { world } = garden;
    const all: number[] = [];
    world.store(Creature).forEach((_tag, id) => all.push(id));
    const [starving, old] = all as [number, number];
    Object.assign(world.store(Needs).get(starving)!, { hunger: 1, thirst: 1, health: 0.05 });
    // Longe de tudo, sem o que comer.
    Object.assign(world.store(Transform).get(starving)!, { x: 20, y: 20, prevX: 20, prevY: 20 });
    const bio = world.store(Bio).get(old)!;
    bio.age = bio.lifespan * 0.98;
    const life = liveAlone(garden, 300);
    life.advance(Infinity);
    for (const id of all) expect(world.store(Creature).has(id)).toBe(true);
    let dead = 0;
    for (const one of world.getResource(RegistryResource).people.values()) {
      if (one.died !== null) dead += 1;
    }
    expect(dead).toBe(0);
    // E a velhice não foi cancelada: só esperou.
    let gone = false;
    for (let i = 0; i < 20 * 60 && !gone; i++) {
      garden.scheduler.update(world, 1 / 20);
      world.tick += 1;
      gone = !world.store(Creature).has(old);
    }
    expect(gone).toBe(true);
  }, 60_000);

  it('num dia em que nada aconteceu, não inventa', () => {
    const { world } = village();
    world.store(Needs).forEach((needs) => (needs.hunger = 0.1));
    expect(readNews(world, noteBefore(world))).toEqual([]);
  });
});
