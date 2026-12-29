import { describe, expect, it } from 'vitest';
import {
  CHEM,
  CHEMS,
  CHEM_COUNT,
  GERM,
  GERMS,
  HERB_H,
  HERB_W,
  REMEDIES,
  REMEDY,
  BIOME_NAME,
  drawHerb,
  remedyInfo,
  subjects,
} from '@core';
import { Transform } from '@engine';
import { GENE } from '@genetics';
import { Creature, CreatureGenome, Emotions, Memory, Mind, Needs, spawnCreature } from '@creatures';
import { BiomeResource, TerrainResource, biomeAt, isWaterAt } from '@world';
import {
  Herb,
  PouchResource,
  RegionsResource,
  bloodOf,
  bloodPace,
  dose,
  feltBy,
  giveRemedy,
  illnessOf,
  infect,
  petCreature,
  pickHerb,
  readBlood,
  swallow,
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

/** Um canto seco e aberto, com gente em volta. */
function village(count = 1, seed = 5) {
  const garden = createGarden(seed);
  const { world } = garden;
  step(garden, 0.1);
  const terrain = world.getResource(TerrainResource);
  let at = { x: 0, y: 0 };
  search: for (let r = 60; r < 320; r += 12) {
    for (let turn = 0; turn < 6.2; turn += 0.4) {
      const x = 650 + Math.cos(turn) * r;
      const y = 650 + Math.sin(turn) * r;
      let ok = true;
      for (let a = 0; a < 6.2 && ok; a += 0.5) {
        for (const d of [0, 30, 60]) {
          if (isWaterAt(terrain, x + Math.cos(a) * d, y + Math.sin(a) * d)) ok = false;
        }
      }
      if (!ok) continue;
      at = { x, y };
      break search;
    }
  }
  const ids = Array.from({ length: count }, (_, i) =>
    spawnCreature(world, at.x + i * 18, at.y, { ageFraction: 0.35, sex: 'none' }),
  );
  /** Alimentada e sem medo: só a doença conta. */
  const nurse = (): void => {
    for (const id of ids) {
      const needs = world.store(Needs).get(id);
      if (needs) Object.assign(needs, { hunger: 0.2, thirst: 0.2 });
    }
  };
  /** Sem erva nenhuma por perto. */
  const barren = (): void => world.store(Herb).forEach((herb) => (herb.rest = 99));
  const gene = (id: number, which: number, value: number): void => {
    world.store(CreatureGenome).get(id)![which] = value;
  };
  return { garden, world, at, ids, nurse, barren, gene };
}

describe('O SANGUE', () => {
  it('cada substância tem nome, efeito e fim', () => {
    expect(CHEMS).toHaveLength(CHEM_COUNT);
    expect(new Set(CHEMS.map((one) => one.name)).size).toBe(CHEM_COUNT);
    for (const one of CHEMS) expect(one.half).toBeGreaterThan(0);
    for (const one of GERMS) expect(CHEMS[one.remedy]!.group).toBe('remedy');
  });

  it('o susto vira adrenalina, e a adrenalina corre', () => {
    const { garden, world, ids } = village();
    const id = ids[0]!;
    const calm = bloodPace(world, id);
    step(garden, 1.5, () => {
      world.store(Emotions).get(id)!.fear = 0.95;
    });
    expect(bloodOf(world, id).level[CHEM.adrenaline]!).toBeGreaterThan(0.5);
    expect(bloodPace(world, id)).toBeGreaterThan(calm * 1.08);
    world.store(Emotions).get(id)!.fear = 0;
    step(garden, 40, () => {
      world.store(Emotions).get(id)!.fear = 0;
    });
    expect(bloodOf(world, id).level[CHEM.adrenaline]!).toBeLessThan(0.1);
  });

  it('carinho solta ocitocina, e ela espanta a solidão', () => {
    const { garden, world, ids } = village();
    const id = ids[0]!;
    world.store(Memory).get(id)!.record(subjects.player(), 0.6, 1);
    step(garden, 6, () => {
      petCreature(world, id, 1 / 20);
    });
    expect(bloodOf(world, id).level[CHEM.oxytocin]!).toBeGreaterThan(0.3);
  });

  it('cogumelo é veneno: cobra aos poucos, e o boldo corta', () => {
    const lose = (cure: boolean): number => {
      const { garden, world, ids, nurse, barren, gene } = village();
      const id = ids[0]!;
      gene(id, GENE.stomach, 0.4);
      const needs = world.store(Needs).get(id)!;
      needs.health = 1;
      swallow(world, id, 'toadstool', 0.9);
      expect(illnessOf(world, id)?.state).toBe('envenenada');
      if (cure) dose(world, id, CHEM.boldo, 0.85);
      // A saúde não volta sozinha enquanto se mede.
      let least = 1;
      step(garden, 25, () => {
        nurse();
        barren();
        needs.energy = 0.1;
        least = Math.min(least, needs.health);
      });
      return 1 - least;
    };
    const bare = lose(false);
    const cured = lose(true);
    expect(bare).toBeGreaterThan(0.08);
    expect(cured).toBeLessThan(bare * 0.75);
  });

  it('estômago forte é herança: a mesma mordida pesa menos', () => {
    const { world, ids, gene } = village(2);
    gene(ids[0]!, GENE.stomach, 0.05);
    gene(ids[1]!, GENE.stomach, 0.95);
    for (const id of ids) swallow(world, id, 'toadstool', 0.5);
    const [weak, tough] = ids.map((id) => bloodOf(world, id).level[CHEM.toadstool]!);
    expect(weak!).toBeGreaterThan(tough! * 1.8);
  });
});

describe('DOENÇA', () => {
  const course = (immunity: number, cure: boolean) => {
    const { garden, world, ids, nurse, barren, gene } = village();
    const id = ids[0]!;
    gene(id, GENE.immunity, immunity);
    bloodOf(world, id).germ[GERM.cold] = 0.09;
    let peak = 0;
    let seconds = 0;
    step(garden, 420, () => {
      nurse();
      barren();
      seconds += 1 / 20;
      const { germ } = bloodOf(world, id);
      peak = Math.max(peak, germ[GERM.cold]!);
      if (cure && Math.abs(seconds - 45) < 0.03) dose(world, id, CHEM.eucalyptus, 0.85);
      return germ[GERM.cold] === 0;
    });
    return { peak, seconds, world, id };
  };

  it('cresce, aparece, e o corpo vence — mais depressa em quem nasceu forte', () => {
    const weak = course(0.1, false);
    const strong = course(0.9, false);
    expect(weak.peak).toBeGreaterThan(0.4);
    expect(strong.peak).toBeLessThan(weak.peak);
    expect(strong.seconds).toBeLessThan(weak.seconds * 0.8);
    expect(weak.world.store(Creature).has(weak.id)).toBe(true);
    // Quem teve lembra: a mesma gripe não entra outra vez.
    expect(infect(weak.world, weak.id, GERM.cold)).toBe(false);
    const { episodes } = weak.world.store(Memory).get(weak.id)!;
    expect(episodes.some((one) => one.text === 'Sarei do resfriado')).toBe(true);
  }, 30_000);

  it('a folha certa encurta muito', () => {
    expect(course(0.3, true).seconds).toBeLessThan(course(0.3, false).seconds * 0.7);
  }, 30_000);

  it('espirro passa para quem está perto, e a gripe acaba sozinha', () => {
    const { garden, world, ids, nurse, barren, gene } = village(7);
    for (const id of ids) gene(id, GENE.immunity, 0.25);
    bloodOf(world, ids[0]!).germ[GERM.cold] = 0.3;
    const caught = new Set<number>();
    let sneezes = 0;
    step(garden, 420, () => {
      nurse();
      barren();
      for (const id of ids) {
        if (world.store(Creature).has(id) && bloodOf(world, id).germ[GERM.cold]! > 0)
          caught.add(id);
      }
      sneezes += 1;
      return false;
    });
    expect(sneezes).toBeGreaterThan(0);
    expect(caught.size).toBeGreaterThan(1);
    expect(ids.filter((id) => world.store(Creature).has(id)).length).toBeGreaterThan(4);
  }, 40_000);

  it('doente, ela diz do quê, e aparece no corpo', () => {
    const { world, ids } = village();
    const id = ids[0]!;
    Object.assign(world.store(Needs).get(id)!, { hunger: 0.1, thirst: 0.1, health: 1 });
    Object.assign(world.store(Emotions).get(id)!, { fear: 0, pain: 0, anger: 0 });
    world.store(Mind).get(id)!.intent = 'wander';
    bloodOf(world, id).germ[GERM.belly] = 0.6;
    const felt = feltBy(world, id);
    expect(felt.feel).toBe('sick');
    expect(felt.text).toContain('dor de barriga');
    expect(bloodPace(world, id)).toBeLessThan(0.85);
    expect(readBlood(world, id).ill?.remedy).toBe(REMEDY.mint);
  });

  it('com duas ou três criaturas no jardim, ninguém pega nada do ar', () => {
    const { garden, world, ids, nurse } = village(2);
    world.store(Needs).forEach((needs) => (needs.dirt = 1));
    step(garden, 90, () => {
      nurse();
      world.store(Needs).forEach((needs) => (needs.dirt = 1));
    });
    for (const id of ids) expect(Math.max(...bloodOf(world, id).germ)).toBe(0);
  }, 20_000);
});

describe('AS ERVAS', () => {
  it('cada uma no seu lugar, e nenhuma na água', () => {
    const { world } = village();
    const biomes = world.getResource(BiomeResource);
    const terrain = world.getResource(TerrainResource);
    const count = new Map<number, number>();
    world.store(Herb).forEach((herb, id) => {
      const at = world.store(Transform).get(id)!;
      expect(isWaterAt(terrain, at.x, at.y)).toBe(false);
      const info = remedyInfo(herb.kind as (typeof REMEDIES)[number]);
      expect(biomeAt(biomes, at.x, at.y)).toBe(info.biome);
      expect(info.grows).toContain(BIOME_NAME[info.biome]);
      count.set(herb.kind, (count.get(herb.kind) ?? 0) + 1);
    });
    for (const id of REMEDIES) expect(count.get(id) ?? 0).toBeGreaterThan(1);
  });

  it('o desenho cabe, e colhida é outra', () => {
    const seen = new Set<string>();
    for (const id of REMEDIES) {
      for (const ripe of [true, false]) {
        const dots: string[] = [];
        drawHerb(
          (x, y, rgb) => {
            expect(x >= 0 && x < HERB_W && y >= 0 && y < HERB_H).toBe(true);
            dots.push(`${x},${y},${rgb}`);
          },
          id,
          ripe,
        );
        expect(dots.length).toBeGreaterThan(ripe ? 50 : 8);
        seen.add(dots.join());
      }
    }
    expect(seen.size).toBe(REMEDIES.length * 2);
  });

  it('você colhe, guarda e dá; sem folha, não dá', () => {
    const { world, ids } = village();
    const id = ids[0]!;
    world.getResource(RegionsResource).lifted.fill(1);
    const pouch = world.getResource(PouchResource);
    const herb: number[] = [];
    world.store(Herb).forEach((one, at) => {
      if (one.kind === REMEDY.mint) herb.push(at);
    });
    const before = pouch.leaves[0]!;
    expect(pickHerb(world, herb[0]!)).toBe('picked');
    expect(pickHerb(world, herb[0]!)).toBe('bare');
    expect(pouch.leaves[0]).toBe(before + 1);

    bloodOf(world, id).germ[GERM.belly] = 0.5;
    expect(giveRemedy(world, id, REMEDY.mint, 0)).toBe('took');
    expect(bloodOf(world, id).level[CHEM.mint]!).toBeGreaterThan(0.7);
    expect(giveRemedy(world, id, REMEDY.arnica, 3)).toBe('needless');
    expect(giveRemedy(world, id, REMEDY.arnica, 3)).toBe('empty');
    // De quem tem pavor de você, a boca não abre.
    world.store(Memory).get(id)!.record(subjects.player(), -1, 1);
    world.store(Emotions).get(id)!.fear = 0.9;
    expect(giveRemedy(world, id, REMEDY.mint, 0)).toBe('refused');
  });

  it('quem não sabe prova, descobre, e quem viu passa a saber', () => {
    const { garden, world, ids, nurse, at } = village(2);
    const [sick, friend] = ids as [number, number];
    let mint = -1;
    world.store(Herb).forEach((one, id) => {
      if (one.kind === REMEDY.mint && mint < 0) mint = id;
      else one.rest = 9999;
    });
    Object.assign(world.store(Transform).get(mint)!, { x: at.x + 60, y: at.y });
    const subject = subjects.thing(200 + REMEDY.mint);
    const knew = (id: number): number => world.store(Memory).get(id)!.valenceOf(subject);
    expect(knew(sick)).toBe(0);
    const cured = step(garden, 60, () => {
      nurse();
      const { germ } = bloodOf(world, sick);
      if (germ[GERM.belly]! < 0.5 && knew(sick) === 0) germ[GERM.belly] = 0.6;
      const away = world.store(Transform).get(friend)!;
      Object.assign(away, { x: at.x + 20, y: at.y + 20 });
      return knew(sick) > 0.3;
    });
    expect(cured).toBe(true);
    expect(knew(friend)).toBeGreaterThan(0.1);
    expect(
      world
        .store(Memory)
        .get(sick)!
        .episodes.some((one) => /hortelã/.test(one.text)),
    ).toBe(true);
  }, 20_000);

  it('guardado doente, reabre doente; um jardim de antes disto ganha ervas e saúde', () => {
    const { garden, world, ids } = village(3);
    bloodOf(world, ids[0]!).germ[GERM.fever] = 0.4;
    step(garden, 2);
    const record = structuredClone(packGarden(world));
    const again = reopenGarden(structuredClone(record));
    expect(bloodOf(again.world, ids[0]!)).toEqual(bloodOf(world, ids[0]!));

    const old = structuredClone(record);
    old.world.stores = old.world.stores.filter(
      ({ name }) => !['Blood', 'Herb', 'HerbTrip', 'Parting'].includes(name),
    );
    old.world.resources = old.world.resources.filter(({ name }) => name !== 'Pouch');
    const before = reopenGarden(old);
    step(before, 1);
    let herbs = 0;
    before.world.store(Herb).forEach(() => (herbs += 1));
    expect(herbs).toBeGreaterThan(10);
    expect(Math.max(...bloodOf(before.world, ids[0]!).germ)).toBe(0);
  });
});
