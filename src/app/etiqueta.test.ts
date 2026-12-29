import { describe, expect, it } from 'vitest';
import { TOOL, subjects } from '@core';
import { Transform } from '@engine';
import { Creature, Identity, Memory } from '@creatures';
import {
  SceneryResource,
  TerrainResource,
  VARIANT,
  isWaterAt,
  spawnFruit,
  spawnGift,
  spawnTrinket,
} from '@world';
import { CRAFT, canPlantAt, craftsOf, spawnCreatures } from '@simulation';
import type { UnderHand } from '@rendering';
import { createGarden } from './garden';
import { whatIf, whatIfDropped } from './whatIf';

/**
 * A ETIQUETA DA MÃO diz a verdade?
 *
 * Ela promete o que o clique vai fazer. Uma promessa errada é pior que silêncio, e por
 * isso o que se testa é o texto contra o mundo.
 */
function setting() {
  const { world } = createGarden(7);
  spawnCreatures(world, 1, { sex: 'none', ageFraction: 0.4, near: { x: 660, y: 660, radius: 10 } });
  let id = -1;
  world.store(Creature).forEach((_tag, one) => (id = one));
  const { x, y } = world.store(Transform).get(id)!;
  const name = world.store(Identity).get(id)!.name;
  const over = (kind: UnderHand['kind'], target = -1, dx = 0, dy = 0): UnderHand => ({
    kind,
    id: target,
    x: x + dx,
    y: y + dy,
  });
  const hand = { tool: TOOL.hand, voiceWord: 0, selected: null, commanding: false };
  return { world, id, x, y, name, over, hand };
}

describe('a etiqueta da mão', () => {
  it('sobre uma coisa, diz o nome e para que serve', () => {
    const { world, x, y, over, hand } = setting();
    const stick = spawnTrinket(world, 'stick', x + 40, y);
    const bear = spawnGift(world, x + 60, y, VARIANT.bear);
    expect(whatIf(world, over('item', stick), hand)).toMatchObject({
      text: 'pegar o graveto',
      note: 'quem descobre, derruba fruta com ele',
    });
    expect(whatIf(world, over('item', bear), hand)?.note).toContain('abraçar');
  });

  it('e se quem está escolhida já sabe usar, diz isso', () => {
    const { world, id, x, y, name, over, hand } = setting();
    const stick = spawnTrinket(world, 'stick', x + 40, y);
    craftsOf(world, id).know[CRAFT.knock] = 0.9;
    const hint = whatIf(world, over('item', stick), { ...hand, selected: id });
    expect(hint?.note).toBe(`${name} sabe derrubar fruta com um graveto`);
    expect(hint?.order).toBe(`${name}: trazer o graveto`);
  });

  it('sobre uma criatura, conta o que ela está pensando', () => {
    const { world, id, over, hand } = setting();
    expect(whatIf(world, over('creature', id), hand)?.note?.length).toBeGreaterThan(3);
  });

  it('arrastando uma semente, só promete árvore onde ela pega', () => {
    const { world, x, y, over } = setting();
    const seed = spawnTrinket(world, 'seed', x, y);
    const terrain = world.getResource(TerrainResource);
    let promised = 0;
    let refused = 0;
    for (let dx = -300; dx <= 300; dx += 37) {
      for (let dy = -300; dy <= 300; dy += 37) {
        const wet = isWaterAt(terrain, x + dx, y + dy);
        const hint = whatIfDropped(world, seed, over(wet ? 'water' : 'ground', -1, dx, dy))!;
        expect(hint.drag).toBe(true);
        expect(hint.text.includes('nasce uma árvore')).toBe(canPlantAt(world, x + dx, y + dy));
        if (hint.tone === 'idle') refused += 1;
        else promised += 1;
      }
    }
    expect(promised).toBeGreaterThan(20);
    expect(refused).toBeGreaterThan(5);
  });

  it('dar uma fruta lembra do que ela acha daquela fruta', () => {
    const { world, id, x, y, name, over } = setting();
    const fruit = spawnFruit(world, x + 30, y, { toxic: false, variant: 0 });
    const memory = world.store(Memory).get(id)!;
    expect(whatIfDropped(world, fruit, over('creature', id))?.text).toBe(
      `dar a fruta para ${name}`,
    );
    memory.record(subjects.food(0), -1, 0.9);
    expect(whatIfDropped(world, fruit, over('creature', id))?.note).toBe(
      'ela já passou mal com isto',
    );
  });

  it('perto de uma pedra, soltar é esconder', () => {
    const { world, x, y, over } = setting();
    const shell = spawnTrinket(world, 'shell', x, y);
    const rock = world.getResource(SceneryResource).find((piece) => piece.kind === 'rock')!;
    const hint = whatIfDropped(world, shell, over('ground', -1, rock.x - x + 4, rock.y - y));
    expect(hint?.text).toBe('esconder a concha aqui');
  });
});
