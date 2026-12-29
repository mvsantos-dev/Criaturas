import {
  ANCESTRAL_LOOK,
  BIOME,
  COAT,
  CREST,
  EARS,
  PATTERN,
  TAIL,
  silhouetteKey,
  toOklch,
  type Look,
} from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import { Appearance, Creature } from '@creatures';
import { biomeIn } from '@world';
import { chronicle } from './chronicle';
import { RegistryResource, personOf, type Registry } from './registry';

/**
 * AS LINHAGENS — quando uma diferença vira um povo.
 *
 * Uma criatura com orelha de coelho é uma mutação. Quatro, todas netas da mesma,
 * vivendo na serra, são OUTRA COISA — e o jardim precisa ter uma palavra para
 * isso, senão a evolução acontece e ninguém repara.
 *
 * Este sistema não cria nada: ele reconhece. Olha a silhueta de quem está vivo,
 * e quando uma forma nova passa a ser de vários, dá um nome a ela pelo que se vê
 * e por onde ela mora. E quando a última morre, escreve o fim.
 */
export interface LineageRecord {
  id: number;
  /** A silhueta que a define. */
  key: string;
  name: string;
  look: Look;
  /** De qual linhagem saiu. -1 só para a do ancestral. */
  parent: number;
  founder: string;
  /** Onde a maioria vivia quando foi reconhecida. */
  home: number;
  born: number;
  extinct: number | null;
  alive: number;
  peak: number;
}

export interface Lineages {
  list: LineageRecord[];
  nextLook: number;
}
export const LineagesResource = defineResource<Lineages>('Lineages');

export const createLineages = (): Lineages => ({
  list: [
    {
      id: 0,
      key: silhouetteKey(ANCESTRAL_LOOK),
      name: 'Tintins do Campo',
      look: ANCESTRAL_LOOK,
      parent: -1,
      founder: '',
      home: BIOME.meadow,
      born: 0,
      extinct: null,
      alive: 0,
      peak: 0,
    },
  ],
  nextLook: 0,
});

/** De quanto em quanto tempo se olha. Um povo não surge entre dois quadros. */
const LOOK_EVERY = 3;
/** Quantas iguais já são um povo, e não uma coincidência. */
const A_PEOPLE = 4;

const EAR_NOUN: Record<number, string> = {
  [EARS.round]: 'Ursinhas',
  [EARS.bunny]: 'Coelhudas',
  [EARS.fennec]: 'Raposinhas',
  [EARS.floppy]: 'Orelhudas',
  [EARS.horns]: 'Chifrudinhas',
  [EARS.antlers]: 'Galhudas',
};
const TAIL_NOUN: Record<number, string> = {
  [TAIL.puff]: 'Pomponas',
  [TAIL.cat]: 'Gatunas',
  [TAIL.bushy]: 'Raboludas',
  [TAIL.leaf]: 'Folhudas',
  [TAIL.fin]: 'Nadadeiras',
};
const CREST_NOUN: Record<number, string> = {
  [CREST.sprout]: 'Brotinhas',
  [CREST.flower]: 'Floridas',
  [CREST.tuft]: 'Topetudas',
  [CREST.mane]: 'Jubadas',
};
const COAT_NOUN: Record<number, string> = {
  [COAT.sleek]: 'Peladinhas',
  [COAT.fluffy]: 'Felpudas',
  [COAT.woolly]: 'Lanudas',
};
/** Um segundo traço, quando o primeiro já tem dona. */
const COAT_WORD: Record<number, string> = {
  [COAT.sleek]: 'lisas',
  [COAT.fluffy]: 'felpudas',
  [COAT.woolly]: 'de lã',
};
const TAIL_WORD: Record<number, string> = {
  [TAIL.puff]: 'de pompom',
  [TAIL.cat]: 'de rabo comprido',
  [TAIL.bushy]: 'de rabo fofo',
  [TAIL.leaf]: 'de folha na cauda',
  [TAIL.fin]: 'de nadadeira',
};
const CREST_WORD: Record<number, string> = {
  [CREST.sprout]: 'de broto',
  [CREST.flower]: 'de flor',
  [CREST.tuft]: 'de topete',
  [CREST.mane]: 'de juba',
};
const OF_PLACE = ['do Campo', 'do Bosque', 'da Serra', 'da Areia', 'do Brejo'];

