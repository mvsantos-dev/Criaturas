import { describe, expect, it } from 'vitest';
import { DEED, POSE, subjects } from '@core';
import { Transform } from '@engine';
import { Behavior, Creature, Emotions, Memory, Needs, Personality } from '@creatures';
import {
  Item,
  NoisesResource,
  PropsResource,
  SceneryResource,
  TerrainResource,
  conjure,
  isTallProp,
  isWaterAt,
  type NoiseKind,
} from '@world';
import {
  COWED,
  ChronicleResource,
  LairResource,
  MAX_STONES,
  beastOf,
  cage,
  captiveFor,
  crumble,
  dismissBeast,
  dreadCard,
  dreadOf,
  dropStone,
  inTheCage,
  isCaptive,
  looseBeast,
  openedBy,
  roar,
  slap,
  slapBeast,
  spawnCreatures,
  stockOf,
  stoneAt,
  tickle,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden, type Garden } from './garden';

/**
 * O MEDO E AS PEDRAS.
 *
 * O que se cobra não é que a criatura perca pontos: é que a crueldade tenha CORPO e
 * tenha MEMÓRIA. Que a roda de pedras prenda de verdade, que a fome lá dentro seja a
 * fome de sempre, que as amigas venham — e que haja saída para tudo isso, inclusive
 * para quem fez.
 */
function dry(garden: Garden, clear = 110): { x: number; y: number } {
  const terrain = garden.world.getResource(TerrainResource);
  const scenery = garden.world.getResource(SceneryResource);
  for (let y = 300; y < 1000; y += 20) {
    for (let x = 300; x < 1000; x += 20) {
      let ok = !scenery.some((piece) => Math.hypot(piece.x - x, piece.y - y) < clear * 0.6);
      for (let a = 0; ok && a < 12; a++) {
        const turn = (a / 12) * Math.PI * 2;
        for (const away of [20, clear * 0.5, clear]) {
          if (isWaterAt(terrain, x + Math.cos(turn) * away, y + Math.sin(turn) * away)) ok = false;
        }
      }
      if (ok) return { x, y };
    }
  }
  throw new Error('não achei chão seco');
}

function setting(count = 1, seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const at = dry(garden);
  spawnCreatures(world, count, { sex: 'none', ageFraction: 0.4, near: { ...at, radius: 10 } });
  const ids: number[] = [];
  world.store(Creature).forEach((_tag, one) => ids.push(one));
  world.store(Item).forEach((_item, one) => world.destroyEntity(one));
  for (const id of ids) {
    Object.assign(world.store(Needs).get(id)!, { hunger: 0.1, thirst: 0.1, energy: 1, play: 0 });
    Object.assign(world.store(Emotions).get(id)!, { fear: 0, pain: 0, loneliness: 0, stress: 0 });
  }
  const heard: NoiseKind[] = [];
  const live = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      const noises = world.getResource(NoisesResource);
      for (const noise of noises) heard.push(noise.kind);
      noises.length = 0;
      if (until?.()) return true;
    }
    return false;
  };
  const spot = (id: number) => world.store(Transform).get(id)!;
  const feel = (id: number) => world.store(Emotions).get(id)!;
  const pose = (id: number): number => world.store(Behavior).get(id)?.pose ?? POSE.none;
  const book = (): string[] => world.getResource(ChronicleResource).entries.map((one) => one.text);
  return { garden, world, at, ids, id: ids[0]!, live, spot, feel, pose, heard, book };
}

const stonesIn = (world: Garden['world']): number[] => {
  const found: number[] = [];
  world.store(Item).forEach((item, id) => {
    if (item.kind === 'boulder') found.push(id);
  });
  return found;
};

describe('as pedras', () => {
  it('cai do céu, faz barulho ao bater e deita o mato alto em volta', () => {
    const { world, at, live, heard } = setting();
    const tall = () =>
      world
        .getResource(PropsResource)
        .filter((prop) => isTallProp(prop.kind) && Math.hypot(prop.x - at.x, prop.y - at.y) < 34);
    world
      .getResource(PropsResource)
      .push({ kind: 0, x: at.x + 20, y: at.y, variant: 0, sway: 0, phase: 0 });
    expect(tall().length).toBeGreaterThan(0);
    expect(dropStone(world, at.x, at.y)).toBe('placed');
    expect(heard).not.toContain('thud');
    live(1.5);
    expect(heard).toContain('thud');
    expect(tall()).toHaveLength(0);
    expect(stoneAt(world, at.x, at.y, 12)).toBeGreaterThanOrEqual(0);
  });

  it('não cai na água, nem em cima de outra, nem sem fim', () => {
    const { world, at } = setting();
    expect(dropStone(world, at.x, at.y)).toBe('placed');
    expect(dropStone(world, at.x + 2, at.y)).toBe('taken');
    const terrain = world.getResource(TerrainResource);
    let lake: { x: number; y: number } | null = null;
    for (let y = 40; y < 1260 && !lake; y += 10) {
      for (let x = 40; x < 1260 && !lake; x += 10) if (isWaterAt(terrain, x, y)) lake = { x, y };
    }
    expect(dropStone(world, lake!.x, lake!.y)).toBe('water');
    let last = 'placed';
    for (let y = 40; y < 1260 && last !== 'full'; y += 40) {
      for (let x = 40; x < 1260 && last !== 'full'; x += 40) last = dropStone(world, x, y);
    }
    expect(last).toBe('full');
    expect(stonesIn(world)).toHaveLength(MAX_STONES);
    expect(stockOf(world)[DEED.stone]).toEqual({ have: MAX_STONES, most: MAX_STONES });
  });

  it('desmancha num toque', () => {
    const { world, at, live } = setting();
    dropStone(world, at.x, at.y);
    live(1.5);
    const id = stoneAt(world, at.x, at.y, 12);
    expect(crumble(world, id)).toBe(true);
    expect(stoneAt(world, at.x, at.y, 12)).toBe(-1);
    expect(crumble(world, id)).toBe(false);
  });
});

