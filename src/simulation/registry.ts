import {
  BIOME_IN,
  COAT_LABEL,
  CREST_LABEL,
  EARS_LABEL,
  TAIL_LABEL,
  subjects,
  silhouetteKey,
  ANCESTRAL_LOOK,
  type Look,
} from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import {
  Appearance,
  Bio,
  Creature,
  Egg,
  Identity,
  Lineage,
  Memory,
  Words,
  type Sex,
} from '@creatures';
import { biomeIn } from '@world';
import { DeathsResource, type Death } from './systems/socialSystem';

/**
 * O REGISTRO — todo mundo que já viveu aqui.
 *
 * O jardim esquecia. Quando uma criatura morria a entidade era apagada e o
 * número dela dado ao próximo que nascesse; sobrava uma linha no livro com um
 * nome. Não dava para perguntar "quem foi a mãe dela?", nem para pôr uma flor
 * onde alguém ficou.
 *
 * Aqui cada uma ganha um lugar que não se recicla: quem foi, como era, de quem
 * nasceu, onde, quando se foi. É daqui que saem a árvore da vida, a família na
 * ficha e as pedrinhas com nome que ficam no jardim.
 */
export interface Person {
  /** Número de vida. Nunca se repete, ao contrário do id da entidade. */
  serial: number;
  name: string;
  /** A entidade, enquanto viva. -1 depois. */
  entity: number;
  look: Look;
  sex: Sex;
  generation: number;
  /** Números de vida dos pais; -1 = ninguém. */
  parentA: number;
  parentB: number;
  born: number;
  birthplace: number;
  hatched: boolean;
  died: number | null;
  cause: Death['cause'] | null;
  beside?: string;
  /** Idade em segundos ao morrer. */
  lived: number;
  /** A que linhagem pertence; 0 é a do ancestral. */
  lineage: number;
  children: number;
  /** O jogador deu este nome a ela. */
  named: boolean;
  /** Já viajou, ou veio de fora: quem é em qualquer jardim, e por onde passou. */
  visa?: Visa;
  /** Está em outro jardim agora. O que ela deixou aqui, para quando voltar. */
  away?: Away;
  // --- A HISTÓRIA (ver `biography`). Quem veio antes disto não tem, e tudo bem.
  story?: LifeLine[];
  /** Até que instante a memória dela já foi lida. */
  read?: number;
  /** O jeito dela, em palavras. */
  traits?: string[];
  /** Quantas palavras sabia. */
  words?: number;
  /** De quem mais gostou. */
  friend?: string;
}

export interface Visa {
  uid: number;
  stamps: string[];
}
export interface Away {
  tick: number;
  /** Quem gostava dela, e de quem ela gostava — pelo número de vida. */
  bonds: Array<{ serial: number; theirs: number; hers: number }>;
  /** O que ela achava de você. */
  player: number;
}

/** Uma linha da vida de alguém, na voz dela. */
export interface LifeLine {
  tick: number;
  text: string;
  /** O quanto importou, 0..1. A que menos importa é a que sai quando não cabe. */
  weight: number;
  sad?: boolean;
  /** Quantas vezes já aconteceu. */
  times?: number;
  key?: string;
}

/** Uma pedrinha com nome. */
export interface Grave {
  serial: number;
  name: string;
  epitaph: string;
  x: number;
  y: number;
  tick: number;
  generation: number;
  /** Quem importava para o jogador ganha flor. */
  flowers: number;
  look: Look;
}

export interface Registry {
  people: Map<number, Person>;
  /** Quem é a entidade tal, agora. */
  byEntity: Map<number, number>;
  graves: Grave[];
  next: number;
}

export const RegistryResource = defineResource<Registry>('Registry');

export const createRegistry = (): Registry => ({
  people: new Map(),
  byEntity: new Map(),
  graves: [],
  next: 1,
});

/** Quantas vidas o registro guarda antes de esquecer as mais antigas e sem história. */
const MAX_PEOPLE = 900;
/** E quantas pedras cabem no jardim sem ele virar cemitério. */
const MAX_GRAVES = 18;

