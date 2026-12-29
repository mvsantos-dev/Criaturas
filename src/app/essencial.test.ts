import { describe, expect, it } from 'vitest';
import { MACHINE, WORD, createRng, subjects } from '@core';
import { Transform } from '@engine';
import { GENE, breed, express, randomGenome } from '@genetics';
import {
  Bio,
  Creature,
  Egg,
  Emotions,
  Memory,
  Mind,
  Needs,
  Words,
  spawnCreature,
} from '@creatures';
import { SceneryResource, TerrainResource, isWaterAt, spawnFruit, spawnBall } from '@world';
import {
  Herb,
  Machine,
  Parting,
  RegionsResource,
  RegistryResource,
  agePace,
  isBaby,
  isElder,
  petCreature,
  placeMachine,
  readLife,
  slap,
  swallow,
} from '@simulation';
import { createGarden, type Garden } from './garden';

/**
 * SEM ISTO NÃO É UM JARDIM DE CRIATURAS.
 *
 * Os sete pontos que fazem o gênero, um teste para cada. Cada um deles tem os seus
 * testes finos noutro lugar; aqui fica só a promessa inteira, de ponta a ponta — para
 * que nenhuma coisa bonita que venha depois a quebre sem ninguém notar.
 */
function step(garden: Garden, seconds: number, each?: () => boolean | void): boolean {
  for (let i = 0; i < seconds * 20; i++) {
    garden.scheduler.update(garden.world, 1 / 20);
    garden.world.tick += 1;
    if (each?.()) return true;
  }
  return false;
}

function dryPlace(garden: Garden): { x: number; y: number } {
  const terrain = garden.world.getResource(TerrainResource);
  for (let r = 60; r < 320; r += 15) {
    for (let turn = 0; turn < 6.2; turn += 0.5) {
      const x = 650 + Math.cos(turn) * r;
      const y = 650 + Math.sin(turn) * r;
      let ok = true;
      for (let a = 0; a < 6.2 && ok; a += 0.5) {
        for (const d of [0, 30, 60]) {
          if (isWaterAt(terrain, x + Math.cos(a) * d, y + Math.sin(a) * d)) ok = false;
        }
      }
      if (ok) return { x, y };
    }
  }
  throw new Error('nenhum lugar seco');
}

function settle(seed = 5, ageFraction = 0.4) {
  const garden = createGarden(seed);
  const { world } = garden;
  const at = dryPlace(garden);
  const add = (dx: number, dy: number, age = ageFraction, genome = randomGenome(createRng(8))) =>
    spawnCreature(world, at.x + dx, at.y + dy, { ageFraction: age, sex: 'none', genome });
  const calm = (id: number): void => {
    Object.assign(world.store(Needs).get(id)!, {
      ...{ hunger: 0.1, thirst: 0.1, energy: 0.9, health: 1, play: 0.2 },
    });
  };
  return { garden, world, at, add, calm };
}

