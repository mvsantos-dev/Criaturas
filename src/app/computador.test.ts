import { beforeEach, describe, expect, it } from 'vitest';
import {
  CONCEPTS,
  KNOWN,
  NOUNS,
  WORD,
  WORD_TEXT,
  babble,
  isVerb,
  pictogram,
  subjects,
} from '@core';
import { Transform } from '@engine';
import {
  Creature,
  Emotions,
  Habits,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
  Words,
} from '@creatures';
import {
  Item,
  NoisesResource,
  SceneryResource,
  TerrainResource,
  isWaterAt,
  spawnBall,
  spawnFruit,
} from '@world';
import {
  ORDER,
  SpeechResource,
  computerView,
  orderOf,
  parse,
  pressKey,
  renameWord,
  spawnCreatures,
  speakTo,
  theMachine,
  toggleAuto,
  wordText,
  type Utterance,
} from '@simulation';
import { createGarden, FIXED_DT, packGarden, reopenGarden } from './garden';

/**
 * O COMPUTADOR, como o de 1996.
 *
 * Repetir até ela dizer certo; as setas; a palavra que você escreve; e depois a frase
 * digitada que ela obedece — ou não. O que se cobra é a volta inteira: da tela para a
 * cabeça dela, e da cabeça para o que ela faz.
 */
function setting(count = 1, seed = 7) {
  const garden = createGarden(seed);
  const { world, scheduler } = garden;
  const machine = theMachine(world)!;
  // A máquina no lugar mais seco do jardim, e árvore e pedra nenhuma em volta.
  const terrain = world.getResource(TerrainResource);
  const dryness = (x: number, y: number): number => {
    for (let r = 20; r < 300; r += 20) {
      for (let a = 0; a < 16; a++) {
        const turn = (a * Math.PI) / 8;
        if (isWaterAt(terrain, x + Math.cos(turn) * r, y + Math.sin(turn) * r)) return r;
      }
    }
    return 300;
  };
  let driest = 0;
  for (let y = 240; y < 1060; y += 40) {
    for (let x = 240; x < 1060; x += 40) {
      const dry = dryness(x, y);
      if (dry > driest) {
        driest = dry;
        Object.assign(machine, { x, y });
      }
    }
  }
  const scenery = world.getResource(SceneryResource);
  for (let i = scenery.length - 1; i >= 0; i--) {
    const piece = scenery[i]!;
    if (piece !== machine && Math.hypot(piece.x - machine.x, piece.y - machine.y) < 230)
      scenery.splice(i, 1);
  }
  spawnCreatures(world, count, {
    sex: 'none',
    ageFraction: 0.4,
    near: { x: machine.x, y: machine.y + 34, radius: 8 },
  });
  const ids: number[] = [];
  world.store(Creature).forEach((_tag, one) => ids.push(one));
  world.store(Item).forEach((_item, one) => world.destroyEntity(one));
  const fresh = (): void => {
    for (const id of ids) {
      if (!world.store(Creature).has(id)) continue;
      Object.assign(world.store(Needs).get(id)!, {
        hunger: 0.1,
        thirst: 0.1,
        energy: 1,
        play: 0.1,
      });
      Object.assign(world.store(Emotions).get(id)!, {
        fear: 0,
        pain: 0,
        stress: 0,
        sleepiness: 0,
        curiosity: 0.8,
      });
    }
  };
  fresh();
  const said: Utterance[] = [];
  const heard: string[] = [];
  const live = (seconds: number, until?: () => boolean): boolean => {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      scheduler.update(world, FIXED_DT);
      world.tick += 1;
      said.push(...world.getResource(SpeechResource).splice(0));
      for (const noise of world.getResource(NoisesResource).splice(0)) heard.push(noise.kind);
      if (until?.()) return true;
    }
    return false;
  };
  const id = ids[0]!;
  const words = (one = id) => world.store(Words).get(one)!;
  /** Fica diante da tela, prestando atenção. */
  const attend = (one = id): void => {
    const mind = world.store(Mind).get(one)!;
    Object.assign(mind, { intent: 'study', targetEntity: -1, commitment: 8, pause: 0 });
    mind.targetX = machine.x;
    mind.targetY = machine.y + 26;
  };
  world.store(Memory).get(id)!.record(subjects.player(), 0.9, 0.8);
  return { garden, world, machine, ids, id, live, said, heard, words, attend, fresh };
}

