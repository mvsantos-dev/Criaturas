import { TOOL_COUNT } from './tools';

/**
 * OS PODERES.
 *
 * O cinto é o que uma MÃO faz: dar de comer, esfregar, pegar. Isto é o que só
 * quem está acima do jardim faz: chamar chuva, abrir um lago, acender o dia.
 *
 * A regra é a mesma das ferramentas — não há botão que aja sozinho; escolher um
 * poder só muda o que a sua mão quer dizer no jardim. E não há mana, nem recarga,
 * nem preço. O limite é outro, e é delas: MILAGRE REPETIDO DEIXA DE SER MILAGRE.
 * Quem vê chover por sua vontade pela primeira vez cai de joelhos; na décima, abre
 * a boca para beber.
 *
 * Os números continuam os das ferramentas de propósito: na mão cabe uma coisa por
 * vez, e "o que está na mão" é um estado só.
 */
export const POWER = {
  /** 🌧️ Uma nuvem que segue a mão e chove. */
  rain: 8,
  /** ☀️ Uma coluna de sol. */
  sun: 9,
  /** ⚡ Um raio. */
  bolt: 10,
  /** 💨 Uma rajada, para o lado que a mão for. */
  wind: 11,
  /** 🌱 Faz brotar. */
  life: 12,
  /** 💧 Abre água na terra. */
  water: 13,
  /** ⛰️ Fecha a água com terra. */
  land: 14,
  /** 💛 Cura quem você tocar, e apressa o ovo. */
  bless: 15,
  /** 🌗 Faz anoitecer, ou amanhecer. */
  sky: 16,
  /** 🗣️ Diz uma palavra em voz alta, para quem entender. */
  voice: 17,
} as const;

export type PowerId = (typeof POWER)[keyof typeof POWER];

export const POWERS: readonly PowerId[] = Object.values(POWER);
export const POWER_COUNT = POWERS.length;
export const isPower = (tool: number): tool is PowerId =>
  tool >= TOOL_COUNT && tool < TOOL_COUNT + POWER_COUNT;

interface PowerInfo {
  name: string;
  hint: string;
  /** A tecla, na fileira de letras: Q é a chuva, P é a voz. */
  key: string;
  /** Até onde ele alcança, em pixels de mundo. É o anel que a mão mostra. */
  radius: number;
  color: number;
}

const INFO: Record<PowerId, PowerInfo> = {
  [POWER.rain]: {
    name: 'chuva',
    hint: 'segure e arraste: a nuvem vai com a mão',
    key: 'q',
    radius: 70,
    color: 0x7fc4ee,
  },
  [POWER.sun]: {
    name: 'sol',
    hint: 'segure: um facho de luz onde você apontar',
    key: 'w',
    radius: 56,
    color: 0xffdc5e,
  },
  [POWER.bolt]: {
    name: 'raio',
    hint: 'toque: cai um raio ali. Árvore pega fogo',
    key: 'e',
    radius: 20,
    color: 0xfff3a0,
  },
  [POWER.wind]: {
    name: 'vento',
    hint: 'arraste depressa: o vento sopra para lá',
    key: 'r',
    radius: 76,
    color: 0xdff4ff,
  },
  [POWER.life]: {
    name: 'vida',
    hint: 'passe a mão: brota mato, flor e árvore',
    key: 't',
    radius: 34,
    color: 0x9be05a,
  },
  [POWER.water]: {
    name: 'abrir lago',
    hint: 'arraste no chão para cavar um lago',
    key: 'y',
    radius: 24,
    color: 0x4fa8e6,
  },
  [POWER.land]: {
    name: 'erguer terra',
    hint: 'arraste na água para fazer terra firme',
    key: 'u',
    radius: 24,
    color: 0xc79a5e,
  },
  [POWER.bless]: {
    name: 'bênção',
    hint: 'toque uma criatura para curar, ou um ovo para chocar',
    key: 'i',
    radius: 16,
    color: 0xffb3c4,
  },
  [POWER.sky]: {
    name: 'dia e noite',
    hint: 'toque o jardim: o céu gira',
    key: 'o',
    radius: 0,
    color: 0xb7a6ff,
  },
  [POWER.voice]: {
    name: 'voz',
    hint: 'escolha uma palavra e diga perto delas',
    key: 'p',
    radius: 170,
    color: 0xeaf2ff,
  },
};

