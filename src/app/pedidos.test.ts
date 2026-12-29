import { describe, expect, it } from 'vitest';
import { subjects } from '@core';
import { Transform, type World } from '@engine';
import { Creature, Emotions, Memory, Mind, Needs } from '@creatures';
import { ForcesResource, Item, SceneryResource, ignite, spawnFruit, spawnTrinket } from '@world';
import {
  ORDER,
  PLEA,
  Plea,
  PlayerResource,
  PleasResource,
  SpeechResource,
  dreadCard,
  issueOrder,
  pleaOf,
  readPleas,
  spawnCreatures,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/** Um jardim com uma adulta que gosta de você, no meio do campo, e a sua mão por perto. */
function setting(seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const at = { x: 660, y: 660 };
  spawnCreatures(world, 1, { sex: 'none', ageFraction: 0.4, near: { ...at, radius: 10 } });
  let id = -1;
  world.store(Creature).forEach((_tag, one) => (id = one));
  world.store(Item).forEach((_item, one) => world.destroyEntity(one));
  world.store(Memory).get(id)!.record(subjects.player(), 1, 0.6);
  world.getResource(PleasResource).next = 0;
  const hand = (dx: number, dy: number, present = true): void => {
    const spot = world.store(Transform).get(id)!;
    world.setResource(PlayerResource, { x: spot.x + dx, y: spot.y + dy, present });
  };
  const said: string[] = [];
  const live = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      for (const one of world.getResource(SpeechResource)) {
        if (one.tone === 'plea' && one.speaker === id) said.push(one.forms!.join(' '));
      }
      world.getResource(SpeechResource).length = 0;
      if (until?.()) return true;
    }
    return false;
  };
  return { garden, world, id, hand, live, said, plea: () => pleaOf(world, id) };
}
const away = (world: World, id: number): number => {
  const you = world.getResource(PlayerResource);
  const spot = world.store(Transform).get(id)!;
  return Math.hypot(you.x - spot.x, you.y - spot.y);
};
const calm = (world: World, id: number): void => {
  Object.assign(world.store(Needs).get(id)!, { hunger: 0.1, thirst: 0.1, energy: 1, play: 0.1 });
  Object.assign(world.store(Emotions).get(id)!, { fear: 0, pain: 0, loneliness: 0 });
};

