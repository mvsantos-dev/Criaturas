import { describe, expect, it } from 'vitest';
import {
  MEANING,
  Reader,
  WORD,
  Writer,
  createRng,
  createTongue,
  findInPng,
  fromCode,
  hideInPng,
  isPng,
  isRude,
  subjects,
  toCode,
} from '@core';
import { GENE_COUNT, randomGenome, setRarity, strangerGenome } from '@genetics';
import {
  Bio,
  Creature,
  CreatureGenome,
  Emotions,
  Identity,
  Memory,
  Tongue,
  Words,
  spawnCreature,
} from '@creatures';
import {
  RegionsResource,
  RegistryResource,
  craftsOf,
  findCode,
  issuePassport,
  keepHair,
  nameGarden,
  openPassport,
  passportOf,
  personOf,
  readLab,
  readLife,
  readMail,
  readPassport,
  sendAway,
  welcome,
  writePassport,
  type Passport,
} from '@simulation';
import { createGarden, packGarden, reopenGarden, type Garden } from './garden';

function step({ world, scheduler }: Garden, seconds: number): void {
  for (let i = 0; i < seconds * 20; i++) {
    scheduler.update(world, 1 / 20);
    world.tick += 1;
  }
}

function garden(seed: number, count = 3) {
  const made = createGarden(seed);
  const { world } = made;
  world.getResource(RegionsResource).lifted.fill(1);
  const ids = Array.from({ length: count }, (_, i) =>
    spawnCreature(world, 600 + i * 26, 620, {
      genome: strangerGenome(createRng(seed * 31 + i)),
      ageFraction: 0.35,
      sex: 'none',
    }),
  );
  step(made, 0.1);
  return { made, world, ids };
}

const sample = (): Passport => ({
  uid: 0xdeadbeef,
  name: 'Açaí',
  genome: Array.from(randomGenome(createRng(3))),
  generation: 812,
  sex: 'F',
  age: 0.4,
  words: [0.9, 0.2, 1],
  crafts: [1, 0, 0.5, 0],
  sounds: { open: 'mnl', vowels: 'ao', close: 'n' },
  tongue: ['lalo', '', 'momon'],
  stamps: ['jardim de Dengo', 'Quintal da Lia'],
});

describe('O PASSAPORTE', () => {
  it('vai e volta inteiro, e cabe numa mensagem', () => {
    const one = sample();
    const code = writePassport(one);
    expect(code.length).toBeLessThan(420);
    expect(code).toMatch(/^[\w-]+$/);
    const back = openPassport(code)!;
    expect(back).toMatchObject({
      uid: one.uid,
      name: one.name,
      generation: 812,
      sex: 'F',
      sounds: one.sounds,
      stamps: one.stamps,
    });
    back.genome.forEach((gene, i) => expect(gene).toBeCloseTo(one.genome[i]!, 1));
    expect(back.tongue.slice(0, 3)).toEqual(['lalo', '', 'momon']);
    // Escrever o que se leu dá o mesmo código: nada se perde a cada viagem.
    expect(writePassport(openPassport(writePassport(back))!)).toBe(writePassport(back));
  });

  it('acha o código no meio de uma mensagem', () => {
    const code = writePassport(sample());
    expect(findCode(`olha quem vai te visitar! https://x.app/#visita=${code} cuida bem`)).toBe(
      code,
    );
    expect(findCode(`  ${code}\n`)).toBe(code);
    expect(findCode('oi, tudo bem?')).toBeNull();
  });

  it('cortado, trocado ou inventado, não abre', () => {
    const code = writePassport(sample());
    expect(openPassport(code.slice(0, -3))).toBeNull();
    expect(openPassport(code.slice(0, 20) + 'x' + code.slice(21))).toBeNull();
    expect(openPassport('')).toBeNull();
    expect(openPassport('a'.repeat(5000))).toBeNull();
    const rng = createRng(8);
    for (let i = 0; i < 300; i++) {
      const junk = Uint8Array.from({ length: rng.int(200) }, () => rng.int(256));
      expect(() => openPassport(toCode(junk))).not.toThrow();
    }
  });

  it('e um código bem selado, mas maldoso, chega limpo', () => {
    // Bate o selo, e por dentro tenta de tudo.
    const evil = new Writer().byte(1).word(7);
    evil.byte(3).byte(255).byte(255).byte(255);
    evil.byte(255).byte(255).byte(1).byte(255);
    evil.byte(200);
    for (let i = 0; i < 200; i++) evil.byte(255);
    evil.byte(9);
    for (let i = 0; i < 9; i++) evil.byte(255);
    evil.text('<ab>', 8).text('zz', 5).text('"', 4);
    evil.byte(3).text('<img>', 10).text('puta', 10).text('lalo', 10);
    evil.text('<b>\u202EAna</b>\u0000', 30);
    evil.byte(1).text('<script>', 30);
    const open = openPassport(toCode(evil.seal()))!;
    expect(open.genome).toHaveLength(GENE_COUNT);
    for (const gene of open.genome) expect(gene).toBeLessThanOrEqual(1);
    expect(open.name).toBe('bAnab');
    expect(open.stamps).toEqual(['script']);
    expect(open.sounds.open).toBe('b');
    expect(open.sounds.vowels).toBe('aeo');
    expect(open.tongue.filter(Boolean)).toEqual(['lalo']);
    expect(open.crafts).toHaveLength(4);
    const { world } = garden(5);
    const { reply, entity } = welcome(world, toCode(evil.seal()), 650, 650);
    expect(reply).toBe('welcome');
    expect(world.store(Words).get(entity)!.graspOf(0)).toBe(1);
  });

  it('o leitor para no fim, em vez de ler lixo', () => {
    const read = new Reader(new Writer().byte(9).seal());
    expect([read.byte(), read.broken, read.byte(), read.broken]).toEqual([9, false, 0, true]);
    expect(fromCode('não é')).toBeNull();
  });

  it('mora dentro da imagem do cartão, e a imagem continua sendo uma', () => {
    // Um PNG de 1 × 1.
    const dot = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      ),
      (letter) => letter.charCodeAt(0),
    );
    const code = writePassport(sample());
    const card = hideInPng(dot, code);
    expect(isPng(card)).toBe(true);
    expect(findInPng(card)).toBe(code);
    expect(findInPng(dot)).toBeNull();
    expect(findInPng(card.subarray(0, card.length - 40))).toBeNull();
    expect(findInPng(Uint8Array.of(1, 2, 3))).toBeNull();
  });
});