export const powerInfo = (power: PowerId): PowerInfo => INFO[power];
/** O poder daquela tecla, ou -1. */
export const powerForKey = (key: string): number =>
  POWERS.find((power) => INFO[power].key === key.toLowerCase()) ?? -1;

/**
 * OS DESENHOS, dezesseis por dezesseis, em letras.
 *
 * A mesma figura vai no botão e na sua mão dentro do jardim, então ela mora aqui,
 * no núcleo, e não na interface nem no renderer.
 */
export const POWER_PALETTE: Readonly<Record<string, number>> = {
  k: 0x241a12,
  w: 0xffffff,
  c: 0xd6e6f5,
  g: 0x9fb4d2,
  b: 0x5fb0e0,
  B: 0x2f6fb0,
  D: 0x2a2f63,
  y: 0xffd93b,
  o: 0xf08c2c,
  r: 0xe0566a,
  P: 0xf59aa8,
  l: 0xa2d45c,
  n: 0x5f9a3c,
  N: 0x2f5b36,
  t: 0x9a6c3e,
  T: 0x6a4a2c,
};

const ART: Record<PowerId, readonly string[]> = {
  [POWER.rain]: [
    '................',
    '.....kkkk.......',
    '....kwwwwkkk....',
    '...kwwwwwwwwk...',
    '..kwwwwwwwwwwk..',
    '.kwwwwwwwwwwwwk.',
    'kwwwwwwwwwwwwwck',
    'kccwwwwwwwwwwccg',
    'kgccccccccccccgk',
    '.kkkkkkkkkkkkkk.',
    '................',
    '...b....b....b..',
    '..bB...bB...bB..',
    '......b....b....',
    '.b...bB...bB....',
    'bB..............',
  ],
  [POWER.sun]: [
    '.......kk.......',
    '..kk..kyyk..kk..',
    '..kyk.kyyk.kyk..',
    '...kyk.kk.kyk...',
    '....kkyyyykk....',
    '....kyyyyyyk....',
    '.kkkyywwyyyykkk.',
    'kyykyywyyyyykyyk',
    'kyykyyyyyyyokyyk',
    '.kkkyyyyyyookkk.',
    '....kyyyyook....',
    '....kkoooookk...',
    '...kyk.kk.kyk...',
    '..kyk.kyyk.kyk..',
    '..kk..kyyk..kk..',
    '.......kk.......',
  ],
  [POWER.bolt]: [
    '.......kkkkkkk..',
    '......kyyyyyyk..',
    '.....kyywwyyk...',
    '.....kywwyyk....',
    '....kyywwyk.....',
    '....kywwyk......',
    '...kyywwykkkk...',
    '...kywwyyyyyk...',
    '...kkkkywwyk....',
    '......kywyk.....',
    '.....kywyk......',
    '.....kyyk.......',
    '....kyyk........',
    '....kok.........',
    '...kok..........',
    '...kk...........',
  ],
  [POWER.wind]: [
    '................',
    '.......kkkk.....',
    '......kwwwwk....',
    '......kckkwwk...',
    '.......k..kwk...',
    '..kkkkkkkkwwk...',
    '.kwwwwwwwwwk....',
    '..kkkkkkkkk.kk..',
    '...........kwwk.',
    '.kkkkkkkkkkkkwwk',
    'kwwwwwwwwwwwwwck',
    '.kkkkkkkkkkkkkk.',
    '...kkkkkkk......',
    '..kwwwwwwwk.....',
    '...kkkkkkwk.....',
    '........kk......',
  ],
  [POWER.life]: [
    '................',
    '..kkkk....kkkk..',
    '.klllnk..knnnnk.',
    'klllllnkknlllnnk',
    'klllnnnkknlllnnk',
    '.knnnnnkknnnnnk.',
    '..kknnnNNnnnkk..',
    '....kkkNNkkk....',
    '......kNNk......',
    '......kNNk......',
    '....kkkNNkkk....',
    '...ktttttttTk...',
    '..ktttTtttTTTk..',
    '..kttttttTTTTk..',
    '...kkkkkkkkkk...',
    '................',
  ],
  [POWER.water]: [
    '.......kk.......',
    '......kbbk......',
    '.....kbwbbk.....',
    '.....kbwbbk.....',
    '....kbwbbbBk....',
    '....kbwbbbBk....',
    '...kbbbbbbBBk...',
    '...kbbbbbBBBk...',
    '....kbbbBBBk....',
    '.....kkkkkk.....',
    '..kkk.kkkk.kkk..',
    '.kwwbkbwwbkbwwk.',
    'kbbbbbbbbbbbbbbk',
    'kBBbbBBBbbBBBbbk',
    '.kBBBBBBBBBBBBk.',
    '..kkkkkkkkkkkk..',
  ],
  [POWER.land]: [
    '................',
    '.......kkk......',
    '.....kklllkk....',
    '....klllnnllk...',
    '...kllnnttnnlk..',
    '..klnntttttnnlk.',
    '..knttttTttttnk.',
    '.knttTttttttTtk.',
    '.kttttttTtttttTk',
    'ktttTtttttttTtTk',
    'kttttttttTttttTk',
    'kTTttTttttttTTTk',
    '.kTTTTTTTTTTTTk.',
    '..kkkkkkkkkkkk..',
    '................',
    '................',
  ],
  [POWER.bless]: [
    '....kkkkkkkk....',
    '...kyyyyyyyyk...',
    '...kykkkkkkyk...',
    '...kyyyyyyyyk...',
    '....kkkkkkkk....',
    '................',
    '..kkkk....kkkk..',
    '.kPPPrk..kPPrrk.',
    'kPwwPrrkkrrrrrrk',
    'kPwPrrrrrrrrrrrk',
    'kPrrrrrrrrrrrrrk',
    '.krrrrrrrrrrrrk.',
    '..krrrrrrrrrrk..',
    '...kkrrrrrrkk...',
    '.....kkrrkk.....',
    '.......kk.......',
  ],
  [POWER.sky]: [
    '.....kkkkkk.....',
    '...kkyyyDDDkk...',
    '..kyyyyyDDDDDk..',
    '.kyywyyyDDwDDDk.',
    '.kywyyyyDDDDDDk.',
    'kyywyyyyDDDDDwDk',
    'kyyyyyyyDwDDDDDk',
    'kyyyyyyyDDDDDDDk',
    'kyyyyyyyDDDDwDDk',
    'kyyyyyyyDDDDDDDk',
    'kyyyyyyoDDwDDDDk',
    '.kyyyyooDDDDDDk.',
    '.koyyyooDDDDwDk.',
    '..kooyooDDDDDk..',
    '...kkoooDDDkk...',
    '.....kkkkkk.....',
  ],
  [POWER.voice]: [
    '................',
    '..kkkkkkkkkkkk..',
    '.kwwwwwwwwwwwwk.',
    'kwwwwwwwwwwwwwwk',
    'kwwBBwwBBwwBBwwk',
    'kwwBBwwBBwwBBwwk',
    'kwwwwwwwwwwwwwwk',
    'kcwwwwwwwwwwwwck',
    '.kccwwwccccccck.',
    '..kkkcwwkkkkkk..',
    '....kcwk........',
    '...kcwk.........',
    '...kwk..........',
    '...kk...........',
    '................',
    '................',
  ],
};

export const POWER_ART = 16;
export const powerArt = (power: PowerId): readonly string[] => ART[power];
