import type { Put } from './figure';

/**
 * O QUE CORRE POR DENTRO DELAS.
 *
 * No jogo de 1996 cada criatura carregava um sangue com dezenas de substâncias, e quase
 * tudo que ela era — fome, medo, gripe — acontecia ali. Aqui são catorze, e cada uma faz
 * pelo menos uma coisa que se VÊ de fora. O que está nesta lista e não muda nada no
 * jardim seria enfeite, e enfeite não entra.
 */
export const CHEM = {
  // --- Hormônios
  adrenaline: 0,
  cortisol: 1,
  oxytocin: 2,
  dopamine: 3,
  melatonin: 4,
  spring: 5,
  // --- Venenos
  toadstool: 6,
  rot: 7,
  sting: 8,
  // --- Remédios, na ordem das ervas
  mint: 9,
  eucalyptus: 10,
  chamomile: 11,
  arnica: 12,
  boldo: 13,
} as const;
export type ChemId = (typeof CHEM)[keyof typeof CHEM];
export const CHEM_COUNT = 14;

export type ChemGroup = 'hormone' | 'toxin' | 'remedy';
export interface ChemInfo {
  group: ChemGroup;
  name: string;
  /** O que faz, numa linha: aparece na ficha. */
  does: string;
  /** Segundos até sobrar metade. */
  half: number;
}

export const CHEMS: readonly ChemInfo[] = [
  { group: 'hormone', name: 'adrenalina', does: 'corre mais e sente menos dor', half: 9 },
  { group: 'hormone', name: 'cortisol', does: 'aperto: o corpo se defende pior', half: 70 },
  { group: 'hormone', name: 'ocitocina', does: 'carinho: espanta medo e solidão', half: 55 },
  { group: 'hormone', name: 'dopamina', does: 'gosto: aprende mais depressa', half: 40 },
  { group: 'hormone', name: 'melatonina', does: 'noite: traz o sono', half: 60 },
  {
    group: 'hormone',
    name: 'primaverina',
    does: 'vontade de par; aflição e doença apagam',
    half: 150,
  },
  { group: 'toxin', name: 'veneno de cogumelo', does: 'queima por dentro', half: 34 },
  { group: 'toxin', name: 'comida estragada', does: 'embrulha a barriga', half: 48 },
  { group: 'toxin', name: 'peçonha', does: 'dói e amolece', half: 40 },
  { group: 'remedy', name: 'hortelã', does: 'assenta a barriga', half: 34 },
  { group: 'remedy', name: 'eucalipto', does: 'limpa o peito', half: 34 },
  { group: 'remedy', name: 'camomila', does: 'baixa a febre e acalma', half: 34 },
  { group: 'remedy', name: 'arnica', does: 'tira a dor', half: 30 },
  { group: 'remedy', name: 'boldo', does: 'corta qualquer veneno', half: 26 },
];

/** O que se pega. Cada um tem a sua defesa, e ela lembra. */
export const GERM = { cold: 0, belly: 1, fever: 2 } as const;
export type GermId = (typeof GERM)[keyof typeof GERM];
export const GERM_COUNT = 3;

export interface GermInfo {
  name: string;
  /** Com artigo: "pegou um resfriado", "sarou do resfriado", "o resfriado passou". */
  a: string;
  of: string;
  the: string;
  /** Como ela fica: "resfriada". */
  state: string;
  /** De onde vem. */
  from: string;
  remedy: number;
}
export const GERMS: readonly GermInfo[] = [
  {
    name: 'resfriado',
    a: 'um resfriado',
    of: 'do resfriado',
    the: 'o resfriado',
    state: 'resfriada',
    from: 'Vem do frio e da chuva, e passa de uma para a outra no espirro.',
    remedy: CHEM.eucalyptus,
  },
  {
    name: 'dor de barriga',
    a: 'dor de barriga',
    of: 'da dor de barriga',
    the: 'a dor de barriga',
    state: 'com dor de barriga',
    from: 'Vem de fruta podre e de viver encardida.',
    remedy: CHEM.mint,
  },
  {
    name: 'febre do brejo',
    a: 'a febre do brejo',
    of: 'da febre do brejo',
    the: 'a febre',
    state: 'com febre',
    from: 'Vem dos mosquitos do brejo, à noite.',
    remedy: CHEM.chamomile,
  },
];