const HUES: ReadonlyArray<readonly [number, string]> = [
  [0.04, 'rubras'],
  [0.13, 'cor de brasa'],
  [0.2, 'cor de mel'],
  [0.33, 'amarelas'],
  [0.45, 'verdes'],
  [0.56, 'cor de mar'],
  [0.76, 'azuis'],
  [0.88, 'violetas'],
  [0.97, 'cor-de-rosa'],
  [1.01, 'rubras'],
];

/** A cor do corpo em uma palavra. */
export function colourWord(rgb: number): string {
  const [l, c, h] = toOklch(rgb);
  if (c < 0.035) return l > 0.8 ? 'brancas' : l < 0.5 ? 'cor de noite' : 'cinzentas';
  if (l < 0.45) return 'cor de noite';
  return HUES.find(([limit]) => ((h % 1) + 1) % 1 < limit)?.[1] ?? 'amarelas';
}

/** O nome sai do que se vê primeiro, e de onde elas moram. */
export function nameLineage(look: Look, home: number, taken: ReadonlySet<string>): string {
  const noun =
    EAR_NOUN[look.ears] ??
    TAIL_NOUN[look.tail] ??
    COAT_NOUN[look.coat] ??
    CREST_NOUN[look.crest] ??
    'Tintins';
  const place = OF_PLACE[home] ?? OF_PLACE[0]!;
  // O que as separa das primas vem antes da cor: é o segundo traço do corpo.
  const byEars = look.ears in EAR_NOUN;
  const byTail = !byEars && look.tail in TAIL_NOUN;
  const byCoat = !byEars && !byTail && look.coat in COAT_NOUN;
  const extra = [
    byEars ? TAIL_WORD[look.tail] : undefined,
    byCoat ? undefined : COAT_WORD[look.coat],
    CREST_WORD[look.crest],
    colourWord(look.body),
    look.pattern !== PATTERN.plain ? 'pintadas' : undefined,
    'de antigamente',
  ].filter((word): word is string => !!word);
  const tries = [`${noun} ${place}`, ...extra.map((word) => `${noun} ${word} ${place}`)];
  return tries.find((name) => !taken.has(name)) ?? `${tries[0]!} ${taken.size}`;
}

/** Quantos traços separam duas silhuetas. */
const distance = (a: Look, b: Look): number =>
  (a.ears !== b.ears ? 1.2 : 0) +
  (a.tail !== b.tail ? 1 : 0) +
  (a.coat !== b.coat ? 0.9 : 0) +
  (a.crest !== b.crest ? 0.8 : 0);

/**
 * O QUANTO DUAS SE PARECEM, 0..1 — para a escolha do par.
 *
 * Preferir quem é parecido é o que deixa uma linhagem continuar existindo depois
 * que a espécie ganha sexos. Sem isso, cruzamento aleatório desfaz em três
 * gerações tudo o que a mutação levou trinta para separar.
 */
export function likeness(a: Look, b: Look): number {
  const [, , hueA] = toOklch(a.body);
  const [, , hueB] = toOklch(b.body);
  const turn = Math.abs(hueA - hueB) % 1;
  const colour = Math.min(turn, 1 - turn) * 2;
  return Math.max(0, 1 - distance(a, b) / 4.4 - colour * 0.3);
}

