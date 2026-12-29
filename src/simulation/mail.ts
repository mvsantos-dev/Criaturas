import { checksum, clamp01, subjects, type Look } from '@core';
import { Transform, defineResource, type World } from '@engine';
import {
  describePersonality,
  express,
  expressLook,
  hiddenRareOf,
  rareOf,
  type Genome,
} from '@genetics';
import {
  Bio,
  Bond,
  Creature,
  CreatureGenome,
  Emotions,
  Identity,
  Memory,
  Mind,
  Tongue,
  Words,
  freeName,
  spawnCreature,
} from '@creatures';
import { makeNoise } from '@world';
import { tell } from './biography';
import { chronicle } from './chronicle';
import { CRAFT_TEXT, KNOWS, craftsOf } from './crafts';
import { discover } from './discoveries';
import { dryNear } from './ground';
import { LabResource, MOST_SAMPLES, type SampleReply } from './lab';
import { moment } from './moments';
import {
  HOME_MOST,
  formsOf,
  openPassport,
  plainName,
  tongueFrom,
  writePassport,
  type Passport,
} from './passport';
import { RegistryResource, enrollNow, personOf, type Person } from './registry';
import { isFull } from './room';
import { dropCarried } from './routines';
import { isBuddingPhase } from './species';

/**
 * O CORREIO: criatura que vai, criatura que vem.
 *
 * Não há servidor. Ela viaja dentro do link, ou dentro da imagem do cartão, e quem a
 * manda é você, por onde quiser.
 *
 * Há dois jeitos de mandar. Uma CÓPIA fica com quem recebe, e a sua continua aqui. Ou ela
 * VAI — some do jardim, quem gosta dela sente falta, e o lugar dela fica guardado: se um
 * dia o passaporte voltar, com os carimbos de onde andou, ela reconhece a casa, e quem a
 * conhecia a reconhece.
 */
export interface Letter {
  uid: number;
  name: string;
  code: string;
  tick: number;
  serial: number;
}

export interface Mail {
  /** Como você chama o seu jardim. Vazio: o nome da primeira. */
  garden: string;
  /** As que foram de verdade, para nenhuma se perder num link que ninguém abriu. */
  sent: Letter[];
}

export const MailResource = defineResource<Mail>('Mail');
export const createMail = (): Mail => ({ garden: '', sent: [] });
const MOST_LETTERS = 40;
/** Quantos laços ela deixa guardados. */
const MOST_BONDS = 24;

const mailOf = (world: World): Mail | null =>
  world.hasResource(MailResource) ? world.getResource(MailResource) : null;

const peopleOf = (world: World): ReadonlyMap<number, Person> =>
  world.hasResource(RegistryResource) ? world.getResource(RegistryResource).people : new Map();

export function gardenName(world: World): string {
  const own = mailOf(world)?.garden;
  if (own) return own;
  const first = peopleOf(world).get(1)?.name;
  return first ? `jardim de ${first}` : 'um jardim distante';
}

export function nameGarden(world: World, text: string): void {
  const mail = mailOf(world);
  if (mail) mail.garden = plainName(text, HOME_MOST);
}

/** O número que ela tem em qualquer jardim: nasce daqui, e nunca mais muda. */
const uidOf = (world: World, person: Person): number =>
  person.visa?.uid ?? checksum([world.rng.seed, person.serial, person.born].flatMap(split));
const split = (value: number): number[] => [24, 16, 8, 0].map((shift) => (value >>> shift) & 255);

export function passportOf(world: World, entity: number): Passport | null {
  const person = personOf(world, entity);
  const genome = world.store(CreatureGenome).get(entity);
  const bio = world.store(Bio).get(entity);
  if (!person || !genome || !bio || !world.store(Creature).has(entity)) return null;
  const tongue = world.hasComponent(Tongue) ? world.store(Tongue).get(entity) : undefined;
  const before = person.visa?.stamps ?? [];
  const here = gardenName(world);
  return {
    uid: uidOf(world, person),
    name: person.name,
    genome: Array.from(genome),
    generation: person.generation,
    sex: bio.sex,
    age: clamp01(bio.age / bio.lifespan),
    words: world.store(Words).get(entity)?.toRecord() ?? [],
    crafts: [...craftsOf(world, entity).know],
    sounds: tongue?.sounds ?? { open: 'mnbtl', vowels: 'aeo', close: '' },
    tongue: formsOf(tongue),
    stamps: before.at(-1) === here ? before : [...before, here],
  };
}

// --- IR -----------------------------------------------------------------------------------