export const personOf = (world: World, entity: number): Person | null => {
  if (!world.hasResource(RegistryResource)) return null;
  const registry = world.getResource(RegistryResource);
  const serial = registry.byEntity.get(entity);
  return serial === undefined ? null : (registry.people.get(serial) ?? null);
};

export const registrySystem: System = {
  name: 'registry',
  update(world) {
    if (!world.hasResource(RegistryResource)) return;
    const registry = world.getResource(RegistryResource);

    // QUEM SE FOI. Vem antes de tudo: no mesmo instante em que alguém morre, o
    // número da entidade pode ir para um ovo novo, e o ovo não é ela.
    if (world.hasResource(DeathsResource)) {
      for (const death of world.getResource(DeathsResource)) bury(world, registry, death);
    }

    const arrive = (entity: number): void => {
      const name = world.store(Identity).get(entity)?.name;
      if (name === undefined) return;
      const known = registry.byEntity.get(entity);
      if (known !== undefined) {
        const person = registry.people.get(known);
        if (person && person.name === name) return;
        // O número foi reciclado sem despedida. Fecha a vida antiga.
        if (person) person.entity = -1;
      }
      enroll(world, registry, entity, name);
    };
    world.store(Creature).forEach((_tag, entity) => {
      arrive(entity);
      const person = personOf(world, entity);
      if (person) {
        person.hatched = true;
        // O sexo muda quando a espécie muda de fase.
        person.sex = world.store(Bio).get(entity)?.sex ?? person.sex;
      }
    });
    if (world.hasComponent(Egg)) world.store(Egg).forEach((_egg, entity) => arrive(entity));

    if (registry.people.size > MAX_PEOPLE) forget(registry);
  },
};

/** Inscreve agora, sem esperar o próximo passo: quem chega de viagem já traz papéis. */
export function enrollNow(world: World, entity: number): Person | null {
  const name = world.store(Identity).get(entity)?.name;
  if (name === undefined || !world.hasResource(RegistryResource)) return null;
  if (!personOf(world, entity)) {
    enroll(world, world.getResource(RegistryResource), entity, name);
  }
  return personOf(world, entity);
}

function enroll(world: World, registry: Registry, entity: number, name: string): void {
  const look = world.store(Appearance).get(entity)?.look;
  const lineage = world.store(Lineage).get(entity);
  const spot = world.store(Transform).get(entity);
  if (!look || !lineage) return;
  const serial = registry.next++;
  const parentA = findParent(registry, lineage.parentA, lineage.generation);
  const parentB = findParent(registry, lineage.parentB, lineage.generation);
  for (const parent of [parentA, parentB]) {
    const person = registry.people.get(parent);
    if (person) person.children += 1;
  }
  registry.people.set(serial, {
    serial,
    name,
    entity,
    look,
    sex: world.store(Bio).get(entity)?.sex ?? 'none',
    generation: lineage.generation,
    parentA,
    parentB,
    born: world.tick,
    birthplace: spot ? biomeIn(world, spot.x, spot.y) : 0,
    hatched: false,
    died: null,
    cause: null,
    lived: 0,
    lineage: registry.people.get(parentA)?.lineage ?? 0,
    children: 0,
    named: false,
  });
  registry.byEntity.set(entity, serial);
}

/** Os pais são guardados pelo nome; o registro acha QUEM tinha esse nome. */
function findParent(registry: Registry, name: string | null, generation: number): number {
  if (!name) return -1;
  let found = -1;
  for (const person of registry.people.values()) {
    if (person.name !== name || person.generation >= generation) continue;
    // Dois com o mesmo nome em épocas diferentes: vale o mais recente.
    if (person.serial > found) found = person.serial;
  }
  return found;
}