describe('a tela', () => {
  it('ensina os catorze verbos do original, na ordem dele, e mais três', () => {
    expect(CONCEPTS.slice(0, 14).map((word) => WORD_TEXT[word])).toEqual([
      'empurrar',
      'puxar',
      'parar',
      'sim',
      'não',
      'vir',
      'correr',
      'pegar',
      'largar',
      'o quê',
      'esquerda',
      'direita',
      'dormir',
      'olhar',
    ]);
    expect(CONCEPTS.every(isVerb)).toBe(true);
    expect(NOUNS.some(isVerb)).toBe(false);
    // Nenhuma palavra ficou de fora, e nenhuma está nas duas listas.
    expect([...CONCEPTS, ...NOUNS].sort((a, b) => a - b)).toEqual(WORD_TEXT.map((_t, i) => i));
  });

  it('cada verbo tem um desenho que se mexe', () => {
    for (const word of CONCEPTS) {
      const [a, b] = [pictogram(word, 0), pictogram(word, 1)];
      expect(a.filter(Boolean).length, WORD_TEXT[word]).toBeGreaterThan(30);
      expect(
        a.some((dot, i) => dot !== b[i]),
        WORD_TEXT[word],
      ).toBe(true);
    }
  });

  it('as setas dão a volta, para um lado e para o outro', () => {
    const { world, machine } = setting();
    pressKey(world, 'repeat');
    expect(machine.word).toBe(WORD.push);
    pressKey(world, 'next');
    expect(machine.word).toBe(WORD.pull);
    pressKey(world, 'back');
    pressKey(world, 'back');
    expect(machine.word).toBe(CONCEPTS.at(-1));
  });
});

describe('repetir até sair certo', () => {
  it('ela ouve, tenta, erra, e depois de algumas vezes diz a palavra inteira', () => {
    const { world, id, live, said, words, attend } = setting();
    const tries: string[] = [];
    let presses = 0;
    while (!words().knows(WORD.push) && presses < 20) {
      attend();
      pressKey(world, 'repeat');
      presses += 1;
      live(2);
      tries.push(
        ...said
          .splice(0)
          .filter((one) => one.speaker === id)
          .map((one) => one.text ?? 'CERTO'),
      );
    }
    expect(presses).toBeGreaterThan(2);
    expect(presses).toBeLessThan(12);
    // Antes de acertar, saiu torto.
    expect(tries[0]).not.toBe('empurrar');
    expect(tries).toContain('CERTO');
    expect(
      world
        .store(Memory)
        .get(id)!
        .episodes.some((one) => one.text.includes('empurrar')),
    ).toBe(true);
  });

  it('gaguejar melhora com o tempo', () => {
    expect(babble('empurrar', 0.1, 0)).toBe('rar…');
    expect(babble('empurrar', KNOWN, 0)).toBe('empurrar');
    expect(babble('empurrar', 0.55, 0.4)).not.toBe('empurrar');
  });

  it('só ensina quem está na frente da tela, e bem', () => {
    const { world, machine, words, id, live } = setting();
    world.store(Needs).get(id)!.hunger = 0.9;
    pressKey(world, 'repeat');
    expect(words().graspOf(WORD.push)).toBe(0);
    world.store(Needs).get(id)!.hunger = 0.1;
    world.store(Transform).get(id)!.x = machine.x + 220;
    live(1);
    pressKey(world, 'repeat');
    expect(words().graspOf(WORD.push)).toBe(0);
  });

  it('o barulho do botão chama quem está à toa por perto', () => {
    const { world, machine, ids, live, heard } = setting(6);
    for (const id of ids) {
      world.store(Transform).get(id)!.x += 130;
      world.store(Mind).get(id)!.intent = 'wander';
      world.store(Personality).get(id)!.curiosity = 1;
    }
    pressKey(world, 'next');
    const coming = ids.filter((id) => world.store(Mind).get(id)!.intent === 'study').length;
    expect(coming).toBeGreaterThan(0);
    live(6);
    expect(heard).toContain('key');
    const near = ids.filter((id) => {
      const at = world.store(Transform).get(id)!;
      return Math.hypot(at.x - machine.x, at.y - machine.y) < 78;
    });
    expect(near.length).toBeGreaterThan(0);
  });

  it('tocar na tela faz ela passar as palavras sozinha', () => {
    const { world, machine, live, attend, heard } = setting();
    expect(toggleAuto(world)).toBe(true);
    const shown = new Set<number>();
    live(22, () => (attend(), shown.add(machine.word), false));
    expect(shown.size).toBeGreaterThan(2);
    expect(heard).toContain('robot');
    expect(toggleAuto(world)).toBe(false);
  });
});

