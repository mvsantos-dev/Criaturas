/**
 * A APARÊNCIA — o vocabulário do corpo.
 *
 * Mora no kernel pelo mesmo motivo que as poses e a grade: quem DECIDE a
 * aparência é a genética, e quem a DESENHA são dois lugares que não se conhecem
 * — o jardim e o retrato da ficha. Os três precisam concordar sobre o que é
 * "orelha de coelho", e nenhum deles pode importar os outros.
 *
 * O ponto de partida é o Tintim: amarelo, macacão vermelho, antenas cianas.
 * Todo mundo descende dele. O zero de cada lista abaixo é o corpo DELE, e os
 * outros são o que a mutação inventou depois.
 */

/** O que há no alto da cabeça. */
export const EARS = {
  antennae: 0,
  round: 1,
  bunny: 2,
  fennec: 3,
  floppy: 4,
  horns: 5,
  antlers: 6,
} as const;

export const TAIL = { none: 0, puff: 1, cat: 2, bushy: 3, leaf: 4, fin: 5 } as const;

export const CREST = { none: 0, tuft: 1, mane: 2, sprout: 3, flower: 4 } as const;

export const PATTERN = { plain: 0, spots: 1, stripes: 2, mask: 3, freckles: 4 } as const;

/** A pelagem — e esta não é enfeite: é ela que decide onde se vive bem. */
export const COAT = { smooth: 0, fluffy: 1, woolly: 2, sleek: 3 } as const;

export interface Look {
  /** Cor do corpo. */
  body: number;
  /** Cor do macacão. */
  cloth: number;
  /** Cor das bolinhas das antenas — e do brilho, em quem brilha. */
  bulb: number;
  iris: number;
  /** Cor das manchas, da crina e de dentro das orelhas. */
  mark: number;
  ears: number;
  tail: number;
  crest: number;
  pattern: number;
  coat: number;
  /** 0..1 — o quanto ela brilha no escuro. */
  glow: number;
  /** A raridade: uma de `RARE`. Ausente em quem nasceu antes de elas existirem. */
  rare?: number;
}

/**
 * AS RARAS — o que quase ninguém nasce sendo.
 *
 * As formas acima são degraus: uma orelha mais longe da antena é mais rara, e só.
 * Estas são outra coisa. Vêm de um gene em duas cópias (ver `rarity.ts`), pulam
 * gerações, e aparecem no corpo inteiro de uma vez. O rosto, nunca: é o mesmo em
 * todas, porque é por ele que se conhece alguém.
 */
export const RARE = {
  none: 0,
  giant: 1,
  chimera: 2,
  ember: 3,
  crystal: 4,
  shadow: 5,
  starry: 6,
  rainbow: 7,
  golden: 8,
} as const;
export const RARE_COUNT = 9;

export const RARE_NAME: readonly string[] = [
  'comum',
  'gigante',
  'quimera',
  'de brasa',
  'de cristal',
  'de sombra',
  'estrelada',
  'arco-íris',
  'dourada',
];
/** O que cada uma faz pelo jardim — dito quando ela nasce. */
export const RARE_FIRST: readonly string[] = [
  '',
  'É a maior de todas, e a mais forte.',
  'Metade dela é de uma cor, metade de outra. Aprende por duas.',
  'Nunca sente frio.',
  'Nunca sente calor.',
  'A fera não a enxerga.',
  'De noite, perto dela, ninguém tem medo.',
  'Quando chove, todo mundo quer brincar com ela.',
  'Perto dela as outras ficam contentes.',
];

/** O corpo do primeiro de todos. As cores são as da folha desenhada à mão. */
export const ANCESTRAL_LOOK: Look = {
  body: 0xf5d010,
  cloth: 0xc2402f,
  bulb: 0x7acbd0,
  iris: 0x6b3a1e,
  mark: 0xe39a1c,
  ears: EARS.antennae,
  tail: TAIL.none,
  crest: CREST.none,
  pattern: PATTERN.plain,
  coat: COAT.smooth,
  glow: 0,
};

/** Assinatura exata de um corpo — duas criaturas iguais dividem o mesmo desenho. */
export const lookKey = (look: Look): string =>
  [
    look.body,
    look.cloth,
    look.bulb,
    look.iris,
    look.mark,
    look.ears,
    look.tail,
    look.crest,
    look.pattern,
    look.coat,
    // Só quem tem: a chave de todas as outras continua a mesma de sempre.
    ...(look.rare ? [look.rare] : []),
  ].join(',');

/**
 * A SILHUETA — o que faz uma linhagem ser reconhecida de longe.
 *
 * Só as formas, sem as cores: cor varia dentro de uma família; o que separa uma
 * família da outra é ter orelha onde a outra tem antena.
 */
export const silhouetteKey = (look: Look): string =>
  [look.ears, look.tail, look.crest, look.coat].join('-');

export const EARS_LABEL: readonly string[] = [
  'antenas',
  'orelhas redondas',
  'orelhas de coelho',
  'orelhas de raposa',
  'orelhas caídas',
  'chifrinhos',
  'galhada',
];
export const TAIL_LABEL: readonly string[] = [
  'sem cauda',
  'rabinho de pompom',
  'cauda fina',
  'cauda peluda',
  'cauda de folha',
  'nadadeira',
];
export const CREST_LABEL: readonly string[] = [
  'cabeça lisa',
  'topete',
  'crina',
  'broto na cabeça',
  'flor na cabeça',
];
export const PATTERN_LABEL: readonly string[] = [
  'cor lisa',
  'manchas',
  'listras',
  'máscara',
  'sardas',
];
export const COAT_LABEL: readonly string[] = ['pelo curto', 'pelo fofo', 'pelo de lã', 'pele lisa'];
