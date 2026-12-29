import { describe, expect, it } from 'vitest';
import { POSE, subjects } from '@core';
import { Transform } from '@engine';
import { Behavior, Creature, Emotions, Memory, Needs, Personality } from '@creatures';
import {
  Item,
  NoisesResource,
  SceneryResource,
  TerrainResource,
  isWaterAt,
  type NoiseKind,
} from '@world';
import { Company, companyOf, dreadCard, spawnCreatures } from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/**
 * ENTRE ELAS.
 *
 * Duas criaturas juntas fazem cenas com papéis e com fim. O que se cobra: no pega-pega a
 * vez troca; no consolo alguém chega e a outra melhora; no tapa quem leva reage. E que
 * nada disso segura quem tem fome.
 */
function setting(count = 1, seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const terrain = world.getResource(TerrainResource);
  const scenery = world.getResource(SceneryResource);
  let at = { x: 0, y: 0 };
  find: for (let y = 320; y < 980; y += 20) {
    for (let x = 320; x < 980; x += 20) {
      let ok = !scenery.some((piece) => Math.hypot(piece.x - x, piece.y - y) < 70);
      for (let a = 0; ok && a < 12; a++) {
        const turn = (a / 12) * Math.PI * 2;
        for (const away of [30, 70, 110]) {
          if (isWaterAt(terrain, x + Math.cos(turn) * away, y + Math.sin(turn) * away)) ok = false;
        }
      }
      if (ok) {
        at = { x, y };
        break find;
      }
    }
  }
  expect(at.x).toBeGreaterThan(0);
  if (count > 0) {
    spawnCreatures(world, count, { sex: 'none', ageFraction: 0.4, near: { ...at, radius: 10 } });
  }
  const ids: number[] = [];
  world.store(Creature).forEach((_tag, one) => ids.push(one));
  world.store(Item).forEach((_item, one) => world.destroyEntity(one));
  const fresh = (): void => {
    for (const id of ids) {
      Object.assign(world.store(Needs).get(id)!, { hunger: 0.1, thirst: 0.1, energy: 1, play: 1 });
      Object.assign(world.store(Emotions).get(id)!, { fear: 0, pain: 0, stress: 0, sleepiness: 0 });
      world.store(Personality).get(id)!.playfulness = 0.9;
    }
  };
  fresh();
  const heard: Array<{ kind: NoiseKind; tick: number }> = [];
  const live = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      const noises = world.getResource(NoisesResource);
      for (const noise of noises) heard.push({ kind: noise.kind, tick: world.tick });
      noises.length = 0;
      if (until?.()) return true;
    }
    return false;
  };
  const spot = (id: number) => world.store(Transform).get(id)!;
  const pose = (id: number): number => world.store(Behavior).get(id)?.pose ?? POSE.none;
  const kinds = (): Set<NoiseKind> => new Set(heard.map((one) => one.kind));
  return { garden, world, at, ids, id: ids[0]!, live, spot, pose, heard, kinds, fresh };
}

type Garden = ReturnType<typeof setting>;

/** Põe uma cena no meio, sem esperar que as duas se reparem. */
function stage(g: Garden, scene: 'tag' | 'hug' | 'spat', a: number, b: number): void {
  const store = g.world.store(Company);
  const both = { scene, age: 0, clock: 0, turn: 0, side: 1 };
  store.set(a, { ...both, with: b, lead: true });
  store.set(b, { ...both, with: a, lead: false });
}

const like = (g: Garden, a: number, b: number, value: number): void => {
  for (let i = 0; i < 12; i++)
    g.world.store(Memory).get(a)!.record(subjects.creature(b), value, 0.5);
};

