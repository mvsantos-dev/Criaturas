import { describe, expect, it } from 'vitest';
import { POSE, TIE_ART, WORD, subjects } from '@core';
import { Transform } from '@engine';
import {
  Behavior,
  Bio,
  Creature,
  Emotions,
  Memory,
  Mind,
  Needs,
  Personality,
  Words,
  spawnCreature,
} from '@creatures';
import { TerrainResource, isWaterAt } from '@world';
import {
  Company,
  RegionsResource,
  Ties,
  Trasgo,
  readMarks,
  readTies,
  readWeb,
  spawnTrasgo,
  tieWith,
  tiesOf,
} from '@simulation';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

function step({ world, scheduler }: Garden, seconds: number, each?: () => boolean | void): boolean {
  for (let i = 0; i < seconds * 20; i++) {
    scheduler.update(world, 1 / 20);
    world.tick += 1;
    if (each?.()) return true;
  }
  return false;
}

function dry(garden: Garden): { x: number; y: number } {
  const terrain = garden.world.getResource(TerrainResource);
  for (let r = 60; r < 360; r += 12) {
    for (let turn = 0; turn < 6.2; turn += 0.4) {
      const x = 650 + Math.cos(turn) * r;
      const y = 650 + Math.sin(turn) * r;
      let ok = true;
      for (let a = 0; a < 6.2 && ok; a += 0.4) {
        for (let d = 0; d <= 70; d += 14) {
          if (isWaterAt(terrain, x + Math.cos(a) * d, y + Math.sin(a) * d)) ok = false;
        }
      }
      if (ok) return { x, y };
    }
  }
  throw new Error('nenhum lugar seco');
}

function scene(ages: number[] = [0.35, 0.35]) {
  const garden = createGarden(5);
  const { world } = garden;
  world.getResource(RegionsResource).lifted.fill(1);
  step(garden, 0.1);
  const at = dry(garden);
  const ids = ages.map((ageFraction, i) =>
    spawnCreature(world, at.x + i * 24, at.y, { ageFraction, sex: 'none' }),
  );
  step(garden, 0.1);
  const calm = (): void => {
    for (const id of ids) {
      const needs = world.store(Needs).get(id);
      if (needs) Object.assign(needs, { hunger: 0.1, thirst: 0.1, energy: 0.9, play: 0.3 });
      const mind = world.store(Mind).get(id);
      if (mind && (mind.intent === 'seekFood' || mind.intent === 'sleep')) mind.intent = 'wander';
    }
  };
  const feel = (a: number, b: number, value: number): void => {
    const memory = world.store(Memory).get(a)!;
    memory.forget(subjects.creature(b));
    memory.record(subjects.creature(b), Math.sign(value), Math.abs(value));
  };
  return { garden, world, ids, calm, feel, at };
}

