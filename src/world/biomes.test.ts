import { describe, expect, it } from 'vitest';
import { BIOME, BIOME_COUNT, TREE } from '@core';
import { createWorld } from './createWorld';
import { BiomeResource, biomeAt, warmthAt } from './biomes';
import { TerrainResource } from './terrainResource';
import { SceneryResource } from './scenery';
import { AMBIENT_LIZARD, AMBIENT_PENGUIN, AmbientResource, ambientSystem } from './ambient';
import { isWaterAt } from './terrain';
import { largestOpenRegion } from './connectivity';

/**
 * O MAPA É UM LUGAR, NÃO UM SORTEIO.
 *
 * O que estes testes guardam é o que faz o jardim funcionar como território:
 * cada canto é de alguém, todo canto tem o que beber, nenhum lago parte o mundo
 * em dois, e o que vive ali é o que devia viver ali.
 */
const SIZE = { width: 1300, height: 1300 };
const SEEDS = [1337, 7, 99, 2024, 5150];
const garden = (seed: number) => createWorld(SIZE, seed, { biomes: true });

describe('os lugares do jardim', () => {
  it('os cinco existem em toda semente, e nenhum engole os outros', () => {
    for (const seed of SEEDS) {
      const { kind } = garden(seed).getResource(BiomeResource);
      const share = Array.from({ length: BIOME_COUNT }, () => 0);
      kind.forEach((k) => (share[k]! += 1 / kind.length));
      for (const part of share) {
        expect(part).toBeGreaterThan(0.1);
        expect(part).toBeLessThan(0.45);
      }
    }
  });

  it('a serra é fria, o deserto é quente, e o frio aumenta para dentro', () => {
    const map = garden(1337).getResource(BiomeResource);
    expect(biomeAt(map, 30, 30)).toBe(BIOME.snow);
    expect(biomeAt(map, 1270, 30)).toBe(BIOME.desert);
    expect(biomeAt(map, 650, 650)).toBe(BIOME.meadow);
    expect(warmthAt(map, 30, 30)).toBeLessThan(-0.9);
    expect(warmthAt(map, 1270, 30)).toBeGreaterThan(0.9);
    expect(warmthAt(map, 650, 650)).toBe(0);
    expect(warmthAt(map, 60, 60)).toBeLessThan(warmthAt(map, 300, 300));
  });

  it('de qualquer canto se chega à água, e o jardim é um só', () => {
    for (const seed of SEEDS) {
      const world = garden(seed);
      const terrain = world.getResource(TerrainResource);
      const map = world.getResource(BiomeResource);
      const wet = new Set<number>();
      let water = 0;
      terrain.cells.forEach((cell, i) => {
        if (!cell) return;
        water += 1;
        const x = (i % terrain.cols) * terrain.cellSize;
        const y = Math.floor(i / terrain.cols) * terrain.cellSize;
        wet.add(biomeAt(map, x, y));
      });
      expect(wet.size).toBe(BIOME_COUNT);
      const land = 1 - water / terrain.cells.length;
      const open = (largestOpenRegion(terrain, [], SIZE.width, SIZE.height) * 400) / 1300 ** 2;
      // Quase toda a terra firme é um pedaço só.
      expect(open).toBeGreaterThan(land * 0.96);
    }
  });

  it('há uma cerejeira, uma só, no meio do campo', () => {
    for (const seed of SEEDS) {
      const trees = garden(seed)
        .getResource(SceneryResource)
        .filter((piece) => piece.kind === 'tree' && piece.variant === TREE.cherry);
      expect(trees).toHaveLength(1);
      expect(Math.hypot(trees[0]!.x - 650, trees[0]!.y - 650)).toBeLessThan(60);
    }
  });

  it('cada árvore nasce no lugar dela', () => {
    const world = garden(1337);
    const map = world.getResource(BiomeResource);
    for (const piece of world.getResource(SceneryResource)) {
      if (piece.kind !== 'tree') continue;
      const biome = biomeAt(map, piece.x, piece.y);
      if (piece.variant === TREE.snowyPine) expect(biome).toBe(BIOME.snow);
      if (piece.variant === TREE.cactus) expect(biome).toBe(BIOME.desert);
      if (piece.variant === TREE.willow) expect(biome).toBe(BIOME.wetland);
    }
  });

  it('o pinguim não vai parar no deserto, nem depois de dez minutos passeando', () => {
    const world = garden(1337);
    const map = world.getResource(BiomeResource);
    const terrain = world.getResource(TerrainResource);
    for (let i = 0; i < 10 * 60 * 20; i++) ambientSystem.update(world, 1 / 20);
    for (const being of world.getResource(AmbientResource)) {
      const home =
        being.kind === AMBIENT_PENGUIN
          ? BIOME.snow
          : being.kind === AMBIENT_LIZARD
            ? BIOME.desert
            : null;
      if (home === null) continue;
      expect(biomeAt(map, being.x, being.y)).toBe(home);
      expect(isWaterAt(terrain, being.x, being.y)).toBe(false);
    }
  });

  it('sem pedir lugares, o jardim continua sendo o de antes', () => {
    expect(createWorld({ width: 900, height: 900 }, 1337).hasResource(BiomeResource)).toBe(false);
  });
});