describe('entre elas', () => {
  it('no pega-pega a vez troca, e as duas guardam a brincadeira', () => {
    const g = setting(2);
    const [a, b] = g.ids as [number, number];
    stage(g, 'tag', a, b);
    const leads = new Set<number>();
    let turns = 0;
    g.live(40, () => {
      g.fresh();
      for (const id of [a, b]) {
        const mine = companyOf(g.world, id);
        if (mine?.scene !== 'tag') continue;
        if (mine.lead) leads.add(id);
        turns = Math.max(turns, mine.turn);
      }
      return g.world.store(Company).size === 0;
    });
    expect(leads.size).toBe(2);
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(g.heard.some((one) => one.kind === 'giggle')).toBe(true);
    const told = g.world.store(Memory).get(a)!.toRecord();
    expect(JSON.stringify(told)).toContain('pega-pega');
  });

  it('quem gosta dela larga tudo e abraça quem chora', () => {
    const g = setting(2, 11);
    const [a, b] = g.ids as [number, number];
    like(g, a, b, 1);
    g.world.store(Personality).get(a)!.kindness = 1;
    dreadCard(g.world, b).level = 0.5;
    const sad = g.world.store(Emotions).get(b)!;
    let seen = false;
    let hugged = false;
    const fearAt: number[] = [];
    g.live(60, () => {
      g.fresh();
      if (!seen) {
        Object.assign(sad, { fear: 0.35, happiness: 0.02, loneliness: 0.6 });
        const pose = g.world.store(Behavior).get(b)!;
        if (pose.pose === POSE.none)
          Object.assign(pose, { pose: POSE.weep, elapsed: 0, duration: 2 });
      }
      const mine = companyOf(g.world, a);
      if (mine?.scene === 'hug' && mine.lead) seen = true;
      if (g.world.store(Behavior).get(a)!.pose === POSE.hug) hugged = true;
      if (hugged) fearAt.push(sad.loneliness);
      return hugged && g.world.store(Company).size === 0;
    });
    expect(seen).toBe(true);
    expect(hugged).toBe(true);
    expect(fearAt.at(-1)!).toBeLessThan(fearAt[0]!);
    expect(g.world.store(Memory).get(b)!.valenceOf(subjects.creature(a))).toBeGreaterThan(0);
    expect(dreadCard(g.world, b).level).toBeLessThan(0.5);
  });

  it('o tapa dói em quem leva, e ela reage', () => {
    const g = setting(2, 5);
    const [a, b] = g.ids as [number, number];
    Object.assign(g.world.store(Personality).get(b)!, { aggression: 0, bravery: 0 });
    stage(g, 'spat', a, b);
    const poses = new Set<number>();
    g.live(12, () => {
      poses.add(g.world.store(Behavior).get(b)!.pose);
      return g.world.store(Company).size === 0;
    });
    expect(poses.has(POSE.slapped)).toBe(true);
    expect(poses.has(POSE.weep)).toBe(true);
    expect(g.heard.some((one) => one.kind === 'slap')).toBe(true);
    expect(g.world.store(Company).size).toBe(0);
  });

  it('com fome de verdade ela larga a brincadeira', () => {
    const g = setting(2);
    const [a, b] = g.ids as [number, number];
    stage(g, 'tag', a, b);
    g.live(1);
    expect(g.world.store(Company).size).toBe(2);
    g.world.store(Needs).get(b)!.hunger = 0.95;
    g.live(0.3);
    expect(g.world.store(Company).has(a)).toBe(false);
    expect(g.world.store(Company).has(b)).toBe(false);
  });

  it('se uma some, a outra não fica presa na cena', () => {
    const g = setting(2);
    const [a, b] = g.ids as [number, number];
    stage(g, 'hug', a, b);
    g.live(0.3);
    g.world.destroyEntity(b);
    g.live(0.5);
    expect(g.world.store(Company).has(a)).toBe(false);
  });

  it('salvar no meio do pega-pega e reabrir dá o mesmo jardim', () => {
    const g = setting(2);
    const [a, b] = g.ids as [number, number];
    stage(g, 'tag', a, b);
    g.live(2);
    const reopened = reopenGarden(structuredClone(packGarden(g.world)));
    const run = (one: typeof g.garden): string => {
      for (let i = 0; i < 400; i++) {
        one.scheduler.update(one.world, FIXED_DT);
        one.world.tick += 1;
      }
      const plain = (_key: string, value: unknown): unknown =>
        ArrayBuffer.isView(value) ? Array.from(value as Float32Array) : value;
      return JSON.stringify(packGarden(one.world), plain);
    };
    expect(run(reopened) === run(g.garden)).toBe(true);
  });
});