// --- AS ERVAS --------------------------------------------------------------------

/** As ferramentas de remédio, logo depois das máquinas. */
export const REMEDY = {
  mint: 29,
  eucalyptus: 30,
  chamomile: 31,
  arnica: 32,
  boldo: 33,
} as const;
export type RemedyId = (typeof REMEDY)[keyof typeof REMEDY];
export const REMEDIES: readonly RemedyId[] = Object.values(REMEDY);
export const isRemedy = (tool: number): tool is RemedyId =>
  tool >= REMEDY.mint && tool <= REMEDY.boldo;
export const chemOf = (remedy: number): number => CHEM.mint + (remedy - REMEDY.mint);

export interface RemedyInfo {
  key: string;
  name: string;
  the: string;
  heals: string;
  /** Onde nasce, com a preposição. */
  grows: string;
  biome: number;
}
const REMEDY_INFO: Record<RemedyId, RemedyInfo> = {
  [REMEDY.mint]: {
    key: 'mint',
    name: 'hortelã',
    the: 'a hortelã',
    heals: 'dor de barriga e comida estragada',
    grows: 'no Campo da Cerejeira',
    biome: 0,
  },
  [REMEDY.eucalyptus]: {
    key: 'eucalyptus',
    name: 'eucalipto',
    the: 'o eucalipto',
    heals: 'resfriado',
    grows: 'no Bosque Velho',
    biome: 1,
  },
  [REMEDY.chamomile]: {
    key: 'chamomile',
    name: 'camomila',
    the: 'a camomila',
    heals: 'febre, e acalma quem está aflita',
    grows: 'no Brejo dos Sapos',
    biome: 4,
  },
  [REMEDY.arnica]: {
    key: 'arnica',
    name: 'arnica',
    the: 'a arnica',
    heals: 'dor de pancada, de queda e de tapa',
    grows: 'na Serra Branca',
    biome: 2,
  },
  [REMEDY.boldo]: {
    key: 'boldo',
    name: 'boldo',
    the: 'o boldo',
    heals: 'veneno de cogumelo e peçonha',
    grows: 'nas Terras Quentes',
    biome: 3,
  },
};
export const remedyInfo = (id: RemedyId): RemedyInfo => REMEDY_INFO[id];

export const HERB_W = 16;
export const HERB_H = 16;

/**
 * Cinco silhuetas que não se confundem: pé de folha, ramo pendente, margaridas, flor
 * amarela desgrenhada, e a moita prateada do boldo. Sem contorno, como tudo que é planta.
 */
const HERB_INK: Readonly<Record<string, number>> = {
  s: 0x5d7a3a,
  b: 0x7a5636,
  g: 0x5fc072,
  G: 0x379a58,
  h: 0x9fe8a4,
  e: 0x8fc6b4,
  E: 0x5f9c94,
  x: 0xc4ead8,
  w: 0xffffff,
  y: 0xf7c93a,
  o: 0xe58f26,
  l: 0xa9bf8a,
  L: 0x7f9a68,
  p: 0xb48ae0,
};

