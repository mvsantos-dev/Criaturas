import { describe, expect, it } from 'vitest';
import { ANCESTRAL_LOOK, FACES, RARE, RARE_COUNT, RARE_NAME, createRng } from '@core';
import { STANDING_STANCE, drawFigure } from '@core';
import { Creature, CreatureGenome, Egg, Emotions, spawnCreature } from '@creatures';
import {
  breed,
  ancestralGenome,
  expressLook,
  hiddenRareOf,
  mutate,
  rareOf,
  setRarity,
  vigorOf,
  randomGenome,
} from '@genetics';
import { MomentsResource, broodOf, chillAt, hatchNow, spawnCreatures } from '@simulation';
import { DayNightResource } from '@world';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

const carrier = (seed: number, a: number, b: number) => {
  const genome = ancestralGenome(createRng(seed));
  setRarity(genome, a, b);
  return genome;
};

describe('a raridade', () => {
  it('precisa das duas cópias: quem tem uma só carrega e não mostra', () => {
    const secret = carrier(1, RARE.crystal, 0);
    expect(rareOf(secret)).toBe(0);
    expect(hiddenRareOf(secret)).toBe(RARE.crystal);
    expect(expressLook(secret)).toEqual(ANCESTRAL_LOOK);
    expect(expressLook(carrier(1, RARE.crystal, RARE.crystal)).rare).toBe(RARE.crystal);
  });

  it('duas comuns que carregam o mesmo segredo têm uma rara em cada quatro', () => {
    const rng = createRng(9);
    const a = carrier(1, RARE.golden, 0);
    const b = carrier(2, 0, RARE.golden);
    let shown = 0;
    let hidden = 0;
    for (let i = 0; i < 2000; i++) {
      const child = breed(a, b, rng);
      if (rareOf(child) === RARE.golden) shown += 1;
      else if (hiddenRareOf(child) === RARE.golden) hidden += 1;
    }
    expect(shown / 2000).toBeGreaterThan(0.2);
    expect(shown / 2000).toBeLessThan(0.3);
    expect(hidden / 2000).toBeGreaterThan(0.4);
  });

  it('aparece do nada, mas é rara de verdade', () => {
    const rng = createRng(4);
    const plain = carrier(1, 0, 0);
    let shown = 0;
    const kinds = new Set<number>();
    for (let i = 0; i < 6000; i++) {
      const rare = rareOf(i % 2 ? breed(plain, plain, rng) : mutate(plain, rng));
      if (rare) {
        shown += 1;
        kinds.add(rare);
      }
    }
    expect(shown / 6000).toBeGreaterThan(0.01);
    expect(shown / 6000).toBeLessThan(0.035);
    expect(kinds.size, 'todas as raridades podem acontecer').toBe(RARE_COUNT - 1);
  });

  it('muda o corpo inteiro e não encosta no rosto', () => {
    const paint = (rare: number): Map<string, number> => {
      const pixels = new Map<string, number>();
      const look = expressLook(carrier(1, rare, rare));
      drawFigure((x, y, rgb) => pixels.set(`${x},${y}`, rgb), STANDING_STANCE, {
        look,
        stage: 1,
        frame: 0,
        face: 0,
      });
      return pixels;
    };
    const plain = paint(0);
    // Olhos, pupilas e boca: os pontos que a cara desenha.
    const face: string[] = [];
    FACES[0].frames[0]!.forEach((row, v) =>
      [...row].forEach((letter, u) => {
        if ('WKM'.includes(letter)) {
          face.push(`${STANDING_STANCE.headX + u},${STANDING_STANCE.headY + v}`);
        }
      }),
    );
    expect(face.length).toBeGreaterThan(15);
    for (let rare = 1; rare < RARE_COUNT; rare++) {
      const drawn = paint(rare);
      for (const spot of face) expect(drawn.get(spot), RARE_NAME[rare]).toBe(plain.get(spot));
      const changed = [...drawn].filter(([spot, rgb]) => plain.get(spot) !== rgb).length;
      if (rare !== RARE.giant) expect(changed, RARE_NAME[rare]).toBeGreaterThan(30);
    }
  });

  it('nasce com cartaz, e demora mais na casca', () => {
    const { world, scheduler } = createGarden(3);
    const rare = carrier(5, RARE.starry, RARE.starry);
    const egg = spawnCreature(world, 640, 640, { genome: rare, asEgg: true, ageFraction: 0 });
    const plain = spawnCreature(world, 660, 640, {
      genome: carrier(5, 0, 0),
      asEgg: true,
      ageFraction: 0,
    });
    expect(world.store(Egg).get(egg)!.duration).toBeGreaterThan(
      world.store(Egg).get(plain)!.duration * 1.5,
    );
    expect(broodOf(world, egg)!.hint).toContain('brilha');
    expect(broodOf(world, plain)!.hint).not.toContain('brilha');
    hatchNow(world, egg);
    for (let i = 0; i < 8 / FIXED_DT; i++) scheduler.update(world, FIXED_DT);
    expect(world.store(Creature).has(egg)).toBe(true);
    const poster = world.getResource(MomentsResource).find((one) => one.kind === 'mutation');
    expect(poster).toMatchObject({ who: egg, title: 'Mutação rara: estrelada!' });
  });

  it('o ovo conta uma coisa de cada vez', () => {
    const { world } = createGarden(3);
    const id = spawnCreature(world, 640, 640, {
      genome: randomGenome(createRng(12)),
      asEgg: true,
      ageFraction: 0,
    });
    const egg = world.store(Egg).get(id)!;
    const seen: string[] = [];
    for (const at of [0.05, 0.3, 0.6, 0.9]) {
      egg.time = egg.duration * at;
      const brood = broodOf(world, id)!;
      expect(brood.clarity).toBe(seen.length);
      seen.push(brood.hint);
    }
    expect(new Set(seen).size).toBe(4);
  });

  it('cada dom faz o que promete', () => {
    const { world, scheduler } = createGarden(3);
    spawnCreatures(world, 1, { ageFraction: 0.4 });
    let near = -1;
    world.store(Creature).forEach((_tag, id) => (near = id));
    const put = (rare: number): number =>
      spawnCreature(world, 640, 640, { genome: carrier(6, rare, rare), ageFraction: 0.4 });
    const ember = put(RARE.ember);
    const crystal = put(RARE.crystal);
    let cold = 0;
    let hot = 0;
    for (let x = 60; x < 1300; x += 90) {
      for (let y = 60; y < 1300; y += 90) {
        expect(chillAt(world, ember, x, y)).toBeGreaterThanOrEqual(0);
        expect(chillAt(world, crystal, x, y)).toBeLessThanOrEqual(0);
        cold += chillAt(world, near, x, y) < 0 ? 1 : 0;
        hot += chillAt(world, near, x, y) > 0 ? 1 : 0;
      }
    }
    expect(cold + hot, 'o mapa tem lugar ruim para as outras').toBeGreaterThan(0);

    const star = put(RARE.starry);
    world.getResource(DayNightResource).darkness = 1;
    const feel = world.store(Emotions).get(star)!;
    feel.fear = 0.6;
    feel.trauma = 0;
    feel.pain = 0;
    scheduler.update(world, FIXED_DT);
    expect(feel.fear).toBeLessThan(0.6);
  });

  it('um jardim guardado antes disto abre, e ninguém vira rara', () => {
    const { world } = createGarden(3);
    spawnCreatures(world, 4, { ageFraction: 0.4 });
    // Os genomas de antes tinham vinte e seis genes.
    world.store(CreatureGenome).forEach((genome, id) => {
      world.store(CreatureGenome).set(id, genome.slice(0, 26));
    });
    const { world: old, scheduler } = reopenGarden(structuredClone(packGarden(world)));
    const rng = createRng(2);
    old.store(CreatureGenome).forEach((genome) => {
      expect(rareOf(genome)).toBe(0);
      const child = breed(genome, genome, rng);
      for (const gene of child) expect(gene >= 0 && gene <= 1).toBe(true);
    });
    for (let i = 0; i < 100; i++) scheduler.update(old, FIXED_DT);
  });

  it('sangue distante faz filhote forte; sangue igual, fraco', () => {
    const a = randomGenome(createRng(1));
    expect(vigorOf(a, a)).toBeLessThan(0);
    expect(vigorOf(a, randomGenome(createRng(2)))).toBeGreaterThan(0);
  });
});
