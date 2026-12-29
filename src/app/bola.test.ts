import { describe, expect, it } from 'vitest';
import { POSE, subjects } from '@core';
import { Transform } from '@engine';
import { Behavior, Creature, Emotions, Memory, Mind, Needs, Personality } from '@creatures';
import {
  BY_HAND,
  Ball,
  Item,
  NoisesResource,
  SceneryResource,
  TerrainResource,
  ballCarry,
  ballLanding,
  isWaterAt,
  kickBall,
  spawnBall,
  type NoiseKind,
} from '@world';
import {
  ChronicleResource,
  PlayerResource,
  cage,
  dropStone,
  isCaptive,
  passedToYou,
  releaseItem,
  spawnCreatures,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/**
 * JOGAR BOLA.
 *
 * A bola tem de ser uma coisa do mundo — bate, boia, quica — e o jogo tem de ser entre
 * duas. O que se cobra é a cena: a bola só sai quando o pé chega, o passe chega em
 * alguém, e a conta sobe.
 */
function setting(count = 1, seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const terrain = world.getResource(TerrainResource);
  const scenery = world.getResource(SceneryResource);
  // Sem o computador: aqui ninguém tem coisa melhor para fazer do que jogar.
  scenery.splice(
    scenery.findIndex((piece) => piece.kind === 'computer'),
    1,
  );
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
  const settle = (x: number, y: number): number => {
    const ball = spawnBall(world, x, y);
    Object.assign(world.store(Ball).get(ball)!, { z: 0, prevZ: 0, vz: 0 });
    return ball;
  };
  return { garden, world, at, ids, id: ids[0]!, live, spot, pose, heard, kinds, settle, fresh };
}

describe('a bola é uma coisa do mundo', () => {
  it('chutada, vai parar onde a conta disse que iria', () => {
    const { world, at, live, spot, settle } = setting(0);
    const ball = settle(at.x - 60, at.y);
    const speed = 110 / ballCarry(150);
    world.store(Item).get(ball)!.vx = speed;
    kickBall(world, ball, 150);
    const falls = ballLanding(world, ball)!;
    expect(falls.x).toBeGreaterThan(at.x - 30);
    live(6);
    expect(Math.abs(spot(ball).x - (at.x + 50))).toBeLessThan(16);
  });

  it('bate na pedra e volta; bem alta, passa por cima', () => {
    const { world, at, live, spot, settle, kinds } = setting(0);
    dropStone(world, at.x + 40, at.y);
    live(1.5);
    const low = settle(at.x, at.y);
    world.store(Item).get(low)!.vx = 170;
    live(3);
    expect(kinds().has('clack')).toBe(true);
    expect(spot(low).x).toBeLessThan(at.x + 40);
    world.destroyEntity(low);
    const high = settle(at.x, at.y);
    world.store(Item).get(high)!.vx = 95;
    kickBall(world, high, 250);
    live(5);
    expect(spot(high).x).toBeGreaterThan(at.x + 55);
  });

  it('na água ela espirra, boia e volta para a margem', () => {
    const { world, live, spot, settle, kinds } = setting(0);
    const terrain = world.getResource(TerrainResource);
    let wet: { x: number; y: number } | null = null;
    for (let y = 100; y < 1200 && !wet; y += 10) {
      for (let x = 100; x < 1200 && !wet; x += 10) if (isWaterAt(terrain, x, y)) wet = { x, y };
    }
    const ball = settle(wet!.x, wet!.y);
    expect(live(40, () => !isWaterAt(terrain, spot(ball).x, spot(ball).y))).toBe(true);
    expect(kinds().has('splash')).toBe(true);
    live(8);
    expect(isWaterAt(terrain, spot(ball).x, spot(ball).y)).toBe(false);
  });
});

describe('o chute', () => {
  it('a bola só sai quando o pé chega nela', () => {
    const { world, id, live, spot, pose, settle } = setting();
    const ball = settle(spot(id).x + 40, spot(id).y);
    expect(live(12, () => pose(id) === POSE.kick)).toBe(true);
    const item = world.store(Item).get(ball)!;
    // A perna ainda está indo para trás.
    expect(Math.hypot(item.vx, item.vy)).toBeLessThan(1);
    expect(live(0.4, () => Math.hypot(item.vx, item.vy) > 20)).toBe(true);
    expect(pose(id)).toBe(POSE.kick);
    expect(world.store(Ball).get(ball)!.last).toBe(id);
  });

  it('sozinha, ela varia: leva a bola e cabeceia', () => {
    const { id, live, spot, pose, settle, fresh } = setting(1, 9);
    settle(spot(id).x + 30, spot(id).y);
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      fresh();
      live(10, () => {
        seen.add(pose(id));
        return false;
      });
    }
    expect(seen.has(POSE.kick)).toBe(true);
    expect(seen.has(POSE.header)).toBe(true);
  });

  it('um susto no meio do chute acaba com o chute', () => {
    const { world, id, live, spot, pose, settle } = setting();
    const ball = settle(spot(id).x + 40, spot(id).y);
    expect(live(12, () => pose(id) === POSE.kick)).toBe(true);
    world.store(Behavior).get(id)!.pose = POSE.freeze;
    world.store(Behavior).get(id)!.duration = 2;
    live(1);
    expect(world.store(Ball).get(ball)!.last).toBeUndefined();
  });
});

