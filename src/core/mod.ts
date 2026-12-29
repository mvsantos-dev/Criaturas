import { BIOME, BIOME_COUNT } from './flora';
import { CHEM } from './chemistry';
import { WORD_TEXT } from './language';
import { plainName, plainText } from './plain';

/**
 * UM MOD É UMA FOLHA DE PAPEL, NÃO UM PROGRAMA.
 *
 * Quem faz um mod escreve num arquivo o que existe — uma comida, um presente, nomes,
 * palavras, regras — e o jardim sabe o que fazer com isso. Nada do que está ali é
 * executado: um mod baixado de qualquer lugar pode, no pior caso, ser feio.
 *
 * As chaves são em português porque quem escreve é gente, e gente erra a mão. Por isso a
 * leitura não para no primeiro erro: aproveita o que dá e devolve uma lista do que não
 * entendeu, com o lugar e o porquê. `docs/MODS.md` é o manual.
 */
export interface ModPicture {
  width: number;
  height: number;
  /** Linha a linha. −1 é vazio. */
  pixels: number[];
}

export interface ModThing {
  kind: 'food' | 'gift';
  name: string;
  /** "o brigadeiro", "um brigadeiro": as duas formas que as frases pedem. */
  the: string;
  one: string;
  about: string;
  picture: ModPicture;
  /** Quanto enche. 1 é uma fruta. */
  feeds: number;
  /** −1 elas detestam, 1 elas adoram. */
  joy: number;
  /** O que solta no sangue (`CHEM`), ou −1. */
  effect: number;
  dose: number;
  poison: boolean;
  /** Macio: abraça-se quando o mundo pesa. */
  soft: boolean;
  /** Em que lugar da ilha dá, ou −1 para qualquer um. */
  biome: number;
  /** Quantas vezes mais comum que uma fruta do jardim. 0: só quando você põe. */
  often: number;
}

export interface ModRules {
  hunger: number;
  thirst: number;
  aging: number;
  hatching: number;
  mutation: number;
}
export const PLAIN_RULES: Readonly<ModRules> = {
  hunger: 1,
  thirst: 1,
  aging: 1,
  hatching: 1,
  mutation: 1,
};

export interface ModPack {
  /** O mesmo nome do mesmo autor é o mesmo mod: abrir de novo atualiza. */
  id: string;
  name: string;
  author: string;
  about: string;
  things: ModThing[];
  names: string[];
  /** Palavra do jogo (`WORD`) e como passa a se escrever. */
  words: [number, string][];
  rules: ModRules;
  /** Códigos do correio: gente que vem junto. */
  guests: string[];
}

export interface ModReading {
  /** `null`: não deu para aproveitar nada. */
  pack: ModPack | null;
  /** O que não se entendeu, em frases para quem está escrevendo. */
  problems: string[];
}

export const MOD_FORMAT = 'criaturas-mod';
export const MOD_VERSION = 1;
/** Um mod de verdade tem uns poucos KB. */
export const MOD_BYTES_MOST = 400_000;
export const MOD_PICTURE_MOST = 16;
const THINGS_MOST = 24;
const NAMES_MOST = 200;
const GUESTS_MOST = 6;
const PROBLEMS_MOST = 20;
const RULE_LEAST = 0.25;
const RULE_MOST = 4;

export const MOD_EFFECTS: Readonly<Record<string, number>> = {
  energia: CHEM.adrenaline,
  carinho: CHEM.oxytocin,
  gosto: CHEM.dopamine,
  sono: CHEM.melatonin,
  amor: CHEM.spring,
  enjoo: CHEM.rot,
  dor: CHEM.sting,
  digestao: CHEM.mint,
  folego: CHEM.eucalyptus,
  calma: CHEM.chamomile,
  alivio: CHEM.arnica,
  antidoto: CHEM.boldo,
};
export const MOD_PLACES: Readonly<Record<string, number>> = {
  campo: BIOME.meadow,
  bosque: BIOME.forest,
  serra: BIOME.snow,
  areia: BIOME.desert,
  brejo: BIOME.wetland,
};
export const MOD_RULES: Readonly<Record<string, keyof ModRules>> = {
  fome: 'hunger',
  sede: 'thirst',
  idade: 'aging',
  ovo: 'hatching',
  mutacao: 'mutation',
};
const ONE_OF: Readonly<Record<string, string>> = { o: 'um', a: 'uma', os: 'uns', as: 'umas' };

