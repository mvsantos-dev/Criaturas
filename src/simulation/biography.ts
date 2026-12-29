import { BIOME_IN } from '@core';
import type { System, World } from '@engine';
import { GENE, GENE_COUNT, describePersonality } from '@genetics';
import {
  Bio,
  Bond,
  Creature,
  CreatureGenome,
  Identity,
  Memory,
  Personality,
  Words,
} from '@creatures';
import { isElder } from './age';
import { LineagesResource } from './lineages';
import {
  RegistryResource,
  asKin,
  describeLook,
  originOfPerson,
  personOf,
  type Kin,
  type LifeLine,
  type Person,
} from './registry';

/**
 * A VIDA DE CADA UMA, ESCRITA.
 *
 * A memória dela é dela: esquece, desbota, e vai embora junto quando ela morre. O
 * que fica aqui é outra coisa — o que ALGUÉM CONTARIA. As lembranças mais fortes
 * são copiadas para cá no momento em que acontecem, na voz dela, e continuam quando
 * ela já não está.
 *
 * É o que faz da árvore da família uma família, e não um organograma: tocar no
 * avô que você nem conheceu e ler que ele tinha medo de trovão.
 */
const MOST_LINES = 22;
/** Abaixo disto é um dia qualquer. */
const WORTH_TELLING = 0.55;

export const biographySystem: System = {
  name: 'biography',
  update(world) {
    if (!world.hasResource(RegistryResource)) return;
    world.store(Creature).forEach((_tag, id) => {
      // Cada uma no seu tique: a vida não muda vinte vezes por segundo.
      if ((world.tick + id * 3) % 20 !== 0) return;
      const person = personOf(world, id);
      if (person) write(world, id, person);
    });
  },
};

function write(world: World, id: number, person: Person): void {
  const story = (person.story ??= []);
  const bio = world.store(Bio).get(id);
  if (story.length === 0) {
    // Um jardim de antes disto não anotou o dia. A idade dela ainda sabe.
    const tick = Math.max(person.born, world.tick - Math.round((bio?.age ?? 0) * 20));
    const text = `Saí da casca ${BIOME_IN[person.birthplace] ?? 'no jardim'}`;
    tell(person, { tick, text, weight: 1, key: 'birth' });
  }
  const since = person.read ?? -1;
  let latest = since;
  const episodes = world.store(Memory).get(id)?.episodes ?? [];
  // Da mais velha para a mais nova: é assim que se lê uma vida.
  for (let i = episodes.length - 1; i >= 0; i--) {
    const one = episodes[i]!;
    if (one.tick <= since) continue;
    latest = Math.max(latest, one.tick);
    if (one.intensity < WORTH_TELLING) continue;
    tell(person, { tick: one.tick, text: one.text, weight: one.intensity, sad: one.valence < 0 });
  }
  person.read = latest;

  if (!person.traits) {
    const traits = world.store(Personality).get(id);
    person.traits = traits ? describePersonality(traits).map((one) => one.toLowerCase()) : [];
  }
  person.words = world.store(Words).get(id)?.known().length ?? person.words ?? 0;
  const bond = world.hasComponent(Bond) ? world.store(Bond).get(id) : undefined;
  const friend =
    bond && bond.friend >= 0 ? world.store(Identity).get(bond.friend)?.name : undefined;
  if (friend && friend !== person.friend) {
    if (!person.friend) {
      tell(person, { tick: world.tick, text: `${friend} virou minha melhor amiga`, weight: 0.8 });
    }
    person.friend = friend;
  }
  if (bio && isElder(bio) && !story.some((line) => line.key === 'elder')) {
    tell(person, { tick: world.tick, text: 'Fiquei velha', weight: 0.9, key: 'elder' });
  }
}

/** Escreve uma linha. A mesma coisa outra vez não é outra linha: é "de novo". */
export function tell(person: Person, line: LifeLine): void {
  const story = (person.story ??= []);
  const same = story.find((one) => one.text === line.text);
  if (same) {
    same.times = (same.times ?? 1) + 1;
    same.weight = Math.min(1, same.weight + 0.03);
    return;
  }
  story.push(line);
  if (story.length <= MOST_LINES) return;
  // A que menos importa sai — nunca a primeira, que é de onde ela veio.
  let least = 1;
  for (let i = 1; i < story.length - 1; i++) if (story[i]!.weight < story[least]!.weight) least = i;
  story.splice(least, 1);
}

// --- PARA LER ------------------------------------------------------------------

export interface Life extends Kin {
  people: string;
  origin: string;
  body: string;
  born: number;
  died: number | null;
  /** Como acabou, em palavras. */
  ending: string | null;
  /** Segundos vividos até agora. */
  lived: number;
  traits: string[];
  words: number;
  friend: string | null;
  named: boolean;
  story: LifeLine[];
  grandparents: Kin[];
  parents: Kin[];
  siblings: Kin[];
  children: Kin[];
  grandchildren: number;
  /** Quantas gerações da primeira de todas até ela. */
  steps: number;
  /** Os jardins por onde passou. */
  stamps: string[];
}

const ENDINGS: Record<string, string> = {
  age: 'Morreu de velhice, dormindo.',
  hunger: 'Morreu de fome.',
  thirst: 'Morreu de sede.',
  hurt: 'Morreu dos machucados.',
  sick: 'Morreu doente.',
  poison: 'Morreu envenenada.',
};

const endingOf = (person: Person): string =>
  [ENDINGS[person.cause ?? ''] ?? 'Não está mais aqui.', person.beside].filter(Boolean).join(' ');