describe('o passe', () => {
  it('duas trocam passes: a conta sobe, elas comemoram e se gostam mais', () => {
    let best = 0;
    let friendlier = false;
    let cheered = false;
    for (const seed of [7, 11, 19]) {
      const { world, ids, live, spot, settle, fresh, pose, kinds } = setting(2, seed);
      const [a, b] = ids as [number, number];
      spot(b).x += 70;
      const liked = world.store(Memory).get(a)!.valenceOf(subjects.creature(b));
      const ball = settle(spot(a).x + 20, spot(a).y);
      for (let i = 0; i < 9; i++) {
        fresh();
        live(5, () => {
          best = Math.max(best, world.store(Ball).get(ball)!.rally ?? 0);
          cheered ||= pose(a) === POSE.cheer || pose(b) === POSE.cheer;
          return false;
        });
      }
      friendlier ||= world.store(Memory).get(a)!.valenceOf(subjects.creature(b)) > liked;
      expect(kinds().has('kick')).toBe(true);
    }
    expect(best).toBeGreaterThanOrEqual(4);
    expect(cheered).toBe(true);
    expect(friendlier).toBe(true);
  });

  it('passa para a sua mão, e devolver continua a troca', () => {
    const { world, id, live, spot, settle, fresh } = setting(1, 5);
    world.store(Memory).get(id)!.record(subjects.player(), 1, 0.9);
    const hand = { x: spot(id).x + 90, y: spot(id).y, present: true };
    world.setResource(PlayerResource, hand);
    const ball = settle(spot(id).x + 20, spot(id).y);
    let sent = false;
    for (let i = 0; i < 10 && !sent; i++) {
      fresh();
      sent = live(5, () => passedToYou(world)?.id === id);
    }
    expect(sent).toBe(true);
    const before = world.store(Ball).get(ball)!.rally ?? 0;
    live(1);
    releaseItem(world, ball, -100, 0);
    expect(world.store(Ball).get(ball)!.rally).toBe(before + 1);
    expect(world.store(Ball).get(ball)!.last).toBe(BY_HAND);
    expect(passedToYou(world)).toBeNull();
  });

  it('uma amiga joga a bola por cima das pedras para quem está presa', () => {
    let heard = false;
    for (const seed of [7, 1, 3, 4, 5, 8]) {
      const { world, ids, live, spot, settle, fresh } = setting(2, seed);
      const [caught, friend] = ids as [number, number];
      cage(world, caught);
      spot(friend).x = spot(caught).x + 105;
      spot(friend).y = spot(caught).y;
      live(6, () => isCaptive(world, caught));
      world.store(Memory).get(friend)!.record(subjects.creature(caught), 1, 0.9);
      settle(spot(friend).x + 18, spot(friend).y);
      for (let i = 0; i < 8 && !heard; i++) {
        fresh();
        live(4);
        heard = world
          .store(Memory)
          .get(caught)!
          .episodes.some((one) => one.text.includes('por cima das pedras'));
      }
      if (heard) break;
    }
    expect(heard).toBe(true);
  });

  it('guardar no meio de um passe e reabrir dá o mesmo jardim', () => {
    const { garden, world, ids, live, spot, settle, pose } = setting(2, 11);
    spot(ids[1]!).x += 60;
    settle(spot(ids[0]!).x + 20, spot(ids[0]!).y);
    live(20, () => ids.some((one) => pose(one) === POSE.kick));
    const reopened = reopenGarden(structuredClone(packGarden(world)));
    const run = (one: typeof garden): string => {
      for (let i = 0; i < 400; i++) {
        one.scheduler.update(one.world, FIXED_DT);
        one.world.tick += 1;
      }
      const plain = (_key: string, value: unknown): unknown =>
        ArrayBuffer.isView(value) ? Array.from(value as Float32Array) : value;
      return JSON.stringify(packGarden(one.world), plain);
    };
    expect(run(reopened) === run(garden)).toBe(true);
  });
});

describe('a história', () => {
  it('uma troca comprida entra no livro', () => {
    const { world, ids, live, spot, settle, fresh } = setting(2, 7);
    spot(ids[1]!).x += 60;
    const ball = settle(spot(ids[0]!).x + 20, spot(ids[0]!).y);
    // Cinco toques já foram: o sexto é o que conta.
    const wanted = (): boolean =>
      world.getResource(ChronicleResource).entries.some((one) => one.text.includes('6 passes'));
    let told = false;
    for (let i = 0; i < 12 && !told; i++) {
      fresh();
      told = live(5, () => {
        const state = world.store(Ball).get(ball)!;
        if ((state.rally ?? 0) < 5 && (state.last ?? -1) >= 0) state.rally = 5;
        return wanted();
      });
    }
    expect(told).toBe(true);
    expect(world.store(Mind).get(ids[0]!)).toBeDefined();
  });
});