describe('OS LAÇOS', () => {
  it('amizade precisa das duas: uma só gostando não é amizade', () => {
    const { garden, world, ids, calm, feel } = scene();
    const [a, b] = ids as [number, number];
    feel(a, b, 0.9);
    feel(b, a, 0.05);
    step(garden, 1, calm);
    expect(tieWith(world, a, b)?.stage ?? 0).toBe(0);
    feel(b, a, 0.6);
    expect(
      step(garden, 6, () => {
        calm();
        return (tieWith(world, a, b)?.stage ?? 0) >= 1;
      }),
    ).toBe(true);
    // O laço é um só, e as duas o guardam — e o escrevem.
    expect(tieWith(world, b, a)!.stage).toBeGreaterThanOrEqual(1);
    for (const id of [a, b]) {
      const said = world
        .store(Memory)
        .get(id)!
        .episodes.map((episode) => episode.text);
      expect(said.some((text) => text.includes('somos amigas'))).toBe(true);
    }
    expect(readMarks(world, a)).toEqual([{ id: b, mark: expect.stringMatching(/friend|best/) }]);
  });

  it('a melhor amiga é uma só', () => {
    const { garden, world, ids, calm, feel } = scene([0.35, 0.35, 0.35, 0.35]);
    const each = (): void => {
      calm();
      for (const a of ids)
        for (const b of ids) if (a !== b) feel(a, b, 0.75 + ((a + b) % 5) * 0.04);
    };
    step(garden, 20, each);
    let friends = 0;
    for (const id of ids) {
      const list = tiesOf(world, id).list;
      expect(list.filter((tie) => tie.stage === 2).length).toBeLessThanOrEqual(1);
      friends += list.filter((tie) => tie.stage >= 1).length;
    }
    expect(friends).toBeGreaterThan(6);
  });

  it('rivais se encaram, uma desvia, e ninguém se machuca', () => {
    const { garden, world, ids, calm, feel } = scene();
    const [a, b] = ids as [number, number];
    Object.assign(world.store(Personality).get(a)!, { bravery: 1, aggression: 0.9 });
    Object.assign(world.store(Personality).get(b)!, { bravery: 0.1, aggression: 0.2 });
    feel(a, b, -0.5);
    feel(b, a, -0.5);
    const health = [a, b].map((id) => world.store(Needs).get(id)!.health);
    let stared = false;
    const met = step(garden, 60, () => {
      calm();
      if (world.store(Company).get(a)?.scene === 'duel') {
        stared ||= world.store(Behavior).get(a)!.pose === POSE.brave;
      }
      return (tieWith(world, a, b)?.duels ?? 0) > 0;
    });
    expect(met).toBe(true);
    expect(stared).toBe(true);
    expect(tieWith(world, b, a)!.duels).toBe(1);
    expect(tieWith(world, a, b)!.wins).toBe(1);
    expect(world.store(Mind).get(b)!.intent).toBe('flee');
    [a, b].forEach((id, i) => {
      expect(world.store(Needs).get(id)!.health).toBeGreaterThanOrEqual(health[i]! - 0.02);
    });
    expect(readMarks(world, a)[0]?.mark).toBe('rival');
  });

  it('e fazem as pazes quando o tempo e a boa vontade passam', () => {
    const { garden, world, ids, calm, feel } = scene();
    const [a, b] = ids as [number, number];
    feel(a, b, -0.5);
    feel(b, a, -0.5);
    step(garden, 5, calm);
    expect(tieWith(world, a, b)!.stage).toBe(-1);
    feel(a, b, 0.1);
    feel(b, a, 0.1);
    step(garden, 5, () => {
      calm();
      feel(a, b, 0.1);
      feel(b, a, 0.1);
    });
    expect(tieWith(world, a, b)!.stage).toBe(0);
    const said = world
      .store(Memory)
      .get(b)!
      .episodes.map((episode) => episode.text);
    expect(said.some((text) => text.includes('fizemos as pazes'))).toBe(true);
  });

  it('a pequena imita a grande, gesto por gesto, e aprende com isso', () => {
    const { garden, world, ids, calm, feel } = scene([0.5, 0.03]);
    const [big, small] = ids as [number, number];
    world.store(Words).get(big)!.hear(WORD.water, 1);
    world.store(Words).get(small)!.hear(WORD.water, 0.3);
    feel(small, big, 0.8);
    feel(big, small, 0.5);
    const same = new Set<number>();
    const learned = step(garden, 150, () => {
      calm();
      const spots = [big, small].map((id) => world.store(Transform).get(id)!);
      if (Math.hypot(spots[0]!.x - spots[1]!.x, spots[0]!.y - spots[1]!.y) > 90) {
        Object.assign(spots[1]!, { x: spots[0]!.x + 30, y: spots[0]!.y });
      }
      if (world.store(Company).get(small)?.scene === 'mimic') {
        const [theirs, mine] = [big, small].map((id) => world.store(Behavior).get(id)!.pose);
        if (mine && mine === theirs) same.add(mine);
      }
      // Ouvindo a outra falar ela também aprende: o que conta aqui é o que veio de imitar.
      return tiesOf(world, small).learned > 0;
    });
    expect(tiesOf(world, small).idol).toBe(big);
    expect(learned).toBe(true);
    expect(world.store(Words).get(small)!.knows(WORD.water)).toBe(true);
    expect(same.size).toBeGreaterThanOrEqual(2);
    expect(readTies(world, big).fans.map((one) => one.entity)).toContain(small);
    expect(readMarks(world, small)).toContainEqual({ id: big, mark: 'idol' });
  }, 20_000);

  it('quem gosta da vítima se põe na frente do trasgo', () => {
    const { garden, world, ids, calm, feel, at } = scene([0.35, 0.35]);
    const [prey, friend] = ids as [number, number];
    Object.assign(world.store(Personality).get(prey)!, { bravery: 0.1, aggression: 0.1 });
    Object.assign(world.store(Personality).get(friend)!, { bravery: 0.7, aggression: 0.1 });
    feel(friend, prey, 0.9);
    feel(prey, friend, 0.5);
    const rogue = spawnTrasgo(world, at.x - 30, at.y);
    const one = world.store(Trasgo).get(rogue)!;
    one.habits[1] = 1;
    const hit = step(garden, 60, () => {
      calm();
      Object.assign(one, { bored: 1, hunger: 0.1, tired: 0, last: friend });
      Object.assign(world.store(Transform).get(friend)!, {
        x: world.store(Transform).get(prey)!.x + 40,
        y: world.store(Transform).get(prey)!.y,
      });
      return one.blows > 0;
    });
    expect(hit).toBe(true);
    expect(one.doing).toBe('cower');
    const said = world
      .store(Memory)
      .get(prey)!
      .episodes.map((episode) => episode.text);
    expect(said.some((text) => text.includes('se pôs na frente'))).toBe(true);
  });

  it('quem morreu não deixa o seu lugar no coração para quem nascer com o número dela', () => {
    const { garden, world, ids, calm, feel, at } = scene([0.35, 0.35]);
    const [a, b] = ids as [number, number];
    feel(a, b, 0.9);
    feel(b, a, 0.9);
    step(garden, 3, calm);
    expect(readTies(world, a).list).toHaveLength(1);
    const bio = world.store(Bio).get(b)!;
    bio.age = bio.lifespan + 60;
    step(garden, 40, () => !world.store(Creature).has(b));
    expect(world.store(Creature).has(b)).toBe(false);
    step(garden, 0.2);
    // Vai nascendo gente até alguém receber o mesmo número.
    let heir = -1;
    for (let i = 0; i < 40 && heir !== b; i++) {
      heir = spawnCreature(world, at.x + 40, at.y + 20, { ageFraction: 0.3, sex: 'none' });
    }
    expect(heir).toBe(b);
    expect(world.store(Memory).get(a)!.valenceOf(subjects.creature(b))).toBe(0);
    step(garden, 3);
    expect(tieWith(world, a, b)?.stage ?? 0).toBe(0);
  });

  it('a teia diz quem é de quem, e o jardim guardado a guarda igual', () => {
    const { garden, world, ids, calm, feel } = scene([0.35, 0.35, 0.35]);
    const [a, b, c] = ids as [number, number, number];
    feel(a, b, 0.6);
    feel(b, a, 0.6);
    feel(a, c, -0.5);
    feel(c, a, -0.5);
    step(garden, 4, calm);
    const web = readWeb(world);
    expect(web.nodes).toHaveLength(3);
    expect(web.links.find((link) => link.kind === 'rival')).toMatchObject({ a, b: c });
    expect(web.links.some((link) => link.kind === 'friend' || link.kind === 'best')).toBe(true);

    const record = structuredClone(packGarden(world));
    const again = reopenGarden(structuredClone(record));
    step(garden, 15);
    step(again, 15);
    expect(again.world.store(Ties).get(a)).toEqual(world.store(Ties).get(a));
    expect(again.world.store(Emotions).get(a)).toEqual(world.store(Emotions).get(a));

    record.world.stores = record.world.stores.filter(({ name }) => name !== 'Ties');
    const old = reopenGarden(record);
    step(old, 4);
    expect(old.world.store(Ties).get(a)?.list.length).toBeGreaterThan(0);
  });

  it('cada sinal é um desenho de 9 por 9, e nenhum se parece com o outro', () => {
    const seen = new Set<string>();
    for (const rows of Object.values(TIE_ART)) {
      expect(rows).toHaveLength(9);
      for (const row of rows) expect(row).toHaveLength(9);
      seen.add(rows.join());
    }
    expect(seen.size).toBe(5);
  });
});