export type LeaveReply = 'left' | 'only' | 'gone';

/** Ela vai de verdade. O código fica guardado aqui também. */
export function sendAway(world: World, entity: number): { reply: LeaveReply; code: string } {
  const passport = passportOf(world, entity);
  const person = personOf(world, entity);
  const mail = mailOf(world);
  if (!passport || !person || !mail) return { reply: 'gone', code: '' };
  if (world.store(Creature).size <= 1) return { reply: 'only', code: '' };
  const code = writePassport(passport);
  person.visa = { uid: passport.uid, stamps: passport.stamps };
  person.away = { tick: world.tick, bonds: partWays(world, entity), player: fondOf(world, entity) };
  tell(person, { tick: world.tick, text: 'Fui conhecer outro jardim', weight: 1, key: 'leave' });

  const at = world.store(Transform).get(entity);
  if (at) makeNoise(world, 'warp', at.x, at.y, 0.8);
  mail.sent.push({
    uid: passport.uid,
    name: person.name,
    code,
    tick: world.tick,
    serial: person.serial,
  });
  if (mail.sent.length > MOST_LETTERS) mail.sent.shift();
  chronicle(world, `partiu-${person.serial}`, `${person.name} foi conhecer outro jardim`, true);
  discover(world, 'act:leave', entity);

  dropCarried(world, entity);
  world.getResource(RegistryResource).byEntity.delete(entity);
  person.entity = -1;
  world.destroyEntity(entity);
  return { reply: 'left', code };
}

const fondOf = (world: World, entity: number): number =>
  world.store(Memory).get(entity)?.valenceOf(subjects.player()) ?? 0;

/** Quem gostava dela sente, e o número dela sai da memória: ele vai ser de outra. */
function partWays(world: World, leaving: number): NonNullable<Person['away']>['bonds'] {
  const bonds: NonNullable<Person['away']>['bonds'] = [];
  const name = world.store(Identity).get(leaving)?.name ?? '?';
  const hers = world.store(Memory).get(leaving);
  world.store(Creature).forEach((_tag, id) => {
    const memory = world.store(Memory).get(id);
    if (id === leaving || !memory) return;
    const theirs = memory.valenceOf(subjects.creature(leaving));
    const back = hers?.valenceOf(subjects.creature(id)) ?? 0;
    const serial = personOf(world, id)?.serial ?? -1;
    if (serial >= 0 && Math.max(Math.abs(theirs), Math.abs(back)) > 0.1) {
      bonds.push({ serial, theirs, hers: back });
    }
    memory.forget(subjects.creature(leaving));
    const bond = world.hasComponent(Bond) ? world.store(Bond).get(id) : undefined;
    if (bond) bond.recheck = 0;
    const feel = world.store(Emotions).get(id);
    if (theirs < 0.3 || !feel) return;
    feel.loneliness = clamp01(feel.loneliness + 0.35 * theirs);
    feel.happiness = clamp01(feel.happiness - 0.2 * theirs);
    const at = world.store(Transform).get(id);
    memory.addEpisode({
      text: `${name} foi conhecer outro jardim`,
      valence: -0.4,
      intensity: clamp01(0.4 + theirs * 0.5),
      emotion: 'saudade',
      tick: world.tick,
      x: at?.x ?? 0,
      y: at?.y ?? 0,
    });
  });
  const weight = (one: { theirs: number; hers: number }): number =>
    Math.max(Math.abs(one.theirs), Math.abs(one.hers));
  return bonds.sort((a, b) => weight(b) - weight(a)).slice(0, MOST_BONDS);
}

// --- CHEGAR -------------------------------------------------------------------------------

/** O que ela é PARA ESTE jardim: nova, de volta, já aqui, ou alguém que aqui morreu. */
export type Standing = 'new' | 'back' | 'here' | 'dead';

const known = (world: World, uid: number): Person | null => {
  for (const person of peopleOf(world).values()) {
    if (uidOf(world, person) === uid) return person;
  }
  return null;
};

function standingOf(person: Person | null): Standing {
  if (!person) return 'new';
  if (person.died !== null) return 'dead';
  return person.away ? 'back' : 'here';
}

export type WelcomeReply = 'welcome' | 'crowded' | 'nowhere' | 'here' | 'dead' | 'broken';