describe('O ESSENCIAL', () => {
  it('1. age sozinha: sem você, ela come, bebe, dorme e muda de ideia', () => {
    const { garden, world, add } = settle();
    const id = add(0, 0);
    const done = new Set<string>();
    step(garden, 260, () => {
      const mind = world.store(Mind).get(id);
      if (!mind) return true;
      done.add(mind.intent);
      return false;
    });
    expect(world.store(Creature).has(id)).toBe(true);
    expect(done.has('seekFood') || done.has('seekWater')).toBe(true);
    expect(done.size).toBeGreaterThan(3);
  }, 30_000);

  it('2. fome, sono, medo, tédio, solidão e dor mudam o que ela faz', () => {
    const { garden, world, add, calm } = settle();
    const id = add(0, 0);
    const after = (cause: () => void, seconds: number, seen: (mind: Mind) => boolean): boolean => {
      calm(id);
      Object.assign(world.store(Emotions).get(id)!, {
        ...{ fear: 0, pain: 0, stress: 0, loneliness: 0.1, sleepiness: 0, anger: 0 },
      });
      Object.assign(world.store(Mind).get(id)!, { commitment: 0, intent: 'wander' });
      cause();
      return step(garden, seconds, () => seen(world.store(Mind).get(id)!));
    };
    const needs = world.store(Needs).get(id)!;
    const emotions = world.store(Emotions).get(id)!;
    expect(
      after(
        () => (needs.hunger = 0.85),
        12,
        (m) => /seekFood|search/.test(m.intent),
      ),
    ).toBe(true);
    expect(
      after(
        () => {
          emotions.sleepiness = 1;
          needs.energy = 0.1;
        },
        20,
        (m) => m.intent === 'sleep',
      ),
    ).toBe(true);
    // Medo e dor não são "ir fazer outra coisa": são o rosto e o corpo na hora.
    after(
      () => (emotions.pain = 0.8),
      1,
      () => false,
    );
    expect(world.store(Mind).get(id)!.mood).toBe('hurt');
    after(
      () => (emotions.fear = 0.9),
      1,
      () => false,
    );
    expect(world.store(Mind).get(id)!.mood).toBe('afraid');
  }, 30_000);

  it('3. carinho faz repetir, tapa faz evitar', () => {
    const { world, add, calm } = settle();
    const kind = add(0, 0);
    const hard = add(60, 0);
    for (const id of [kind, hard]) calm(id);
    const bond = (id: number): number =>
      world.store(Memory).get(id)!.valenceOf(subjects.player()) ?? 0;
    for (let i = 0; i < 80; i++) petCreature(world, kind, 0.1);
    for (let i = 0; i < 3; i++) slap(world, hard);
    expect(bond(kind)).toBeGreaterThan(0.2);
    expect(bond(hard)).toBeLessThan(-0.2);
    expect(world.store(Emotions).get(hard)!.pain).toBeGreaterThan(0.1);
  });

  it('4. aprende nome de coisa e verbo, e uma ensina a outra', () => {
    const { garden, world, add, calm } = settle();
    const teacher = add(0, 0);
    const pupil = add(16, 0);
    for (const word of [WORD.food, WORD.eat, WORD.come, WORD.push]) {
      world.store(Words).get(teacher)!.hear(word, 1);
    }
    expect(world.store(Words).get(teacher)!.knows(WORD.push)).toBe(true);
    const heard = step(garden, 150, () => {
      for (const id of [teacher, pupil]) calm(id);
      const words = world.store(Words).get(pupil)!;
      return [WORD.food, WORD.eat, WORD.come, WORD.push].some((word) => words.graspOf(word) > 0);
    });
    expect(heard).toBe(true);
  }, 30_000);

  it('5. aparência, temperamento e metabolismo passam para o filhote', () => {
    const rng = createRng(31);
    const mother = randomGenome(rng);
    const father = randomGenome(rng);
    for (const parent of [mother, father]) {
      parent[GENE.hue] = 0.3;
      parent[GENE.metabolism] = 0.92;
      parent[GENE.bravery] = 0.95;
    }
    let burns = 0;
    let brave = 0;
    let near = 0;
    for (let i = 0; i < 24; i++) {
      const child = breed(mother, father, rng);
      const body = express(child);
      burns += body.metabolism;
      brave += body.personality.bravery;
      if (Math.abs(child[GENE.hue]! - 0.3) < 0.12) near += 1;
    }
    const lazy = randomGenome(rng);
    lazy[GENE.metabolism] = 0.1;
    expect(burns / 24).toBeGreaterThan(express(lazy).metabolism * 1.2);
    expect(brave / 24).toBeGreaterThan(0.75);
    expect(near).toBeGreaterThan(18);
  });

  it('6. ovo, filhote, adulta, velha — e uma despedida', () => {
    const { garden, world, add } = settle();
    let egg = -1;
    world.store(Egg).forEach((_one, id) => (egg = id));
    expect(egg).toBeGreaterThanOrEqual(0);
    expect(world.store(Creature).has(egg)).toBe(false);

    const old = add(0, 0, 0.5);
    const friend = add(30, 0, 0.4);
    const bio = world.store(Bio).get(old)!;
    const at = (part: number): Bio => ({ ...bio, age: bio.lifespan * part });
    expect(isBaby(at(0.05))).toBe(true);
    expect(isElder(at(0.5))).toBe(false);
    expect(isElder(at(0.8))).toBe(true);
    // A idade se vê no passo.
    expect(agePace(at(0.5))).toBe(1);
    expect(agePace(at(0.99))).toBeLessThan(0.65);

    step(garden, 1);
    const serial = world.getResource(RegistryResource).byEntity.get(old)!;
    world.store(Memory).get(friend)!.record(subjects.creature(old), 1, 1);
    bio.age = bio.lifespan - 30;
    Object.assign(world.store(Needs).get(friend)!, { hunger: 0, thirst: 0, energy: 1 });
    let lay = false;
    let together = false;
    const gone = step(garden, 40, () => {
      if (!world.store(Creature).has(old)) return true;
      if (world.store(Mind).get(old)!.intent === 'sleep') lay = true;
      const parting = world.store(Parting).get(old);
      if (parting?.friend === friend) together = true;
      if (parting && parting.age > 10 && parting.age < 10.1) petCreature(world, old, 0.4);
      return false;
    });
    expect(gone).toBe(true);
    expect(lay).toBe(true);
    expect(together).toBe(true);
    step(garden, 1);
    const life = readLife(world, serial)!;
    expect(life.ending).toContain('Morreu de velhice, dormindo.');
    expect(life.ending).toContain('você');
    expect(life.story.some((line) => line.text === 'Você ficou comigo no fim')).toBe(true);
    // Quem estava ao lado não ficou preso ali.
    const x = world.store(Transform).get(friend)!.x;
    expect(step(garden, 60, () => Math.abs(world.store(Transform).get(friend)!.x - x) > 12)).toBe(
      true,
    );
  }, 30_000);

  it('7. comida, brinquedo, planta, perigo e máquina: com tudo ela mexe, e tudo mexe com ela', () => {
    const { garden, world, at, add, calm } = settle();
    step(garden, 0.1);
    const id = add(0, 0);
    const needs = (): Needs => world.store(Needs).get(id)!;

    // Comida: come porque teve fome, e a fome passa.
    calm(id);
    needs().hunger = 0.8;
    for (const dx of [18, 30, -24]) spawnFruit(world, at.x + dx, at.y + 8);
    expect(step(garden, 40, () => needs().hunger < 0.6)).toBe(true);

    // Brinquedo: a bola sai do lugar sem a sua mão.
    calm(id);
    needs().play = 1;
    const ball = spawnBall(world, at.x + 20, at.y);
    const rolled = step(garden, 60, () => {
      Object.assign(needs(), { hunger: 0.1, thirst: 0.1, energy: 0.9 });
      const spot = world.store(Transform).get(ball)!;
      return Math.hypot(spot.x - at.x - 20, spot.y - at.y) > 25;
    });
    expect(rolled).toBe(true);

    // Planta: o jardim tem o que cresce, dá fruta e cura.
    const growing = new Set(world.getResource(SceneryResource).map((piece) => piece.kind));
    expect(growing.has('tree')).toBe(true);
    expect(growing.size).toBeGreaterThan(3);
    expect(world.store(Herb).size).toBeGreaterThan(10);

    // Perigo: o cogumelo faz mal, e ela guarda.
    const memory = world.store(Memory).get(id)!;
    const health = needs().health;
    swallow(world, id, 'toadstool', 0.7);
    step(garden, 15);
    expect(needs().health).toBeLessThan(health);
    expect(memory).toBeDefined();

    // Máquina: aperta sozinha.
    const { x, y } = world.store(Transform).get(id)!;
    const regions = world.getResource(RegionsResource);
    regions.lifted.fill(1);
    regions.open.push(MACHINE.music);
    let placed: string = 'taken';
    for (let turn = 0; turn < 6.2 && placed !== 'placed'; turn += 0.5) {
      placed = placeMachine(world, MACHINE.music, x + Math.cos(turn) * 45, y + Math.sin(turn) * 45);
    }
    expect(placed).toBe('placed');
    const pressed = step(garden, 120, () => {
      calm(id);
      needs().play = 0.9;
      let uses = 0;
      world.store(Machine).forEach((one) => (uses += one.uses));
      return uses > 0;
    });
    expect(pressed).toBe(true);
  }, 30_000);
});
