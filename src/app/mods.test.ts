import { describe, expect, it } from 'vitest';
import {
  BIOME,
  CHEM,
  PLAIN_RULES,
  WORD,
  createRng,
  readMod,
  subjects,
  writeMod,
  type ModPack,
} from '@core';
import { strangerGenome } from '@genetics';
import { Creature, Identity, Memory, Mind, Needs, spawnCreature } from '@creatures';
import {
  BiomeResource,
  Item,
  ModsResource,
  biomeAt,
  modRules,
  modThing,
  spawnFruit,
  spawnGift,
} from '@world';
import {
  Blood,
  CRAFT,
  PACKS_MOST,
  RegionsResource,
  addMod,
  craftOf,
  offerItem,
  placeModThing,
  readMods,
  removeMod,
  setMod,
  wordText,
} from '@simulation';
import doceria from '../assets/mods/doceria.json?raw';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

function step({ world, scheduler }: Garden, seconds: number): void {
  for (let i = 0; i < seconds * 20; i++) {
    scheduler.update(world, 1 / 20);
    world.tick += 1;
  }
}

const sheet = (more: object): string =>
  JSON.stringify({ formato: 'criaturas-mod', versao: 1, nome: 'Teste', autor: 'eu', ...more });
const dot = { tipo: 'comida', nome: 'bolo', desenho: ['aa', 'aa'], cores: { a: '#f00' } };
const must = (text: string): ModPack => {
  const { pack, problems } = readMod(text);
  expect(problems).toEqual([]);
  return pack!;
};

function garden() {
  const one = createGarden(5);
  const { world } = one;
  world.getResource(RegionsResource).lifted.fill(1);
  const id = spawnCreature(world, 600, 620, {
    genome: strangerGenome(createRng(40)),
    ageFraction: 0.35,
    sex: 'none',
  });
  step(one, 0.1);
  return { one, world, id };
}
const variantOf = (world: Garden['world'], name: string): number =>
  readMods(world)
    .flatMap((mod) => mod.things)
    .find(({ thing }) => thing.name === name)!.variant;
const count = (world: Garden['world'], test: (item: Item) => boolean): number => {
  let found = 0;
  world.store(Item).forEach((item) => void (test(item) && (found += 1)));
  return found;
};

describe('LER UM MOD', () => {
  it('o exemplo que vem no jogo está certo, e vai e volta igual', () => {
    const pack = must(doceria);
    expect(pack.things.map((thing) => thing.the)).toEqual([
      'o brigadeiro',
      'o sorvete',
      'o brócolis',
      'o cobertor',
    ]);
    expect(pack.things[1]).toMatchObject({ biome: BIOME.snow, effect: CHEM.eucalyptus });
    expect(must(writeMod(pack))).toEqual(pack);
    const full = must(
      sheet({
        coisas: [dot],
        palavras: { comer: 'nhac', 'o quê': 'uai' },
        regras: { fome: 0.5, mutação: 3 },
        criaturas: ['abcdefghijklmnopqrstuvwxyz'],
      }),
    );
    expect(full.rules).toEqual({ ...PLAIN_RULES, hunger: 0.5, mutation: 3 });
    expect(must(writeMod(full))).toEqual(full);
  });

  it('quem erra fica sabendo onde, e o resto do mod se aproveita', () => {
    const { pack, problems } = readMod(
      sheet({
        coisas: [
          { ...dot, alimeta: 2, alimenta: '1', efeito: 'voar', alegra: 9 },
          { ...dot, nome: 'torta', desenho: ['ab'] },
          { ...dot, nome: 'pão', tipo: 'arma' },
          { ...dot, nome: 'suco', desenho: Array(17).fill('a') },
          { ...dot, nome: 'nada', desenho: ['..'] },
          { ...dot, nome: 'chá', cores: { a: 'vermelho' } },
          { ...dot },
          7,
        ],
        palavras: { voar: 'fly', comer: 3 },
        regras: { gravidade: 2, fome: 100 },
        nomes: 'Ana',
      }),
    );
    expect(pack!.things.map((thing) => thing.name)).toEqual(['bolo', 'torta']);
    expect(pack!.things[0]).toMatchObject({ feeds: 1, effect: -1, joy: 1 });
    expect(pack!.rules.hunger).toBe(4);
    const all = problems.join('\n');
    for (const clue of ['alimeta', 'sem aspas', 'efeito', 'cor de b', 'tipo', '17', 'vazio']) {
      expect(all).toContain(clue);
    }
    for (const clue of ['#5b3420', 'duas coisas', 'coisa 8', 'gravidade', '"voar"', 'nomes']) {
      expect(all).toContain(clue);
    }
  });

  it('nada do que vier de fora derruba o jogo', () => {
    const wrong = [
      '',
      'oi',
      '[]',
      'null',
      '{"formato":"criaturas-mod"}',
      sheet({}),
      sheet({ versao: 2, coisas: [dot] }),
      sheet({ coisas: { length: 3 } }),
      sheet({ nome: {} }),
      `{"formato":"criaturas-mod","nome":"x","__proto__":{"coisas":[1]}}`,
      sheet({ regras: { constructor: 2, toString: 1 } }),
      sheet({ coisas: [{ ...dot, desenho: Array(120000).fill('') }] }),
      'x'.repeat(500_000),
    ];
    for (const text of wrong) {
      const { pack, problems } = readMod(text);
      expect(pack, text.slice(0, 60)).toBeNull();
      expect(problems.length).toBeGreaterThan(0);
    }
    expect(readMod('{\n "a": 1,\n "b": \n}').problems[0]).toMatch(/JSON/);
    // Letra ao contrário, controle e etiqueta de HTML não chegam à tela.
    const { pack } = readMod(sheet({ nome: '\u202Egro<b>\u0007', coisas: [dot] }));
    expect(pack!.name).toBe('grob');
    // O Bloco de Notas põe uma marca invisível na frente.
    expect(readMod(`\uFEFF${sheet({ coisas: [dot] })}`).pack).not.toBeNull();
  });
});