const PACK_KEYS = 'formato versao nome autor sobre coisas nomes palavras regras criaturas';
const THING_KEYS =
  'tipo nome artigo sobre desenho cores alimenta alegra efeito dose veneno macio lugar frequencia';

type Sheet = Record<string, unknown>;
const isSheet = (value: unknown): value is Sheet =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** Só o que é DELE: `toString` não é uma chave que alguém escreveu. */
const at = (sheet: Sheet, key: string): unknown =>
  Object.prototype.hasOwnProperty.call(sheet, key) ? sheet[key] : undefined;
/** O que era para ser texto, se for. */
const written = (sheet: Sheet, key: string): string => {
  const value = at(sheet, key);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
};
const lookup = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
/** "Digestão" e "digestao" são a mesma palavra para quem escreve à mão. */
const bare = (text: string): string =>
  text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Lê um mod. Nunca estoura: o que não serve vira uma linha em `problems`. */
export function readMod(text: string): ModReading {
  const problems: string[] = [];
  const say = (problem: string): void => {
    if (problems.length < PROBLEMS_MOST) problems.push(problem);
  };
  const nothing = (problem: string): ModReading => ({ pack: null, problems: [problem] });

  if (text.length > MOD_BYTES_MOST) return nothing('O arquivo é grande demais para ser um mod.');
  let sheet: unknown;
  try {
    // A marca invisível que o Bloco de Notas põe na frente não é erro de ninguém.
    sheet = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return nothing(`O arquivo não é um JSON válido. ${where(text, error)}`);
  }
  if (!isSheet(sheet) || at(sheet, 'formato') !== MOD_FORMAT) {
    return nothing(`Isto não parece um mod: falta "formato": "${MOD_FORMAT}".`);
  }
  if (Number(at(sheet, 'versao') ?? 1) > MOD_VERSION) {
    return nothing('Este mod foi feito para uma versão mais nova do jogo.');
  }
  const name = plainName(written(sheet, 'nome'), 32);
  if (name === '') return nothing('O mod precisa de um "nome".');
  strange(sheet, PACK_KEYS, 'no mod', say);

  const author = plainName(written(sheet, 'autor'), 32);
  const pack: ModPack = {
    id: idOf(`${name}|${author}`),
    name,
    author,
    about: plainText(written(sheet, 'sobre'), 200),
    things: [],
    names: [],
    words: [],
    rules: { ...PLAIN_RULES },
    guests: [],
  };

  const list = (key: string, most: number): unknown[] => {
    const value = at(sheet, key);
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      say(`"${key}" precisa ser uma lista, entre [ e ].`);
      return [];
    }
    if (value.length > most) say(`"${key}" tem ${value.length}; só cabem ${most}.`);
    return value.slice(0, most);
  };

  list('coisas', THINGS_MOST).forEach((one, i) => {
    const thing = readThing(one, i, say);
    if (!thing) return;
    if (pack.things.some((other) => other.name === thing.name)) {
      return say(`Há duas coisas chamadas "${thing.name}". Fica a primeira.`);
    }
    pack.things.push(thing);
  });
  for (const one of list('nomes', NAMES_MOST)) {
    const clean = typeof one === 'string' ? plainName(one, 16) : '';
    if (clean && !pack.names.includes(clean)) pack.names.push(clean);
  }
  for (const one of list('criaturas', GUESTS_MOST)) {
    if (typeof one === 'string' && /^[\w-]{20,2400}$/.test(one)) pack.guests.push(one);
    else say('Uma das "criaturas" não é um código do correio.');
  }
  const words = at(sheet, 'palavras');
  if (words !== undefined && !isSheet(words)) say('"palavras" precisa ser { "comer": "nhac" }.');
  for (const [key, value] of Object.entries(isSheet(words) ? words : {})) {
    const word = WORD_TEXT.indexOf(key.trim().toLowerCase());
    const said = typeof value === 'string' ? plainName(value, 14).toLowerCase() : '';
    if (word < 0) say(`O jogo não tem a palavra "${plainText(key, 20)}".`);
    else if (said === '') say(`A palavra "${key}" ficou sem tradução.`);
    else pack.words.push([word, said]);
  }
  const rules = at(sheet, 'regras');
  if (rules !== undefined && !isSheet(rules)) say('"regras" precisa ser { "fome": 0.5 }.');
  for (const [key, value] of Object.entries(isSheet(rules) ? rules : {})) {
    const rule = lookup(MOD_RULES, bare(key));
    if (!rule) say(`Não existe a regra "${plainText(key, 20)}".`);
    else pack.rules[rule] = number(value, 1, RULE_LEAST, RULE_MOST, `A regra "${key}"`, say);
  }

  const brings =
    pack.things.length + pack.names.length + pack.words.length + pack.guests.length > 0 ||
    Object.values(pack.rules).some((rule) => rule !== 1);
  if (!brings) {
    say('O mod não traz nada que o jardim possa usar.');
    return { pack: null, problems };
  }
  return { pack, problems };
}

