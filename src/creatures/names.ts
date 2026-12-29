import { defineResource, type World } from '@engine';

/** Nomes iniciais aleatórios (o jogador pode renomear). */
export const CREATURE_NAMES: readonly string[] = [
  'Bibo',
  'Nina',
  'Tato',
  'Lumi',
  'Fofo',
  'Kiko',
  'Mel',
  'Pip',
  'Zuzu',
  'Bento',
  'Cacau',
  'Dora',
  'Enzo',
  'Gigi',
  'Ivo',
  'Juju',
  'Lila',
  'Miro',
  'Noa',
  'Teca',
  // --- Chegaram quando o jardim passou de vinte moradores ------------------
  'Aninha',
  'Babu',
  'Bela',
  'Bidu',
  'Bolota',
  'Bru',
  'Caju',
  'Caqui',
  'Chico',
  'Cora',
  'Cuca',
  'Dadá',
  'Dengo',
  'Didi',
  'Dudu',
  'Estela',
  'Fifi',
  'Filó',
  'Flor',
  'Fubá',
  'Gaia',
  'Gibi',
  'Guga',
  'Iara',
  'Jade',
  'Jambo',
  'Jiló',
  'Jojô',
  'Kika',
  'Lalá',
  'Lelê',
  'Lia',
  'Lino',
  'Lola',
  'Lua',
  'Luma',
  'Malu',
  'Manu',
  'Maroca',
  'Mika',
  'Milho',
  'Mimi',
  'Moça',
  'Mochi',
  'Moti',
  'Nando',
  'Naná',
  'Nico',
  'Nilo',
  'Olga',
  'Olivo',
  'Paçoca',
  'Pé',
  'Penélope',
  'Pipoca',
  'Pitanga',
  'Pituca',
  'Popó',
  'Quico',
  'Quitute',
  'Rita',
  'Romã',
  'Rubi',
  'Sagu',
  'Samba',
  'Sol',
  'Suri',
  'Tapioca',
  'Tico',
  'Tito',
  'Tom',
  'Tuca',
  'Tulipa',
  'Uva',
  'Vico',
  'Violeta',
  'Xodó',
  'Yara',
  'Zeca',
  'Zazá',
];

/** Nomes que vieram de um mod. Vazio, ou ausente: só os da casa. */
export const ExtraNames = defineResource<string[]>('ExtraNames');
/** Com nomes de fora, quantos batizados saem deles. */
const EXTRA_SHARE = 0.6;

/** Um nome de fora que ninguém vivo tenha, se houver e se for a vez dele. */
export function foreignName(world: World, taken: ReadonlySet<string>): string | null {
  const extra = world.hasResource(ExtraNames) ? world.getResource(ExtraNames) : [];
  if (extra.length === 0 || !world.rng.chance(EXTRA_SHARE)) return null;
  const free = extra.filter((name) => !taken.has(name));
  return free.length > 0 ? world.rng.pick(free) : null;
}

const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];

/**
 * Um nome que ninguém vivo tem.
 *
 * Com vinte nomes para cem criaturas, "Morreu Bibo" não dizia nada: havia cinco
 * Bibos. Um nome repetido não é um nome, é uma etiqueta — e é por ele que o
 * jogador lembra de alguém. O sorteio continua sendo UM (a fila de acasos do
 * mundo não muda); se o nome estiver tomado, vale o próximo livre da lista. E
 * quando a lista acabar, a família real começa: Bibo II.
 */
export function freeName(first: string, taken: ReadonlySet<string>): string {
  if (!taken.has(first)) return first;
  const start = CREATURE_NAMES.indexOf(first);
  for (let round = 1; round < ROMAN.length; round++) {
    for (let i = 0; i < CREATURE_NAMES.length; i++) {
      const base = CREATURE_NAMES[(start + i * 7) % CREATURE_NAMES.length]!;
      const name = base + ROMAN[round]!;
      if (!taken.has(name)) return name;
    }
  }
  return `${first} ${taken.size}`;
}