describe('elas tentam falar com você', () => {
  it('com fome e sem fruta por perto, ela vai até a sua mão e pede, na língua dela', () => {
    const { world, id, hand, live, said, plea } = setting();
    calm(world, id);
    world.store(Needs).get(id)!.hunger = 0.6;
    hand(160, 40);
    expect(live(8, () => plea() === PLEA.food)).toBe(true);
    expect(live(16, () => said.length > 0)).toBe(true);
    expect(away(world, id)).toBeLessThan(80);
    const view = readPleas(world, String)[0]!;
    expect(view.said).toBe(said[0]);
    // Você nunca ouviu essa palavra: o corpo dela explica, a tradução não.
    expect(view.means).toBeNull();
    expect(view.shows).toContain('barriga');
  });

  it('atendida, agradece, e passa a gostar mais de você', () => {
    const { world, id, hand, live, plea, said } = setting();
    calm(world, id);
    const needs = world.store(Needs).get(id)!;
    needs.hunger = 0.6;
    hand(60, 0);
    live(20, () => said.length > 0);
    const before = world.store(Memory).get(id)!.valenceOf(subjects.player());
    needs.hunger = 0.2;
    live(1);
    expect(readPleas(world, String)[0]!.thanking).toBe(true);
    live(6);
    expect(plea()).toBe(PLEA.none);
    expect(world.store(Memory).get(id)!.valenceOf(subjects.player())).toBeGreaterThan(before);
    const { episodes } = world.store(Memory).get(id)!;
    expect(episodes.some((one) => one.text === 'Pedi comida e você me deu')).toBe(true);
    // E não emenda outro pedido: primeiro ela vive um pouco.
    expect(world.store(Plea).get(id)!.rest).toBeGreaterThan(60);
  });

  it('a fruta que você larga perto dela é a resposta: ela come, e agradece', () => {
    const { world, id, hand, live, plea, said } = setting();
    calm(world, id);
    world.store(Needs).get(id)!.hunger = 0.62;
    hand(60, 0);
    live(20, () => said.length > 0);
    const spot = world.store(Transform).get(id)!;
    spawnFruit(world, spot.x + 45, spot.y, { toxic: false, variant: 0 });
    expect(plea()).toBe(PLEA.food);
    expect(live(12, () => readPleas(world, String)[0]?.thanking === true)).toBe(true);
    expect(world.store(Needs).get(id)!.hunger).toBeLessThan(0.5);
  });

  it('ignorada, desiste, fica um pouco triste, e segue a vida', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    hand(40, 0);
    live(6, () => {
      world.store(Needs).get(id)!.hunger = 0.6;
      return plea() === PLEA.food;
    });
    const before = world.store(Memory).get(id)!.valenceOf(subjects.player());
    live(80, () => {
      world.store(Needs).get(id)!.hunger = 0.6;
      return plea() === PLEA.none;
    });
    expect(plea()).toBe(PLEA.none);
    expect(world.store(Plea).get(id)!.ignored).toBe(1);
    const after = world.store(Memory).get(id)!.valenceOf(subjects.player());
    expect(after).toBeLessThan(before);
    // Pequeno: um pedido perdido não desfaz uma amizade.
    expect(after).toBeGreaterThan(before - 0.12);
  });

  it('com fome de verdade ela não espera você: vai procurar', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    world.store(Needs).get(id)!.hunger = 0.6;
    hand(60, 0);
    live(8, () => plea() === PLEA.food);
    world.store(Needs).get(id)!.hunger = 0.9;
    live(1);
    expect(plea()).toBe(PLEA.none);
    const did: string[] = [];
    live(12, () => (did.push(world.store(Mind).get(id)!.intent), false));
    expect(did).toContain('seekFood');
  });

  it('com a árvore em chamas, ela te chama e LEVA você até o fogo', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    const here = world.store(Transform).get(id)!;
    const scenery = world.getResource(SceneryResource);
    const tree = scenery
      .filter((piece) => piece.kind === 'tree' && piece.growth >= 1)
      .sort(
        (a, b) => Math.hypot(a.x - here.x, a.y - here.y) - Math.hypot(b.x - here.x, b.y - here.y),
      )
      .find((piece) => Math.hypot(piece.x - here.x, piece.y - here.y) > 90)!;
    here.x = tree.x + 120;
    here.y = tree.y + 20;
    ignite(world, tree, 9);
    const { fires } = world.getResource(ForcesResource);
    const burn = (): void => {
      if (fires[0]) fires[0].life = 30;
      world.store(Emotions).get(id)!.fear = 0;
    };
    hand(100, 0);
    expect(live(9, () => (burn(), plea() === PLEA.fire))).toBe(true);
    expect(live(40, () => (burn(), world.store(Plea).get(id)!.stage === 3))).toBe(true);
    const spot = world.store(Transform).get(id)!;
    expect(Math.hypot(spot.x - tree.x, spot.y - tree.y)).toBeLessThan(110);
    fires.length = 0;
    live(0.2);
    expect(readPleas(world, String)[0]!.thanking).toBe(true);
  });

  it('contente e perto de você, ela traz uma coisa bonita e espera você pegar', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    world.store(Emotions).get(id)!.happiness = 0.9;
    const spot = world.store(Transform).get(id)!;
    const feather = spawnTrinket(world, 'feather', spot.x - 40, spot.y);
    hand(110, 10);
    expect(live(8, () => plea() === PLEA.gift)).toBe(true);
    live(30, () => world.store(Plea).get(id)!.stage === 1);
    const put = world.store(Transform).get(feather)!;
    const you = world.getResource(PlayerResource);
    expect(Math.hypot(put.x - you.x, put.y - you.y)).toBeLessThan(60);
    world.store(Item).get(feather)!.held = true;
    live(0.2);
    expect(readPleas(world, String)[0]!.thanking).toBe(true);
  });

  it('com pavor de você, ela traz uma oferenda e larga longe da sua mão', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    // Nada contente, e sem gostar de você: o presente aqui é medo.
    world.store(Emotions).get(id)!.happiness = 0.2;
    world.store(Memory).get(id)!.record(subjects.player(), -1, 1);
    dreadCard(world, id).level = 0.65;
    const spot = world.store(Transform).get(id)!;
    const feather = spawnTrinket(world, 'feather', spot.x - 40, spot.y);
    hand(150, 10);
    expect(live(8, () => plea() === PLEA.gift)).toBe(true);
    expect(live(30, () => world.store(Plea).get(id)!.stage === 1)).toBe(true);
    const put = world.store(Transform).get(feather)!;
    const you = world.getResource(PlayerResource);
    const far = Math.hypot(put.x - you.x, put.y - you.y);
    expect(far).toBeGreaterThan(45);
    expect(far).toBeLessThan(120);
    const before = dreadCard(world, id).level;
    world.store(Item).get(feather)!.held = true;
    live(0.2);
    expect(dreadCard(world, id).level).toBeLessThan(before - 0.1);
  });

  it('uma ordem sua no meio do pedido vale, e o pedido espera', () => {
    const { world, id, hand, live, plea } = setting();
    calm(world, id);
    world.store(Needs).get(id)!.hunger = 0.6;
    hand(60, 0);
    live(8, () => plea() === PLEA.food);
    const spot = world.store(Transform).get(id)!;
    expect(issueOrder(world, id, ORDER.move, spot.x + 90, spot.y)).toBe('accepted');
    live(1);
    expect(world.store(Mind).get(id)!.intent).toBe('wander');
    expect(plea()).toBe(PLEA.food);
  });

  it('num jardim onde você nunca apareceu, ninguém pede nada', () => {
    const { world, id, live, said } = setting();
    calm(world, id);
    live(60, () => {
      world.store(Needs).get(id)!.hunger = 0.6;
      return false;
    });
    expect(said).toEqual([]);
  });

  it('nunca mais que duas de uma vez, por maior que seja o jardim', () => {
    const { world, live, hand } = setting(11);
    spawnCreatures(world, 14, {
      sex: 'none',
      ageFraction: 0.4,
      near: { x: 660, y: 660, radius: 120 },
    });
    hand(20, 0);
    let most = 0;
    let total = 0;
    let was = 0;
    live(150, () => {
      world.store(Needs).forEach((needs) => (needs.play = 0.9));
      const now = readPleas(world, String).length;
      if (now > was) total += now - was;
      was = now;
      most = Math.max(most, now);
      return false;
    });
    expect(most).toBeLessThanOrEqual(2);
    expect(total).toBeGreaterThan(1);
    // Um pedido é um acontecimento, e não um balcão de reclamações.
    expect(total).toBeLessThan(10);
  });

  it('fechar o jogo no meio de um pedido não o apaga', () => {
    const { garden, world, id, hand, live, plea } = setting();
    calm(world, id);
    world.store(Needs).get(id)!.hunger = 0.6;
    hand(160, 0);
    live(8, () => plea() === PLEA.food);
    const reopened = reopenGarden(structuredClone(packGarden(garden.world)));
    expect(pleaOf(reopened.world, id)).toBe(PLEA.food);
  });
});