function readThing(one: unknown, i: number, say: (problem: string) => void): ModThing | null {
  if (!isSheet(one)) return (void say(`A coisa ${i + 1} não está entre { e }.`), null);
  const name = plainName(written(one, 'nome'), 20).toLowerCase();
  if (name === '') return (void say(`A coisa ${i + 1} está sem "nome".`), null);
  const here = `"${name}"`;
  strange(one, THING_KEYS, `em ${here}`, say);

  const kinds: Readonly<Record<string, ModThing['kind']>> = { comida: 'food', presente: 'gift' };
  const kind = lookup(kinds, bare(written(one, 'tipo')));
  if (!kind) return (void say(`${here}: "tipo" é "comida" ou "presente".`), null);
  const picture = readPicture(at(one, 'desenho'), at(one, 'cores'), here, say);
  if (!picture) return null;

  const option = (key: string, table: Readonly<Record<string, number>>, none: string): number => {
    const value = at(one, key);
    if (value === undefined || bare(String(value)) === none) return -1;
    const found = lookup(table, bare(String(value)));
    if (found !== undefined) return found;
    say(`${here}: "${key}" pode ser ${none}, ${Object.keys(table).join(', ')}.`);
    return -1;
  };
  const amount = (key: string, fallback: number, least: number, most: number): number =>
    number(at(one, key), fallback, least, most, `${here}: "${key}"`, say);
  let article = bare(written(one, 'artigo')) || 'o';
  if (lookup(ONE_OF, article) === undefined) {
    say(`${here}: "artigo" é o, a, os ou as.`);
    article = 'o';
  }
  return {
    kind,
    name,
    the: `${article} ${name}`,
    one: `${ONE_OF[article]} ${name}`,
    about: plainText(written(one, 'sobre'), 80),
    picture,
    feeds: amount('alimenta', 1, 0, 3),
    joy: amount('alegra', 0, -1, 1),
    effect: option('efeito', MOD_EFFECTS, 'nenhum'),
    dose: amount('dose', 0.5, 0, 1),
    poison: at(one, 'veneno') === true,
    soft: at(one, 'macio') === true,
    biome: option('lugar', MOD_PLACES, 'qualquer'),
    often: amount('frequencia', 1, 0, 5),
  };
}

function readPicture(
  drawing: unknown,
  colors: unknown,
  here: string,
  say: (problem: string) => void,
): ModPicture | null {
  if (!Array.isArray(drawing) || drawing.length === 0 || !isSheet(colors)) {
    say(`${here}: faltam "desenho" (uma lista de linhas) e "cores" ({ "m": "#5b3420" }).`);
    return null;
  }
  const palette = new Map<string, number>();
  for (const [letter, value] of Object.entries(colors)) {
    const color = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typeof value === 'string' ? value : '');
    if ([...letter].length !== 1)
      say(`${here}: cada cor é UMA letra, e não "${plainText(letter, 12)}".`);
    else if (!color) say(`${here}: a cor de "${letter}" precisa ser como #5b3420.`);
    else {
      const hex = color[1]!;
      palette.set(letter, parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex, 16));
    }
  }
  const most = MOD_PICTURE_MOST;
  const rows = drawing.slice(0, most + 1).map((row) => [...String(row)]);
  const width = Math.max(...rows.map((row) => row.length));
  if (rows.length > most || width > most) {
    say(`${here}: o desenho tem ${width} por ${drawing.length}, e cabe até ${most} por ${most}.`);
    return null;
  }
  const missing = new Set<string>();
  const pixels = rows.flatMap((row) =>
    Array.from({ length: width }, (_, x) => {
      const letter = row[x] ?? '.';
      if (letter === '.' || letter === ' ') return -1;
      const color = palette.get(letter);
      if (color === undefined) missing.add(letter);
      return color ?? -1;
    }),
  );
  if (missing.size > 0) say(`${here}: faltou dizer a cor de ${[...missing].join(', ')}.`);
  if (pixels.every((pixel) => pixel < 0)) return (void say(`${here}: o desenho está vazio.`), null);
  return { width, height: rows.length, pixels };
}