describe('elas também apertam', () => {
  it('quem já sabe uma palavra continua aprendendo sem você', () => {
    const { live, words, attend, fresh, heard } = setting();
    words().hear(WORD.push, 1);
    const learned = live(90, () => (fresh(), attend(), words().size > 2));
    expect(learned).toBe(true);
    expect(heard).toContain('key');
  });
});

describe('outra palavra para o mesmo desenho', () => {
  it('passa a se dizer assim, e quem sabia tem de aprender de novo', () => {
    const { world, words } = setting();
    words().hear(WORD.come, 1);
    expect(renameWord(world, WORD.come, '  Chega   aqui ')).toBe(true);
    expect(wordText(world, WORD.come)).toBe('chega aqui');
    expect(words().knows(WORD.come)).toBe(false);
    expect(parse(world, 'chega aqui').verb).toBe(WORD.come);
    // A de fábrica deixou de valer, e duas coisas não têm o mesmo nome.
    expect(parse(world, 'vem').verb).toBe(-1);
    expect(renameWord(world, WORD.run, 'chega aqui')).toBe(false);
  });

  it('apagada, a tela mostra só o desenho e não ensina', () => {
    const { world, words, attend, live } = setting();
    renameWord(world, WORD.push, '');
    attend();
    pressKey(world, 'repeat');
    live(1);
    expect(words().graspOf(WORD.push)).toBe(0);
    expect(computerView(world)!.text).toBe('');
  });
});