describe('A VIAGEM', () => {
  it('uma cópia vai, a de casa fica, e a visita traz o corpo, as palavras e a língua', () => {
    const here = garden(5);
    const there = garden(9);
    const [ana] = here.ids as [number];
    here.world.store(Words).get(ana)!.hear(WORD.water, 1);
    craftsOf(here.world, ana).know[0] = 1;
    const tongue = createTongue({ open: 'mnl', vowels: 'ao', close: '' });
    tongue.words[MEANING.water]!.push({ form: 'molala', weight: 0.9 });
    here.world.store(Tongue).set(ana, tongue);
    nameGarden(here.world, 'Quintal da Lia');

    const issued = issuePassport(here.world, ana)!;
    expect(here.world.store(Creature).has(ana)).toBe(true);
    const seen = readPassport(there.world, issued.code)!;
    expect(seen).toMatchObject({ from: 'Quintal da Lia', words: 1, standing: 'new' });
    expect(seen.crafts).toHaveLength(1);
    const { reply, entity } = welcome(there.world, issued.code, 650, 650);
    expect(reply).toBe('welcome');
    const [from, to] = [
      here.world.store(CreatureGenome).get(ana)!,
      there.world.store(CreatureGenome).get(entity)!,
    ];
    to.forEach((gene, i) => expect(gene).toBeCloseTo(from[i]!, 1));
    expect(there.world.store(Words).get(entity)!.knows(WORD.water)).toBe(true);
    expect(there.world.store(Tongue).get(entity)!.words[MEANING.water]![0]!.form).toBe('molala');
    const person = personOf(there.world, entity)!;
    expect(person.visa!.stamps).toEqual(['Quintal da Lia']);
    expect(readLife(there.world, person.serial)!.origin).toBe('Veio de Quintal da Lia.');
    // Duas vezes a mesma, não.
    expect(welcome(there.world, issued.code, 650, 650).reply).toBe('here');
    step(there.made, 20);
    expect(there.world.store(Creature).has(entity)).toBe(true);
    // E o carimbo de lá se soma quando ela seguir viagem.
    nameGarden(there.world, 'Roça');
    expect(passportOf(there.world, entity)!.stamps).toEqual(['Quintal da Lia', 'Roça']);
  });

  it('a cor rara que ela carrega calada também viaja', () => {
    const { world, ids } = garden(5);
    const genome = world.store(CreatureGenome).get(ids[0]!)!;
    setRarity(genome, 4, 0);
    expect(readPassport(world, issuePassport(world, ids[0]!)!.code)!.secret).toBe(4);
  });

  it('quando ela VAI, sentem falta; e quando volta, a casa a reconhece', () => {
    const { made, world, ids } = garden(5);
    const away = garden(9);
    const [ana, bia, cao] = ids as [number, number, number];
    const feel = (a: number, b: number, value: number): void =>
      world.store(Memory).get(a)!.record(subjects.creature(b), Math.sign(value), Math.abs(value));
    feel(ana, bia, 0.8);
    feel(bia, ana, 0.8);
    feel(cao, ana, -0.5);
    world.store(Memory).get(ana)!.record(subjects.player(), 1, 0.7);
    const serial = personOf(world, ana)!.serial;
    const name = world.store(Identity).get(ana)!.name;
    const lonely = world.store(Emotions).get(bia)!.loneliness;

    const { reply, code } = sendAway(world, ana);
    expect(reply).toBe('left');
    expect(world.store(Creature).has(ana)).toBe(false);
    expect(world.store(Emotions).get(bia)!.loneliness).toBeGreaterThan(lonely);
    step(made, 2);
    expect(world.getResource(RegistryResource).people.get(serial)).toMatchObject({
      entity: -1,
      died: null,
    });
    expect(readLife(world, serial)!.ending).toContain('outro jardim');
    expect(readMail(world).sent.map((one) => one.name)).toEqual([name]);
    // O número dela vai para outra, e a outra não herda nada.
    const heir = spawnCreature(world, 700, 700, { ageFraction: 0.3, sex: 'none' });
    step(made, 0.1);
    expect(world.store(Memory).get(bia)!.valenceOf(subjects.creature(heir))).toBe(0);
    expect(personOf(world, heir)!.serial).not.toBe(serial);

    // Lá, vive um pouco, e de lá volta — com o jardim daqui guardado e reaberto no meio.
    nameGarden(away.world, 'Roça');
    const guest = welcome(away.world, code, 650, 650).entity;
    step(away.made, 5);
    const back = sendAway(away.world, guest).code;
    const again = reopenGarden(structuredClone(packGarden(world)));
    const home = again.world;
    expect(readPassport(home, back)!.standing).toBe('back');
    const { entity } = welcome(home, back, 650, 650);
    const person = personOf(home, entity)!;
    expect(person.serial).toBe(serial);
    expect(person.name).toBe(name);
    expect(person.away).toBeUndefined();
    expect(person.visa!.stamps.at(-1)).toBe('Roça');
    expect(home.store(Memory).get(bia)!.valenceOf(subjects.creature(entity))).toBeGreaterThan(0.5);
    expect(home.store(Memory).get(cao)!.valenceOf(subjects.creature(entity))).toBeLessThan(-0.2);
    expect(home.store(Memory).get(entity)!.valenceOf(subjects.creature(bia))).toBeGreaterThan(0.5);
    expect(home.store(Memory).get(entity)!.valenceOf(subjects.player())).toBeGreaterThan(0.4);
    expect(readMail(home).sent).toEqual([]);
    step(again, 5);
    expect(personOf(home, entity)!.serial).toBe(serial);
  });

  it('quem morreu aqui não volta pelo correio; o fio de pelo, sim', () => {
    const { made, world, ids } = garden(5);
    const { code } = issuePassport(world, ids[0]!)!;
    const bio = world.store(Bio).get(ids[0]!)!;
    bio.age = bio.lifespan + 60;
    for (let i = 0; i < 60 && world.store(Creature).has(ids[0]!); i++) step(made, 1);
    step(made, 0.1);
    expect(readPassport(world, code)!.standing).toBe('dead');
    expect(welcome(world, code, 650, 650).reply).toBe('dead');
    expect(keepHair(world, code)).toBe('taken');
    expect(keepHair(world, code)).toBe('have');
    expect(readLab(world).samples[0]!.home).toContain('jardim de');
  });

  it('a última não vai embora, e código estragado não entra', () => {
    const { world, ids } = garden(5, 1);
    expect(sendAway(world, ids[0]!).reply).toBe('only');
    expect(welcome(world, 'xxxx', 650, 650).reply).toBe('broken');
    expect(keepHair(world, 'xxxx')).toBe('gone');
  });

  it('nenhuma palavra que chega é palavrão', () => {
    const one = sample();
    one.tongue = ['puta', 'merda', 'lalo'];
    expect(openPassport(writePassport(one))!.tongue.filter(Boolean).some(isRude)).toBe(false);
  });
});