describe('UM MOD NO JARDIM', () => {
  it('sem mod ligado, a fila de acasos é a mesma de sempre', () => {
    const [plain, off] = [garden(), garden()];
    addMod(off.world, must(doceria));
    setMod(off.world, readMods(off.world)[0]!.pack.id, false);
    for (const { one, world } of [plain, off]) {
      for (let i = 0; i < 30; i++) spawnFruit(world, 500 + i * 6, 640);
      spawnGift(world, 640, 640);
      step(one, 4);
    }
    const things = ({ world }: typeof plain): unknown[] => {
      const all: unknown[] = [];
      world.store(Item).forEach((item) => all.push([item.kind, item.variant, item.freshness]));
      return all;
    };
    expect(things(off)).toEqual(things(plain));
    expect(off.world.rng.next()).toBe(plain.world.rng.next());
  });

  it('os doces caem das árvores, cada um no seu lugar, e as frutas continuam', () => {
    const { world } = garden();
    addMod(world, must(doceria));
    const biomes = world.getResource(BiomeResource);
    const ice = variantOf(world, 'sorvete');
    const seen = new Map<number, number>();
    const spots = Array.from({ length: 900 }, (_, i) => [(i * 137) % 1300, (i * 211) % 1300]);
    for (const [x, y] of spots as [number, number][]) {
      const item = world.store(Item).get(spawnFruit(world, x, y, { toxic: false }))!;
      if (item.variant === ice) expect(biomeAt(biomes, x, y)).toBe(BIOME.snow);
      seen.set(item.variant, (seen.get(item.variant) ?? 0) + 1);
    }
    expect(seen.get(variantOf(world, 'brigadeiro'))!).toBeGreaterThan(100);
    expect(seen.get(ice)!).toBeGreaterThan(10);
    expect(seen.get(0)!).toBeGreaterThan(100);
    // Nenhum mod, por mais guloso, apaga as frutas da casa.
    addMod(world, must(sheet({ coisas: [{ ...dot, frequencia: 5 }] })));
    let own = 0;
    for (let i = 0; i < 400; i++) {
      const id = spawnFruit(world, 650, 650, { toxic: false });
      if (world.store(Item).get(id)!.variant < 40) own += 1;
    }
    expect(own).toBeGreaterThan(70);
  });

  it('o brigadeiro alegra, dá sono, e ela lembra; do brócolis ela não quer saber', () => {
    const { world, id } = garden();
    addMod(world, must(doceria));
    const needs = world.store(Needs).get(id)!;
    const give = (name: string): boolean => {
      needs.hunger = 0.9;
      const at = { x: 600, y: 620 };
      const item = spawnFruit(world, at.x, at.y, { variant: variantOf(world, name), toxic: false });
      return offerItem(world, item, id);
    };
    expect(give('brigadeiro')).toBe(true);
    // Enche menos que uma fruta.
    expect(needs.hunger).toBeCloseTo(0.9 - 0.3 * 0.4);
    expect(world.store(Blood).get(id)!.level[CHEM.melatonin]).toBeGreaterThan(0.3);
    const memory = world.store(Memory).get(id)!;
    expect(memory.valenceOf(subjects.food(variantOf(world, 'brigadeiro')))).toBeGreaterThan(0.2);
    expect(memory.episodes.some((one) => one.text.includes('Provei um brigadeiro'))).toBe(true);
    for (let i = 0; i < 4; i++) give('brócolis');
    expect(memory.valenceOf(subjects.food(variantOf(world, 'brócolis')))).toBeLessThan(0.1);
    expect(readMods(world)[0]!.things[0]!.fans).toBeGreaterThan(0);
  });

  it('o cobertor é macio: ensina o abraço, como o ursinho', () => {
    const { world } = garden();
    addMod(world, must(doceria));
    expect(craftOf(world, variantOf(world, 'cobertor'))).toBe(CRAFT.cuddle);
    expect(placeModThing(world, variantOf(world, 'cobertor'), 650, 650)).toBe('placed');
    for (let i = 0; i < 9; i++) placeModThing(world, variantOf(world, 'cobertor'), 650, 650);
    expect(placeModThing(world, variantOf(world, 'cobertor'), 650, 650)).toBe('full');
    expect(placeModThing(world, 239, 650, 650)).toBe('nowhere');
  });

  it('desligar desfaz tudo, menos o que elas viveram', () => {
    const { world, id } = garden();
    const text = sheet({
      coisas: [dot],
      nomes: ['Quindim'],
      palavras: { comer: 'nhac', beber: 'glub' },
      regras: { fome: 0.5 },
    });
    addMod(world, must(text));
    const [mod] = readMods(world);
    const variant = mod!.things[0]!.variant;
    const subject = subjects.food(variant);
    world.store(Memory).get(id)!.record(subject, 0.8, 0.9);
    placeModThing(world, variant, 650, 650);
    expect(wordText(world, WORD.eat)).toBe('nhac');
    expect(modRules(world).hunger).toBe(0.5);
    const names = (): string[] =>
      Array.from({ length: 12 }, (_, i) => {
        const born = spawnCreature(world, 500 + i * 9, 700, { ageFraction: 0.3 });
        return world.store(Identity).get(born)!.name;
      });
    expect(names()).toContain('Quindim');

    setMod(world, mod!.pack.id, false);
    expect(count(world, (item) => item.variant === variant)).toBe(0);
    expect(wordText(world, WORD.eat)).toBe('comer');
    expect(modRules(world)).toEqual(PLAIN_RULES);
    expect(world.store(Memory).get(id)!.valenceOf(subject)).toBeGreaterThan(0.5);
    expect(modThing(world, variant)!.one).toBe('um bolo');

    setMod(world, mod!.pack.id, true);
    expect(readMods(world)[0]!.things[0]!.variant).toBe(variant);
    // Tirado de vez, o número dele será de outra coisa: a opinião não pode ficar.
    removeMod(world, mod!.pack.id);
    expect(world.store(Memory).get(id)!.knows(subject)).toBe(false);
    expect(wordText(world, WORD.drink)).toBe('beber');
    expect(readMods(world)).toEqual([]);
  });

  it('abrir de novo atualiza sem trocar o número do que continua', () => {
    const { world } = garden();
    expect(addMod(world, must(sheet({ coisas: [dot] })))).toBe('added');
    const before = variantOf(world, 'bolo');
    const jam = { ...dot, nome: 'geleia' };
    expect(addMod(world, must(sheet({ coisas: [jam, { ...dot, alimenta: 3 }] })))).toBe('updated');
    expect(readMods(world)).toHaveLength(1);
    expect(variantOf(world, 'bolo')).toBe(before);
    expect(modThing(world, before)!.feeds).toBe(3);
    expect(variantOf(world, 'geleia')).not.toBe(before);
    for (let i = 0; i < PACKS_MOST - 1; i++) {
      expect(addMod(world, must(sheet({ nome: `Outro ${i}`, coisas: [dot] })))).toBe('added');
    }
    expect(addMod(world, must(sheet({ nome: 'Demais', coisas: [dot] })))).toBe('full');
    const slots = world.getResource(ModsResource).packs.flatMap((one) => one.slots);
    expect(new Set(slots).size).toBe(slots.length);
  });

  it('a regra da fome vale no corpo delas', () => {
    const hunger = (rate: number): number => {
      const { one, world, id } = garden();
      addMod(world, must(sheet({ nomes: ['Ana'], regras: { fome: rate } })));
      const needs = world.store(Needs).get(id)!;
      needs.hunger = 0.1;
      step(one, 3);
      return needs.hunger - 0.1;
    };
    expect(hunger(4) / hunger(1)).toBeCloseTo(4, 1);
  });

  it('o jardim guardado leva os mods junto, e continua igualzinho', () => {
    const { one, world } = garden();
    addMod(world, must(doceria));
    for (let i = 0; i < 8; i++) spawnFruit(world, 560 + i * 16, 660);
    step(one, 3);
    const again = reopenGarden(structuredClone(packGarden(world)));
    expect(readMods(again.world)).toEqual(readMods(world));
    const run = (g: Garden): string => {
      step(g, 20);
      const plain = (_key: string, value: unknown): unknown =>
        ArrayBuffer.isView(value) ? Array.from(value as Float32Array) : value;
      return JSON.stringify(packGarden(g.world), plain);
    };
    expect(run(again) === run(one)).toBe(true);
    let alive = 0;
    world.store(Creature).forEach((_tag, id) => {
      if (world.store(Mind).has(id)) alive += 1;
    });
    expect(alive).toBeGreaterThan(0);
  });
});