describe('presa', () => {
  it('a roda prende: ela fica lá dentro, com fome e com sede, e sabe quem foi', () => {
    const { world, id, live, spot, book } = setting();
    const { x, y } = spot(id);
    expect(cage(world, id)).toBeGreaterThan(8);
    expect(live(8, () => isCaptive(world, id))).toBe(true);
    const before = { ...world.store(Needs).get(id)! };
    live(40);
    const after = world.store(Needs).get(id)!;
    expect(inTheCage(world, id)).toBe(true);
    expect(Math.hypot(spot(id).x - x, spot(id).y - y)).toBeLessThan(48);
    expect(after.hunger).toBeGreaterThan(before.hunger);
    expect(after.thirst).toBeGreaterThan(before.thirst);
    expect(captiveFor(world, id)).toBeGreaterThan(35);
    expect(dreadOf(world, id)).toBeGreaterThan(0);
    expect(book().some((text) => text.includes('entre as pedras'))).toBe(true);
  });

  it('passa pelo pânico, pelo grito e pelo cansaço — não fica num gesto só', () => {
    const { world, id, live, pose, heard } = setting();
    cage(world, id);
    const seen = new Set<number>();
    live(60, () => {
      seen.add(pose(id));
      return false;
    });
    const scenes = [POSE.push, POSE.scream, POSE.cower, POSE.weep, POSE.huddle, POSE.beg];
    expect(scenes.filter((one) => seen.has(one)).length).toBeGreaterThanOrEqual(3);
    expect(heard.some((kind) => kind === 'scrape' || kind === 'yelp')).toBe(true);
  });

  it('abrir uma pedra solta: ela sai pela porta, e perdoa menos do que apanhou', () => {
    const { world, id, live, spot } = setting();
    const { x, y } = spot(id);
    cage(world, id);
    live(25);
    expect(isCaptive(world, id)).toBe(true);
    const scared = dreadOf(world, id);
    // Duas vizinhas: uma porta do tamanho dela.
    const near = stonesIn(world)
      .filter((one) => Math.hypot(spot(one).x - x, spot(one).y - y) < 60)
      .slice(0, 2);
    for (const stone of near) {
      openedBy(world, spot(stone).x, spot(stone).y);
      crumble(world, stone);
    }
    expect(live(25, () => Math.hypot(spot(id).x - x, spot(id).y - y) > 52)).toBe(true);
    live(3);
    expect(isCaptive(world, id)).toBe(false);
    expect(dreadOf(world, id)).toBeLessThan(scared);
    expect(world.store(Memory).get(id)!.episodes.length).toBeGreaterThan(0);
  });

  it('uma amiga vem puxar a pedra', () => {
    let freed = 0;
    for (const seed of [7, 11, 23]) {
      const { world, ids, live, spot } = setting(3, seed);
      const [caught, ...friends] = ids as [number, number, number];
      friends.forEach((friend, i) => {
        spot(friend).x += i === 0 ? 90 : -90;
        for (const [a, b] of [
          [friend, caught],
          [caught, friend],
        ] as const) {
          world.store(Memory).get(a)!.record(subjects.creature(b), 1, 0.9);
        }
        Object.assign(world.store(Personality).get(friend)!, { empathy: 0.95, bravery: 0.9 });
      });
      cage(world, caught);
      live(8, () => isCaptive(world, caught));
      if (live(70, () => !inTheCage(world, caught))) freed += 1;
      if (freed) break;
    }
    expect(freed).toBeGreaterThan(0);
  });

  it('guardar o jardim no meio da prisão e reabrir dá o mesmo jardim', () => {
    const { garden, world, id, live } = setting(2);
    cage(world, id);
    live(12);
    looseBeast(world, 640, 640);
    live(2);
    const reopened = reopenGarden(structuredClone(packGarden(garden.world)));
    expect(isCaptive(reopened.world, id)).toBe(isCaptive(world, id));
    const run = (one: Garden) => {
      for (let i = 0; i < 300; i++) {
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

describe('a mão pesada', () => {
  it('o tapa dói, ensina e fica: quem vê também aprende', () => {
    const { world, ids, feel, pose } = setting(2);
    const [id, witness] = ids as [number, number];
    const trust = feel(id).trust;
    const reply = slap(world, id, 1, 0);
    expect(reply).not.toBeNull();
    expect(pose(id)).toBe(POSE.slapped);
    expect(feel(id).pain).toBeGreaterThan(0.2);
    expect(feel(id).trust).toBeLessThan(trust);
    expect(dreadOf(world, id)).toBeGreaterThan(0.05);
    expect(dreadOf(world, witness)).toBeGreaterThan(0);
    expect(dreadOf(world, witness)).toBeLessThan(dreadOf(world, id));
  });

  it('a dor não apaga a cena do tapa', () => {
    const { world, id, live, feel, pose } = setting();
    slap(world, id);
    slap(world, id);
    slap(world, id);
    expect(feel(id).pain).toBeGreaterThan(0.6);
    live(0.5);
    expect(pose(id)).toBe(POSE.slapped);
  });

  it('bater até cair derruba, mas não mata', () => {
    const { world, id } = setting();
    let fell = false;
    for (let i = 0; i < 60; i++) fell = slap(world, id)?.how === 'faints' || fell;
    expect(fell).toBe(true);
    expect(world.store(Needs).get(id)!.health).toBeGreaterThan(0);
  });

  it('cócega faz rir, cansa, e com medo ela não ri', () => {
    const { world, id, feel, pose } = setting();
    const glad = feel(id).happiness;
    expect(tickle(world, id)).not.toBe('refused');
    expect(pose(id)).toBe(POSE.laugh);
    expect(feel(id).happiness).toBeGreaterThan(glad);
    let last: unknown;
    for (let i = 0; i < 8; i++) last = tickle(world, id);
    expect(last).toBe('enough');
    dreadCard(world, id).level = COWED + 0.2;
    expect(tickle(world, id)).toBe('refused');
  });

  it('o rugido alcança quem está perto, e só', () => {
    const { world, ids, id, spot, feel } = setting(2);
    const far = ids[1]!;
    spot(far).x = 60;
    spot(far).y = 60;
    const calm = feel(far).fear;
    const { shaken } = roar(world, spot(id).x + 20, spot(id).y);
    expect(shaken).toBe(1);
    expect(feel(id).fear).toBeGreaterThan(0.3);
    expect(feel(far).fear).toBe(calm);
  });

  it('o pavor passa com o tempo', () => {
    const { world, id, live } = setting();
    dreadCard(world, id).level = 0.6;
    live(120);
    expect(dreadOf(world, id)).toBeLessThan(0.52);
    expect(dreadOf(world, id)).toBeGreaterThan(0.2);
  });
});

describe('a fera', () => {
  it('persegue, morde e vai embora sozinha; ninguém morre da mordida', () => {
    const { world, id, live, spot, heard } = setting();
    expect(looseBeast(world, spot(id).x + 60, spot(id).y)).toBe('loosed');
    expect(looseBeast(world, spot(id).x + 60, spot(id).y)).toBe('busy');
    const moods = new Set<string>();
    live(110, () => {
      const beast = beastOf(world);
      if (beast) moods.add(beast.mood);
      return !beast;
    });
    expect(beastOf(world)).toBeNull();
    expect(moods.has('chasing')).toBe(true);
    expect(heard).toContain('growl');
    expect(world.store(Creature).has(id)).toBe(true);
  });

  it('apanha de você até sumir, e o jardim te agradece', () => {
    const { world, id, live, spot, feel } = setting();
    looseBeast(world, spot(id).x + 80, spot(id).y);
    live(1.6);
    dreadCard(world, id).level = 0.5;
    const trust = feel(id).trust;
    let last: string | null = null;
    for (let i = 0; i < 4 && last !== 'gone'; i++) {
      const beast = beastOf(world)!;
      last = slapBeast(world, beast.x + 5, beast.y);
    }
    expect(last).toBe('gone');
    expect(feel(id).trust).toBeGreaterThan(trust);
    expect(dreadOf(world, id)).toBeLessThan(0.5);
  });

  it('a luz do sol a queima', () => {
    const { world, id, live, spot } = setting();
    looseBeast(world, spot(id).x + 120, spot(id).y);
    live(1.6);
    const beast = beastOf(world)!;
    conjure(world, 'beam', beast.x, beast.y);
    live(1.5);
    expect(beast.hurt).toBeGreaterThan(0);
  });

  it('mandar embora não rende gratidão nenhuma', () => {
    const { world, id, live, spot, feel } = setting();
    expect(looseBeast(world, spot(id).x - 90, spot(id).y)).toBe('loosed');
    live(1.6);
    const trust = feel(id).trust;
    expect(dismissBeast(world)).toBe(true);
    live(2);
    expect(world.getResource(LairResource).beast).toBeNull();
    expect(feel(id).trust).toBeLessThanOrEqual(trust + 0.02);
  });
});