const HERB_ART: Record<RemedyId, { ripe: readonly string[]; bare: readonly string[] }> = {
  [REMEDY.mint]: {
    ripe: [
      '................',
      '.......hh.......',
      '......hgGh......',
      '...hh.gGgg.hh...',
      '..hggG.sg.Gggh..',
      '..gGgg.s..ggGg..',
      '...gg.hsh..gg...',
      '.hh..hgsgh..hh..',
      'hgGg.ggsGg.gGgh.',
      'ggggG.gs.gGgggg.',
      '.gg.gg.s.gg.gg..',
      '..hggG.s.Gggh...',
      '..gGggGsGggGg...',
      '...gg.gsg.gg....',
      '.......s........',
      '......sss.......',
    ],
    bare: [
      ...Array<string>(9).fill('................'),
      '.......s........',
      '.....s.s........',
      '......ss..s.....',
      '.......s.s......',
      '..s....ss..g....',
      '...s.g.s.s......',
      '......sss.......',
    ],
  },
  [REMEDY.eucalyptus]: {
    ripe: [
      '.......xe.......',
      '......xeE.ex....',
      '...xe..bb.eE....',
      '..xeE..b.bb.xe..',
      '...bb.bb...beE..',
      '.xe..bb..xe.b...',
      'xeE...b.xeEb....',
      '..bb..b..bb.xe..',
      '.e..b.b.b..xeE..',
      'xeE..bbb..bb....',
      '.E....bb.b...e..',
      '...xe.bbb..xeE..',
      '..xeEbbb.bb.E...',
      '......bb........',
      '......bb........',
      '.....bbbb.......',
    ],
    bare: [
      ...Array<string>(5).fill('................'),
      '.........b......',
      '......b.b.......',
      '..b...b.b...b...',
      '...b..bb...b....',
      '....b.bb..b.....',
      '.....bbb.b......',
      '......bbb.......',
      '......bb..e.....',
      '......bb........',
      '......bb........',
      '.....bbbb.......',
    ],
  },
  [REMEDY.chamomile]: {
    ripe: [
      '................',
      '....w...........',
      '...wyw....w.....',
      '..wyoyw..wyw....',
      '...wyw..wyoyw...',
      '....w....wyw....',
      '....s.....w..w..',
      '.w..s.....s.wyw.',
      'wyw.s.w...swyoyw',
      'yoyw.wyw..s.wyw.',
      'wyw.wyoyw.s..w..',
      '.w...wyw.ss..s..',
      '.s.s..w..s..s...',
      '..ss..s..s.ss...',
      '...ssgsg.sgs....',
      '...gsgsgsgsg....',
    ],
    bare: [
      ...Array<string>(9).fill('................'),
      '..........s.....',
      '....s.....s.....',
      '.s..s....s..s...',
      '..s..s...s.s....',
      '..ss..s..s.s....',
      '...ssgsg.sgs....',
      '...gsgsgsgsg....',
    ],
  },
  [REMEDY.arnica]: {
    ripe: [
      '................',
      '......y..y......',
      '....y.yyy.y.....',
      '.....yyoyy......',
      '....yyoooyyy....',
      '..y..yyoyy......',
      '.yyy..yyy.y.y...',
      'yyoyy..s...yyy..',
      '.yyy...s..yyoyy.',
      '..s....s...yyy..',
      '...s...s....s...',
      '....s..s...s....',
      '..gg.s.s..s.gg..',
      '.gGGg.sssg.gGGg.',
      '..gGGgGsGGgGGg..',
      '....gg.s.gg.....',
    ],
    bare: [
      ...Array<string>(10).fill('................'),
      '.......s........',
      '.......s........',
      '..gg...s....gg..',
      '.gGGg..s.g.gGGg.',
      '..gGGgGsGGgGGg..',
      '....gg.s.gg.....',
    ],
  },
  [REMEDY.boldo]: {
    ripe: [
      '.......p........',
      '......ppp...p...',
      '...p...p...ppp..',
      '..ppp..s....p...',
      '...p...s....s...',
      '...s.xlLl..s....',
      '..xlLlllLlxlLl..',
      '.xllLlllLllLlll.',
      '.lLllxlLllllLlL.',
      'xllLllllLlxllLll',
      'lLlllLxlllllLlLl',
      '.lLlllLlLlxlllL.',
      '..LllLllllLlLl..',
      '...LLlLsLlLL....',
      '.......s........',
      '......bbb.......',
    ],
    bare: [
      ...Array<string>(9).fill('................'),
      '....l...........',
      '.....b....l.....',
      '..l...b..b......',
      '...b..bsb..l....',
      '....bb.s.bb.....',
      '.......s........',
      '......bbb.......',
    ],
  },
};

/** O pé, carregado ou recém-colhido. */
export function drawHerb(put: Put, id: RemedyId, ripe: boolean): void {
  const rows = HERB_ART[id][ripe ? 'ripe' : 'bare'];
  rows.forEach((row, y) => {
    for (let x = 0; x < HERB_W; x++) {
      const ink = HERB_INK[row[x] ?? '.'];
      if (ink !== undefined) put(x, y, ink);
    }
  });
}
