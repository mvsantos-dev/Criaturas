/**
 * A FLORA — o vocabulário do cenário.
 *
 * O mundo decide ONDE cada planta nasce; o renderer decide COMO ela é. Os dois
 * não se conhecem, e combinam estes números aqui, como já fazem com as poses.
 *
 * Os quatro primeiros são os de sempre (o jardim antigo sorteava de 0 a 3 e a
 * folha desenhada à mão tem duas árvores): 2 e 3 repetem 0 e 1. Os de cada
 * bioma começam no 4.
 */
export const TREE = {
  oak: 0,
  fruitOak: 1,
  birch: 4,
  pine: 5,
  snowyPine: 6,
  cactus: 7,
  palm: 8,
  willow: 9,
  cherry: 10,
  deadwood: 11,
} as const;
export const TREE_VARIANTS = 12;

export const BUSH = {
  green: 0,
  redMushroom: 1,
  snowy: 4,
  dry: 5,
  fern: 6,
  agave: 7,
  blueMushroom: 8,
} as const;
export const BUSH_VARIANTS = 9;

export const ROCK = {
  gray: 0,
  snowy: 4,
  sandstone: 5,
  mossy: 6,
  crystal: 7,
} as const;
export const ROCK_VARIANTS = 8;

/** Os lugares do mundo. O zero é o campo, onde tudo começa. */
export const BIOME = { meadow: 0, forest: 1, snow: 2, desert: 3, wetland: 4 } as const;
export const BIOME_COUNT = 5;

/** Nome próprio, não categoria: é de lugar que se conta história. */
export const BIOME_NAME: readonly string[] = [
  'Campo da Cerejeira',
  'Bosque Velho',
  'Serra Branca',
  'Terras Quentes',
  'Brejo dos Sapos',
];
/** Com o artigo, para caber no meio de uma frase: "nasceu **no Bosque Velho**". */
export const BIOME_IN: readonly string[] = [
  'no Campo da Cerejeira',
  'no Bosque Velho',
  'na Serra Branca',
  'nas Terras Quentes',
  'no Brejo dos Sapos',
];