describe('a frase que você escreve', () => {
  let scene: ReturnType<typeof setting>;
  let at: { x: number; y: number };
  let name: string;
  beforeEach(() => {
    scene = setting();
    const here = scene.world.store(Transform).get(scene.id)!;
    at = { x: here.x + 10, y: here.y + 10 };
    name = scene.world.store(Identity).get(scene.id)!.name;
  });
  const teach = (...list: number[]): void => list.forEach((word) => scene.words().hear(word, 1));

  it('entende nome, verbo e coisa, do jeito que se fala', () => {
    const { world, id } = scene;
    const all = (text: string) => {
      const { who, verb, noun } = parse(world, text);
      return [who, verb, noun];
    };
    expect(all(`${name.toUpperCase()}, empurra a fruta!`)).toEqual([id, WORD.push, WORD.food]);
    expect(all('vem para casa')).toEqual([-1, WORD.come, WORD.home]);
    expect(all('para!')).toEqual([-1, WORD.stop, -1]);
    expect(all('o quê?')).toEqual([-1, WORD.what, -1]);
    expect(all('bebe água')).toEqual([-1, WORD.drink, WORD.water]);
    expect(parse(world, 'maçã').strange).toEqual(['maçã']);
  });

  it('quem não sabe a palavra só tenta repetir', () => {
    const { world, id } = scene;
    const heard = speakTo(world, `${name} dorme`, at);
    expect(heard.replies).toEqual([{ id, how: 'puzzled' }]);
    expect(orderOf(world, id)).toBe(ORDER.none);
    expect(world.getResource(SpeechResource).some((one) => one.text && one.text !== 'dormir')).toBe(
      true,
    );
  });

  it('sabendo, ela vai: "empurrar fruta" é comer, como no original', () => {
    const { world, id, live } = scene;
    teach(WORD.push, WORD.food);
    const spot = world.store(Transform).get(id)!;
    const fruit = spawnFruit(world, spot.x + 60, spot.y, { toxic: false, variant: 0 });
    world.store(Needs).get(id)!.hunger = 0.5;
    expect(speakTo(world, 'empurrar fruta', at).replies[0]!.how).toBe('did');
    expect(orderOf(world, id)).toBe(ORDER.eat);
    expect(live(12, () => !world.store(Item).has(fruit))).toBe(true);
  });

  it('"direita" é a direita da sua tela', () => {
    const { world, id, live } = scene;
    teach(WORD.right);
    const from = { ...world.store(Transform).get(id)! };
    speakTo(world, 'direita', at);
    live(3);
    const to = world.store(Transform).get(id)!;
    expect(to.x - to.y).toBeGreaterThan(from.x - from.y + 30);
  });

  it('com medo de você, entende e não vai', () => {
    const { world, id } = scene;
    teach(WORD.come);
    world.store(Memory).get(id)!.record(subjects.player(), -1, 1);
    world.store(Memory).get(id)!.record(subjects.player(), -1, 1);
    const reply = speakTo(world, 'vem', at).replies[0]!;
    expect(reply.how).toBe('refused');
    expect(reply.why).toBe('distrust');
  });

  it('"sim" e "não" falam da última coisa que ela fez', () => {
    const { world, id } = scene;
    teach(WORD.yes, WORD.no);
    const value = () => [...world.store(Habits).get(id)!.value];
    world.store(Mind).get(id)!.intent = 'play';
    const before = value();
    expect(speakTo(world, 'sim', at).replies[0]!.how).toBe('praised');
    const praised = value();
    expect(Math.max(...praised.map((one, i) => one - before[i]!))).toBeGreaterThan(0.03);
    world.store(Mind).get(id)!.intent = 'play';
    speakTo(world, 'não', at);
    expect(Math.min(...value().map((one, i) => one - praised[i]!))).toBeLessThan(-0.03);
  });

  it('"o quê?" faz ela contar, com as palavras que tem', () => {
    const { world, id } = scene;
    teach(WORD.what, WORD.play);
    world.store(Mind).get(id)!.intent = 'play';
    speakTo(world, 'o quê?', at);
    expect(world.getResource(SpeechResource).at(-1)!.words).toEqual([WORD.play]);
    teach(WORD.toy);
    speakTo(world, 'o quê?', at);
    expect(world.getResource(SpeechResource).at(-1)!.words).toEqual([WORD.play, WORD.toy]);
  });

  it('um nome novo, com a coisa debaixo da mão, vira pergunta', () => {
    const { world } = scene;
    spawnFruit(world, at.x, at.y, { toxic: false, variant: 0 });
    expect(speakTo(world, 'maçã', at).naming).toEqual({ word: WORD.food, text: 'maçã' });
  });

  it('chamada pelo nome, só ela vem; e a bola tem nome', () => {
    const { world, id } = scene;
    spawnBall(world, at.x + 30, at.y);
    teach(WORD.play, WORD.toy);
    expect(speakTo(world, name, at).replies.map((one) => one.id)).toEqual([id]);
    expect(orderOf(world, id)).toBe(ORDER.come);
    speakTo(world, `${name} brinca com a bola`, at);
    expect(orderOf(world, id)).toBe(ORDER.play);
  });
});

it('guardado no meio da aula, reabre igual', () => {
  const { garden, world, attend, live } = setting(3);
  renameWord(world, WORD.pull, 'arrastar');
  attend();
  pressKey(world, 'repeat');
  live(0.5);
  const reopened = reopenGarden(structuredClone(packGarden(world)));
  expect(wordText(reopened.world, WORD.pull)).toBe('arrastar');
  const run = (one: typeof garden): string => {
    for (let i = 0; i < 400; i++) {
      one.scheduler.update(one.world, FIXED_DT);
      one.world.tick += 1;
    }
    return JSON.stringify(packGarden(one.world), (_key, value: unknown) =>
      ArrayBuffer.isView(value) ? Array.from(value as Float32Array) : value,
    );
  };
  expect(run(reopened) === run(garden)).toBe(true);
});