export function welcome(
  world: World,
  code: string,
  x: number,
  y: number,
): { reply: WelcomeReply; entity: number } {
  const no = (reply: WelcomeReply): { reply: WelcomeReply; entity: number } => ({
    reply,
    entity: -1,
  });
  const passport = openPassport(code);
  if (!passport) return no('broken');
  const old = known(world, passport.uid);
  const standing = standingOf(old);
  if (standing === 'here' || standing === 'dead') return no(standing);
  if (isFull(world)) return no('crowded');
  const spot = dryNear(world, x, y);
  if (!spot) return no('nowhere');

  const taken = new Set<string>();
  world.store(Identity).forEach((identity) => taken.add(identity.name));
  const entity = spawnCreature(world, spot.x, spot.y, {
    genome: Float32Array.from(passport.genome),
    generation: passport.generation,
    // Chegar para morrer no minuto seguinte seria uma maldade do correio.
    ageFraction: Math.min(0.9, passport.age),
    name: freeName(old?.name ?? passport.name, taken),
    // Num jardim que ainda se duplica, ninguém tem sexo; nos outros, todas têm.
    ...(isBuddingPhase(world)
      ? { sex: 'none' as const }
      : passport.sex === 'none'
        ? {}
        : { sex: passport.sex }),
  });
  const words = world.store(Words).get(entity);
  passport.words.forEach((grasp, word) => words?.hear(word, grasp));
  craftsOf(world, entity).know = [...passport.crafts];
  if (world.hasComponent(Tongue)) world.store(Tongue).set(entity, tongueFrom(passport));

  if (old && standing === 'back') comeHome(world, entity, old, passport);
  else settleIn(world, entity, passport);
  makeNoise(world, 'warp', spot.x, spot.y, 0.8);
  gather(world, entity, spot.x, spot.y);
  return { reply: 'welcome', entity };
}

function remember(world: World, id: number, text: string, valence: number, emotion: string): void {
  const at = world.store(Transform).get(id);
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text,
      valence,
      intensity: 1,
      emotion,
      tick: world.tick,
      x: at?.x ?? 0,
      y: at?.y ?? 0,
    });
}

/** De fora: chega curiosa, um pouco assustada, e sem conhecer ninguém. */
function settleIn(world: World, entity: number, passport: Passport): void {
  const from = passport.stamps.at(-1) ?? 'longe';
  const feel = world.store(Emotions).get(entity);
  if (feel) Object.assign(feel, { fear: 0.35, curiosity: 0.9, loneliness: 0.6, trust: 0.2 });
  const person = enrollNow(world, entity);
  const name = world.store(Identity).get(entity)?.name ?? passport.name;
  if (person) {
    person.visa = { uid: passport.uid, stamps: [...passport.stamps] };
    tell(person, { tick: world.tick, text: `Cheguei de ${from}`, weight: 1, key: 'birth' });
  }
  remember(world, entity, `Cheguei de ${from}. Aqui se fala diferente`, 0.3, 'curiosidade');
  chronicle(world, `chegou-${passport.uid}`, `${name} chegou de ${from}`, true);
  moment(world, {
    kind: 'birth',
    title: `${name} chegou`,
    text: `Veio de ${from}. Não conhece ninguém ainda, e fala do jeito de lá.`,
    who: entity,
  });
  discover(world, 'act:visit', entity);
}

/** De volta: a ficha é a mesma, e a memória de quem ficou também. */
function comeHome(world: World, entity: number, person: Person, passport: Passport): void {
  const registry = world.getResource(RegistryResource);
  registry.byEntity.set(entity, person.serial);
  person.entity = entity;
  person.name = world.store(Identity).get(entity)?.name ?? person.name;
  const left = person.away!;
  delete person.away;
  person.visa = { uid: passport.uid, stamps: [...passport.stamps] };
  // A memória dela é outra, e recomeça a contar daqui; a história continua.
  person.read = world.tick - 1;
  const mail = mailOf(world);
  if (mail) mail.sent = mail.sent.filter((letter) => letter.uid !== passport.uid);

  const mine = world.store(Memory).get(entity);
  if (left.player !== 0) {
    mine?.record(subjects.player(), Math.sign(left.player), Math.abs(left.player));
  }
  for (const { serial, theirs, hers } of left.bonds) {
    const friend = registry.people.get(serial)?.entity ?? -1;
    const memory = friend >= 0 ? world.store(Memory).get(friend) : undefined;
    if (!memory) continue;
    if (theirs !== 0) memory.record(subjects.creature(entity), Math.sign(theirs), Math.abs(theirs));
    if (hers !== 0) mine?.record(subjects.creature(friend), Math.sign(hers), Math.abs(hers));
    if (theirs < 0.3) continue;
    const feel = world.store(Emotions).get(friend);
    if (feel) feel.happiness = clamp01(feel.happiness + 0.4 * theirs);
    remember(world, friend, `${person.name} voltou!`, 0.9, 'alegria');
  }
  // Pode ter voltado sem chegar a lugar nenhum: o link que ninguém abriu.
  const been = passport.stamps.at(-1);
  const text =
    been && been !== gardenName(world)
      ? `Voltei para casa. Passei por ${been}`
      : 'Voltei para casa. Nem cheguei a sair direito';
  remember(world, entity, text, 0.9, 'alegria');
  tell(person, { tick: world.tick, text: 'Voltei para casa', weight: 1, key: 'return' });
  chronicle(
    world,
    `voltou-${person.serial}-${world.tick}`,
    `${person.name} voltou para casa`,
    true,
  );
  moment(world, {
    kind: 'birth',
    title: `${person.name} voltou`,
    text: 'O lugar dela estava guardado. Quem a conhecia já a reconheceu.',
    who: entity,
  });
  discover(world, 'act:return', entity);
}