export const lineageSystem: System = {
  name: 'lineage',
  update(world, dt) {
    if (!world.hasResource(LineagesResource)) return;
    const lineages = world.getResource(LineagesResource);
    lineages.nextLook -= dt;
    if (lineages.nextLook > 0) return;
    lineages.nextLook = LOOK_EVERY;

    const registry = world.hasResource(RegistryResource)
      ? world.getResource(RegistryResource)
      : null;
    const looks = world.store(Appearance);
    const groups = new Map<string, number[]>();
    world.store(Creature).forEach((_tag, entity) => {
      const look = looks.get(entity)?.look;
      if (!look) return;
      const key = silhouetteKey(look);
      const group = groups.get(key);
      if (group) group.push(entity);
      else groups.set(key, [entity]);
    });

    // --- Quem já tem nome -----------------------------------------------------
    for (const record of lineages.list) {
      const members = groups.get(record.key) ?? [];
      record.alive = members.length;
      record.peak = Math.max(record.peak, members.length);
      for (const entity of members) {
        const person = personOf(world, entity);
        if (person) person.lineage = record.id;
      }
      if (members.length === 0 && record.extinct === null && record.peak > 0) {
        record.extinct = world.tick;
        const last = lastOf(registry, record);
        chronicle(
          world,
          `fim-linhagem-${record.id}`,
          last
            ? `As ${record.name} acabaram. ${last} foi a última`
            : `As ${record.name} acabaram. Não há mais nenhuma`,
          true,
        );
      } else if (members.length > 0 && record.extinct !== null) {
        // A mesma forma voltou a nascer. Acontece, e merece ser contado.
        record.extinct = null;
        chronicle(
          world,
          `volta-linhagem-${record.id}-${world.tick}`,
          `As ${record.name} voltaram a nascer no jardim`,
          true,
        );
      }
    }

    // --- Quem acabou de virar um povo -------------------------------------------
    for (const [key, members] of groups) {
      if (members.length < A_PEOPLE) continue;
      if (lineages.list.some((record) => record.key === key)) continue;
      recognise(world, lineages, key, members);
    }
  },
};

function recognise(world: World, lineages: Lineages, key: string, members: number[]): void {
  const looks = world.store(Appearance);
  const transforms = world.store(Transform);
  const votes = [0, 0, 0, 0, 0];
  let eldest = members[0]!;
  let eldestSerial = Infinity;
  for (const entity of members) {
    const spot = transforms.get(entity);
    if (spot) votes[biomeIn(world, spot.x, spot.y)]! += 1;
    const serial = personOf(world, entity)?.serial ?? entity;
    if (serial < eldestSerial) {
      eldestSerial = serial;
      eldest = entity;
    }
  }
  const home = votes.indexOf(Math.max(...votes));
  const look = looks.get(eldest)!.look;

  // De quem ela saiu: a linhagem mais parecida entre as que já existiam. No
  // empate, a mais nova — é mais provável descender de quem está mais perto.
  let parent = 0;
  let nearest = Infinity;
  for (const record of lineages.list) {
    const far = distance(record.look, look);
    if (far <= nearest) {
      nearest = far;
      parent = record.id;
    }
  }

  const founder = personOf(world, eldest)?.name ?? '?';
  const record: LineageRecord = {
    id: lineages.list.length,
    key,
    name: nameLineage(look, home, new Set(lineages.list.map((other) => other.name))),
    look,
    parent,
    founder,
    home,
    born: world.tick,
    extinct: null,
    alive: members.length,
    peak: members.length,
  };
  lineages.list.push(record);
  for (const entity of members) {
    const person = personOf(world, entity);
    if (person) person.lineage = record.id;
  }
  chronicle(
    world,
    `linhagem-${record.id}`,
    `Surgiu um povo novo: as ${record.name}. ${founder} é a mais antiga delas`,
    true,
  );
}

function lastOf(registry: Registry | null, record: LineageRecord): string | null {
  if (!registry) return null;
  let last: { name: string; died: number } | null = null;
  for (const person of registry.people.values()) {
    if (person.lineage !== record.id || person.died === null) continue;
    if (!last || person.died > last.died) last = { name: person.name, died: person.died };
  }
  return last?.name ?? null;
}

export const lineageOf = (world: World, entity: number): LineageRecord | null => {
  if (!world.hasResource(LineagesResource)) return null;
  const look = world.store(Appearance).get(entity)?.look;
  if (!look) return null;
  const key = silhouetteKey(look);
  return world.getResource(LineagesResource).list.find((record) => record.key === key) ?? null;
};