function bury(world: World, registry: Registry, death: Death): void {
  const serial = registry.byEntity.get(death.id);
  const person = serial === undefined ? undefined : registry.people.get(serial);
  if (!person || person.died !== null || person.name !== death.name) return;
  registry.byEntity.delete(death.id);
  person.entity = -1;
  person.died = world.tick;
  person.cause = death.cause;
  if (death.beside) person.beside = death.beside;
  person.lived = (world.tick - person.born) / 20;

  const why = remembered(registry, person);
  if (!why) return;
  registry.graves.push({
    serial: person.serial,
    name: person.name,
    epitaph: why,
    x: death.x,
    y: death.y,
    tick: world.tick,
    generation: person.generation,
    flowers: person.named || person.serial === 1 ? 2 : 1,
    look: person.look,
  });
  if (registry.graves.length > MAX_GRAVES) {
    // A mais antiga sem flor de sobra cede o lugar. A primeira de todas, nunca.
    const index = registry.graves.findIndex((grave) => grave.flowers < 2);
    registry.graves.splice(index >= 0 ? index : 1, 1);
  }
}

/**
 * Por que esta vida merece uma pedra — e o que se escreve nela.
 *
 * Nem toda. Um jardim com uma lápide por morte é um cemitério, e uma lápide que
 * todos têm não diz nada de ninguém. Fica a de quem deixou marca: a primeira, a
 * que você batizou, a que teve família grande, a que era diferente de todas.
 */