/** Quem está perto e não está ocupada com a própria vida vem ver. */
function gather(world: World, entity: number, x: number, y: number): void {
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    const mind = world.store(Mind).get(id);
    if (id === entity || !at || !mind || Math.hypot(at.x - x, at.y - y) > 240) return;
    if (mind.intent === 'sleep' || mind.intent === 'flee' || mind.intent === 'seekFood') return;
    mind.targetX = x;
    mind.targetY = y;
    mind.attention = 4;
    mind.commitment = 0;
  });
}

/** Só o fio de pelo dela, para o laboratório. Não precisa entrar no jardim. */
export function keepHair(world: World, code: string): SampleReply {
  const passport = openPassport(code);
  if (!passport || !world.hasResource(LabResource)) return 'gone';
  const lab = world.getResource(LabResource);
  const same = lab.freezer.some(
    (one) => one.name === passport.name && one.genome.every((g, i) => g === passport.genome[i]),
  );
  if (same) return 'have';
  if (lab.freezer.length >= MOST_SAMPLES) return 'full';
  lab.freezer.push({
    id: lab.next++,
    serial: -1,
    name: passport.name,
    generation: passport.generation,
    genome: [...passport.genome],
    tick: world.tick,
    home: passport.stamps.at(-1) ?? 'longe',
  });
  return 'taken';
}

// --- PARA LER -------------------------------------------------------------------------------

export interface PassportView {
  name: string;
  look: Look;
  generation: number;
  /** De onde vem agora, e por onde passou. */
  from: string;
  stamps: string[];
  /** 0..1 da vida. */
  age: number;
  traits: string[];
  words: number;
  crafts: string[];
  /** Algumas palavras da língua dela. */
  says: string[];
  rare: number;
  secret: number;
  standing: Standing;
}

function describe(world: World, passport: Passport): PassportView {
  const genome: Genome = Float32Array.from(passport.genome);
  return {
    name: passport.name,
    look: expressLook(genome),
    generation: passport.generation,
    from: passport.stamps.at(-1) ?? 'longe',
    stamps: passport.stamps,
    age: passport.age,
    traits: describePersonality(express(genome).personality).map((one) => one.toLowerCase()),
    words: passport.words.filter((grasp) => grasp >= 0.6).length,
    crafts: CRAFT_TEXT.filter((_text, i) => (passport.crafts[i] ?? 0) >= KNOWS),
    says: [...new Set(passport.tongue.filter(Boolean))].slice(0, 4),
    rare: rareOf(genome),
    secret: hiddenRareOf(genome),
    standing: standingOf(known(world, passport.uid)),
  };
}

export function readPassport(world: World, code: string): PassportView | null {
  const passport = openPassport(code);
  return passport && describe(world, passport);
}

/** O passaporte de alguém daqui, e o código que o carrega. */
export function issuePassport(
  world: World,
  entity: number,
): { code: string; view: PassportView } | null {
  const passport = passportOf(world, entity);
  return passport && { code: writePassport(passport), view: describe(world, passport) };
}

export interface LetterView {
  uid: number;
  name: string;
  look: Look | null;
  code: string;
  tick: number;
}
export interface MailView {
  garden: string;
  sent: LetterView[];
}

export function readMail(world: World): MailView {
  const people = peopleOf(world);
  return {
    garden: gardenName(world),
    sent: [...(mailOf(world)?.sent ?? [])].reverse().map((letter) => ({
      uid: letter.uid,
      name: letter.name,
      look: people.get(letter.serial)?.look ?? null,
      code: letter.code,
      tick: letter.tick,
    })),
  };
}