export function readLife(world: World, serial: number): Life | null {
  if (!world.hasResource(RegistryResource)) return null;
  const { people } = world.getResource(RegistryResource);
  const person = people.get(serial);
  if (!person) return null;
  const find = (serials: readonly number[]): Person[] =>
    serials.map((one) => people.get(one)).filter((one): one is Person => !!one);
  const parents = find([person.parentA, person.parentB]);
  const siblings: Person[] = [];
  const children: Person[] = [];
  for (const other of people.values()) {
    if (other === person) continue;
    if (other.parentA === serial || other.parentB === serial) children.push(other);
    else if (person.parentA > 0 && other.parentA === person.parentA) siblings.push(other);
  }
  const offspring = new Set(children.map((one) => one.serial));
  let grandchildren = 0;
  for (const other of people.values()) {
    if (offspring.has(other.parentA) || offspring.has(other.parentB)) grandchildren += 1;
  }
  let steps = 0;
  for (let up = people.get(person.parentA); up && steps < 500; up = people.get(up.parentA)) {
    steps += 1;
  }
  const lineages = world.hasResource(LineagesResource)
    ? world.getResource(LineagesResource).list
    : [];
  return {
    ...asKin(person),
    people: lineages.find((one) => one.id === person.lineage)?.name ?? '',
    origin: originOfPerson(world, person),
    body: describeLook(person.look),
    born: person.born,
    died: person.died,
    ending: person.away
      ? 'Está em outro jardim. O lugar dela aqui continua guardado.'
      : person.died === null
        ? null
        : endingOf(person),
    lived: person.died === null ? (world.tick - person.born) / 20 : person.lived,
    traits: person.traits ?? [],
    words: person.words ?? 0,
    friend: person.friend ?? null,
    named: person.named,
    story: [...(person.story ?? [])].sort((a, b) => a.tick - b.tick),
    grandparents: find(parents.flatMap((one) => [one.parentA, one.parentB])).map(asKin),
    parents: parents.map(asKin),
    siblings: siblings.map(asKin),
    children: children.map(asKin),
    grandchildren,
    steps,
    stamps: person.visa?.stamps ?? [],
  };
}

/** Todas as que o jardim lembra, das mais novas às mais velhas. */
export interface PersonLine extends Kin {
  named: boolean;
  children: number;
  died: number | null;
  hatched: boolean;
}

export function readPeople(world: World): PersonLine[] {
  if (!world.hasResource(RegistryResource)) return [];
  return [...world.getResource(RegistryResource).people.values()].reverse().map((person) => ({
    ...asKin(person),
    named: person.named,
    children: person.children,
    died: person.died,
    hatched: person.hatched,
  }));
}

// --- OS GENES DO JARDIM ----------------------------------------------------------

export interface GeneLine {
  key: string;
  name: string;
  low: string;
  high: string;
  /** A média de quem está vivo, e de onde a onde vai. Meio é o ancestral. */
  mean: number;
  from: number;
  to: number;
}

export const GENE_TEXT: ReadonlyArray<readonly [keyof typeof GENE, string, string, string]> = [
  ['hue', 'cor do corpo', 'puxa para o verde', 'puxa para o vermelho'],
  ['fur', 'pelagem', 'pele nua, para o calor', 'lã, para a neve'],
  ['ears', 'cabeça', 'caídas, chifres, galhada', 'redondas, de coelho, de raposa'],
  ['tail', 'cauda', 'folha, nadadeira', 'pompom, fina, peluda'],
  ['crest', 'alto da cabeça', 'broto, flor', 'topete, crina'],
  ['pattern', 'desenho do pelo', 'sardas, máscara', 'manchas, listras'],
  ['glow', 'brilho no escuro', 'apagada', 'brilha de noite'],
  ['size', 'tamanho', 'miúda', 'grandona'],
  ['speed', 'velocidade', 'devagar', 'rápida'],
  ['vision', 'visão', 'enxerga perto', 'enxerga longe'],
  ['metabolism', 'metabolismo', 'gasta pouco', 'gasta muito e come mais'],
  ['fertility', 'fertilidade', 'poucos ovos', 'muitos ovos'],
  ['longevity', 'vida', 'curta', 'longa'],
  ['immunity', 'defesa', 'adoece fácil', 'quase não adoece'],
  ['stomach', 'estômago', 'passa mal à toa', 'aguenta de tudo'],
  ['curiosity', 'curiosidade', 'cautelosa', 'curiosa'],
  ['bravery', 'coragem', 'medrosa', 'corajosa'],
  ['aggression', 'agressividade', 'pacífica', 'briguenta'],
  ['kindness', 'gentileza', 'egoísta', 'gentil'],
  ['sociability', 'convívio', 'solitária', 'sociável'],
  ['activity', 'energia', 'preguiçosa', 'agitada'],
  ['playfulness', 'brincadeira', 'séria', 'brincalhona'],
];

/** Onde a espécie está, gene por gene. É a evolução, medida em quem está vivo. */
export function readGenePool(world: World): GeneLine[] {
  const sums = new Float64Array(GENE_COUNT);
  const low = new Float64Array(GENE_COUNT).fill(1);
  const high = new Float64Array(GENE_COUNT);
  let count = 0;
  world.store(Creature).forEach((_tag, id) => {
    const genome = world.store(CreatureGenome).get(id);
    if (!genome) return;
    count += 1;
    for (let i = 0; i < GENE_COUNT; i++) {
      const gene = genome[i] ?? 0.5;
      sums[i]! += gene;
      low[i] = Math.min(low[i]!, gene);
      high[i] = Math.max(high[i]!, gene);
    }
  });
  if (count === 0) return [];
  return GENE_TEXT.map(([key, name, less, more]) => {
    const i = GENE[key];
    return {
      key,
      name,
      low: less,
      high: more,
      mean: sums[i]! / count,
      from: low[i]!,
      to: high[i]!,
    };
  });
}