function remembered(registry: Registry, person: Person): string | null {
  if (person.serial === 1) return 'Foi a primeira de todas. O jardim começou nela.';
  if (person.named) {
    return person.children > 0
      ? `Você lhe deu este nome. Deixou ${plural(person.children, 'filhote', 'filhotes')}.`
      : 'Você lhe deu este nome.';
  }
  if (person.children >= 5) {
    return `${person.sex === 'M' ? 'Pai' : 'Mãe'} de meio jardim: ${plural(person.children, 'filhote', 'filhotes')}.`;
  }
  const alone = ![...registry.people.values()].some(
    (other) =>
      other.serial !== person.serial && silhouetteKey(other.look) === silhouetteKey(person.look),
  );
  if (alone && person.hatched) {
    return `Única no mundo: ${describeLook(person.look)}. Nunca houve outra igual.`;
  }
  return null;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** O corpo em palavras, só o que difere do ancestral. */
export function describeLook(look: Look): string {
  const parts: string[] = [];
  if (look.ears !== ANCESTRAL_LOOK.ears) parts.push(EARS_LABEL[look.ears]!);
  if (look.tail !== ANCESTRAL_LOOK.tail) parts.push(TAIL_LABEL[look.tail]!);
  if (look.crest !== ANCESTRAL_LOOK.crest) parts.push(CREST_LABEL[look.crest]!);
  if (look.coat !== ANCESTRAL_LOOK.coat) parts.push(COAT_LABEL[look.coat]!);
  if (parts.length === 0) return 'o corpo do começo de tudo';
  if (parts.length === 1) return parts[0]!;
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]!}`;
}

/** Esquece os mortos mais antigos que não têm descendente no registro. */
function forget(registry: Registry): void {
  const needed = new Set<number>([1]);
  for (const person of registry.people.values()) {
    needed.add(person.parentA);
    needed.add(person.parentB);
  }
  for (const grave of registry.graves) needed.add(grave.serial);
  for (const [serial, person] of registry.people) {
    if (registry.people.size <= MAX_PEOPLE * 0.9) break;
    if (person.died !== null && !needed.has(serial)) registry.people.delete(serial);
  }
}

/**
 * Você dá um nome a ela — e o nome vale para trás também.
 *
 * Os filhos guardam os pais PELO NOME. Se só a ficha dela mudasse, batizar a mãe
 * deixaria os filhos órfãos.
 */
export function renameCreature(world: World, entity: number, wanted: string): boolean {
  const name = wanted.trim().replace(/\s+/g, ' ').slice(0, 16);
  const identity = world.store(Identity).get(entity);
  if (!identity || name === '' || name === identity.name) return false;
  // Dois vivos com o mesmo nome confundiriam a árvore.
  let taken = false;
  world.store(Identity).forEach((other, id) => {
    if (id !== entity && other.name === name) taken = true;
  });
  if (taken) return false;

  const person = personOf(world, entity);
  const old = identity.name;
  identity.name = name;
  world.store(Lineage).forEach((lineage, child) => {
    const kin = personOf(world, child);
    // Com registro, só os filhos DELA; sem ele, vale a coincidência de nome.
    const mine = (parent: number): boolean => !person || !kin || parent === person.serial;
    if (lineage.parentA === old && mine(kin?.parentA ?? -1)) lineage.parentA = name;
    if (lineage.parentB === old && mine(kin?.parentB ?? -1)) lineage.parentB = name;
  });
  if (person) {
    person.name = name;
    person.named = true;
  }
  return true;
}

// --- A FAMÍLIA, PARA A FICHA --------------------------------------------------

export interface Kin {
  serial: number;
  name: string;
  look: Look;
  entity: number;
  alive: boolean;
  /** Viva, em outro jardim. */
  away: boolean;
  generation: number;
}
export const asKin = (person: Person): Kin => ({
  serial: person.serial,
  name: person.name,
  look: person.look,
  entity: person.entity,
  alive: person.died === null && person.entity >= 0,
  away: person.died === null && !!person.away,
  generation: person.generation,
});

export interface Family {
  parents: Kin[];
  siblings: Kin[];
  children: Kin[];
  /** Do ancestral até ela, um por geração. */
  descent: Kin[];
}

export function readFamily(world: World, entity: number): Family {
  const empty: Family = { parents: [], siblings: [], children: [], descent: [] };
  const person = personOf(world, entity);
  if (!person) return empty;
  const { people } = world.getResource(RegistryResource);
  const siblings: Kin[] = [];
  const children: Kin[] = [];
  for (const other of people.values()) {
    if (other.serial === person.serial) continue;
    if (other.parentA === person.serial || other.parentB === person.serial) {
      children.push(asKin(other));
    } else if (person.parentA > 0 && other.parentA === person.parentA) {
      siblings.push(asKin(other));
    }
  }
  const descent: Kin[] = [];
  let cursor = people.get(person.parentA);
  for (let i = 0; cursor && i < 200; i++) {
    descent.unshift(asKin(cursor));
    cursor = people.get(cursor.parentA);
  }
  return {
    parents: [person.parentA, person.parentB]
      .map((serial) => people.get(serial))
      .filter((p): p is Person => !!p)
      .map(asKin),
    siblings,
    children,
    descent,
  };
}

/** Uma frase sobre de onde ela veio. */
export function originOf(world: World, entity: number): string {
  const person = personOf(world, entity);
  return person ? originOfPerson(world, person) : '';
}

/** O mesmo, para quem talvez já não esteja aqui. */
export function originOfPerson(world: World, person: Person): string {
  const { people } = world.getResource(RegistryResource);
  const where = BIOME_IN[person.birthplace] ?? 'no jardim';
  const names = [person.parentA, person.parentB]
    .map((serial) => people.get(serial)?.name)
    .filter((name): name is string => !!name);
  if (names.length === 0 && person.visa?.stamps[0]) return `Veio de ${person.visa.stamps[0]}.`;
  if (names.length === 0) return `Nasceu ${where}, sem mãe nem pai.`;
  if (names.length === 1) return `Brotou de ${names[0]} ${where}.`;
  return `Filha de ${names[0]} e ${names[1]}, nasceu ${where}.`;
}

/** O quanto o jogador importa para ela — usado para decidir quem ganha flor. */
export function mourningOf(world: World, entity: number): number {
  return world.store(Memory).get(entity)?.valenceOf(subjects.player()) ?? 0;
}

/** Palavras que ela sabe, para o epitáfio de quem ensinou. */
export const wordsOf = (world: World, entity: number): number =>
  world.store(Words).get(entity)?.known().length ?? 0;