function number(
  value: unknown,
  fallback: number,
  least: number,
  most: number,
  what: string,
  say: (problem: string) => void,
): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    say(`${what} precisa ser um número, sem aspas.`);
    return fallback;
  }
  const kept = Math.min(most, Math.max(least, value));
  if (kept !== value) say(`${what} vai de ${least} a ${most}: virou ${kept}.`);
  return kept;
}

/** Chave que o jogo não conhece quase sempre é uma letra trocada. */
function strange(sheet: Sheet, known: string, place: string, say: (problem: string) => void): void {
  const keys = known.split(' ');
  for (const key of Object.keys(sheet)) {
    if (!keys.includes(key)) say(`Não conheço "${plainText(key, 24)}" ${place}.`);
  }
}

/** Em que linha o JSON quebrou, se o navegador disser. */
function where(text: string, error: unknown): string {
  const position = /position (\d+)/.exec(error instanceof Error ? error.message : '');
  if (!position) return 'Confira vírgulas, aspas e chaves.';
  const line = text.slice(0, Number(position[1])).split('\n').length;
  return `Confira perto da linha ${line}: costuma ser vírgula ou aspas.`;
}

function idOf(text: string): string {
  let hash = 0x811c9dc5;
  for (const letter of text.toLowerCase()) {
    hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const keyOf = (table: Readonly<Record<string, unknown>>, value: unknown): string | undefined =>
  Object.keys(table).find((key) => table[key] === value);

/** De volta a um arquivo: é como se passa adiante um mod que já está no jardim. */
export function writeMod(pack: ModPack): string {
  const rules = Object.entries(MOD_RULES).filter(([, rule]) => pack.rules[rule] !== 1);
  const sheet: Sheet = {
    formato: MOD_FORMAT,
    versao: MOD_VERSION,
    nome: pack.name,
    autor: pack.author,
    sobre: pack.about,
    coisas: pack.things.map((thing) => {
      const { width, height, pixels } = thing.picture;
      // Mais de sessenta e duas cores num desenho de dezesseis por dezesseis: o resto do
      // alfabeto do mundo dá conta.
      const seen = [...new Set(pixels.filter((pixel) => pixel >= 0))];
      const letter = (i: number): string => LETTERS[i] ?? String.fromCodePoint(0x4e00 + i);
      const row = (y: number): string =>
        pixels
          .slice(y * width, (y + 1) * width)
          .map((pixel) => (pixel < 0 ? '.' : letter(seen.indexOf(pixel))))
          .join('');
      return {
        tipo: thing.kind === 'food' ? 'comida' : 'presente',
        nome: thing.name,
        artigo: thing.the.split(' ')[0],
        sobre: thing.about,
        desenho: Array.from({ length: height }, (_, y) => row(y)),
        cores: Object.fromEntries(
          seen.map((color, i) => [letter(i), `#${color.toString(16).padStart(6, '0')}`]),
        ),
        alimenta: thing.feeds,
        alegra: thing.joy,
        efeito: keyOf(MOD_EFFECTS, thing.effect) ?? 'nenhum',
        dose: thing.dose,
        veneno: thing.poison,
        macio: thing.soft,
        lugar: thing.biome < BIOME_COUNT ? (keyOf(MOD_PLACES, thing.biome) ?? 'qualquer') : '',
        frequencia: thing.often,
      };
    }),
    nomes: pack.names,
    palavras: Object.fromEntries(pack.words.map(([word, text]) => [WORD_TEXT[word]!, text])),
    regras: Object.fromEntries(rules.map(([key, rule]) => [key, pack.rules[rule]])),
    criaturas: pack.guests,
  };
  return `${JSON.stringify(sheet, null, 2)}\n`;
}
