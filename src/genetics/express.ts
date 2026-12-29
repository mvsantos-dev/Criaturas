import {
  ANCESTRAL_LOOK,
  COAT,
  CREST,
  EARS,
  PATTERN,
  RARE,
  TAIL,
  clamp,
  clamp01,
  lerp,
  oklch,
  toOklch,
  type Look,
} from '@core';
import { GENE, type Genome } from './genome';
import { rareOf } from './rarity';
import { SPECIES_COUNT, speciesAt, type Species } from './species';

/** Traços de personalidade, todos 0..1. Influenciam a pontuação das decisões. */
export interface PersonalityTraits {
  curiosity: number;
  bravery: number;
  aggression: number;
  kindness: number;
  sociability: number;
  activity: number;
  territoriality: number;
  playfulness: number;
}

/** Resultado da expressão do genoma: o que a criatura "é" fisicamente e de temperamento. */
export interface Phenotype {
  speed: number;
  vision: number;
  strength: number;
  fertility: number;
  size: number;
  metabolism: number;
  lifespan: number;
  bodyColor: number;
  /** Cor secundária: barriga, manchas e detalhes. */
  accentColor: number;
  eyeColor: number;
  features: number;
  /** O corpo inteiro: cores, orelhas, cauda, pelagem. É o que se desenha. */
  look: Look;
  /**
   * Isolamento térmico, -1 (pele nua) … +1 (lã grossa). O ancestral é 0.
   *
   * É o gene que liga o corpo ao mapa: quem tem lã vive bem na serra e sofre no
   * deserto, e o contrário. Ninguém escolhe — quem está no lugar errado gasta
   * mais, brota menos, e a geração seguinte é outra.
   */
  insulation: number;
  species: Species;
  personality: PersonalityTraits;
}

const gene = (genome: Genome, index: number): number => genome[index] ?? 0.5;

/** Quanto um gene se afastou do ancestral, -1 … +1. */
const drift = (genome: Genome, index: number): number => (gene(genome, index) - 0.5) * 2;

/**
 * Afastamento de matiz, em voltas.
 *
 * A curva sobe depressa no começo de propósito: a primeira mutação de cor de
 * uma linhagem tem de ser VISTA. Numa reta, os primeiros passos seriam um
 * amarelo quase igual ao outro, e o jogador só repararia na vigésima geração.
 */
const hueShift = (d: number): number => Math.sign(d) * Math.pow(Math.abs(d), 0.8) * 0.5;

/** Cores em degraus: duas quase iguais viram a MESMA, e dividem o mesmo desenho. */
const quantize = (value: number, steps: number): number => Math.round(value * steps) / steps;

/**
 * Uma forma por faixa do gene, com o ancestral ocupando o meio.
 *
 * Cada passo para longe do meio é um degrau mais raro. A forma não aparece aos
 * poucos — um dia nasce alguém com orelha onde todo mundo tem antena, e isso é
 * um acontecimento.
 */
function form(value: number, below: readonly number[], middle: number, above: readonly number[]) {
  const d = value - 0.5;
  const ladder = d < 0 ? below : above;
  const far = Math.abs(d) - FORM_START;
  if (far < 0 || ladder.length === 0) return middle;
  const span = (0.5 - FORM_START) / ladder.length;
  return ladder[Math.min(ladder.length - 1, Math.floor(far / span))]!;
}
const FORM_START = 0.13;

/** O gene em que a claridade dispara: albinas e melânicas, uma em muitas. */
const RARE_SHADE = 0.84;

/**
 * As tintas de cada raridade. O desenho delas — as estrelas, as faixas, a metade
 * trocada — é de `@core/figure`; aqui ficam só as cores que o corpo passa a ter.
 */
const RARE_INK: Readonly<
  Record<number, { body?: number; mark?: number; bulb?: number; glow?: number }>
> = {
  [RARE.ember]: { body: 0x9a4030, mark: 0xffb04a, bulb: 0xffc24a, glow: 0.7 },
  [RARE.crystal]: { body: 0xbfeaf5, mark: 0x7cc7e8, bulb: 0xffffff, glow: 0.4 },
  [RARE.shadow]: { body: 0x5c5380, mark: 0x7a6cab, bulb: 0xb79aff },
  [RARE.starry]: { body: 0x3f4796, mark: 0x5f6bc4, bulb: 0xffe98a, glow: 1 },
  [RARE.rainbow]: { body: 0xf58a6a, mark: 0xf5d04a, bulb: 0xffffff },
  [RARE.golden]: { body: 0xdd9a12, mark: 0xffe88c, bulb: 0xfff2b0, glow: 0.5 },
};

/**
 * O CORPO, a partir do genoma.
 *
 * Já foi fixo: toda criatura nascia com as cores do Tintim, porque uma
 * população em que cada um tem um tom "é uma população de outra coisa". A
 * resposta para isso não era proibir a mudança — era dar a ela um COMEÇO. O
 * genoma do meio é exatamente o Tintim, e é com ele que todo jardim abre; o que
 * vem depois é descendência.
 */
export function expressLook(genome: Genome): Look {
  const [bodyL, bodyC, bodyH] = toOklch(ANCESTRAL_LOOK.body);
  const [clothL, clothC, clothH] = toOklch(ANCESTRAL_LOOK.cloth);
  const [bulbL, bulbC, bulbH] = toOklch(ANCESTRAL_LOOK.bulb);

  const hueD = drift(genome, GENE.hue);
  const shadeD = quantize(drift(genome, GENE.features), 5);
  const accentD = drift(genome, GENE.accent);
  const bulbD = drift(genome, GENE.eyeHue);
  const markD = drift(genome, GENE.markHue);

  // O amarelo do Tintim é claríssimo; um azul com a mesma claridade seria um
  // giz. Longe do amarelo o corpo escurece um pouco, para continuar sendo COR.
  const hue = quantize(bodyH + hueShift(hueD), 30);
  const awayFromYellow = (1 - Math.cos((hue - bodyH) * Math.PI * 2)) / 2;
  let light = bodyL - awayFromYellow * 0.16 + shadeD * 0.07;
  let chroma = bodyC - awayFromYellow * 0.035;
  if (shadeD > RARE_SHADE) {
    light = 0.95;
    chroma = 0.025;
  } else if (shadeD < -RARE_SHADE) {
    light = 0.42;
    chroma = 0.05;
  }

  const untouched = Math.abs(hueD) < 0.02 && Math.abs(shadeD) < 0.02;
  const body = untouched ? ANCESTRAL_LOOK.body : oklch(light, chroma, hue);
  const cloth =
    Math.abs(accentD) < 0.02
      ? ANCESTRAL_LOOK.cloth
      : oklch(clothL, clothC * 0.95, quantize(clothH + hueShift(accentD), 18));
  const bulb =
    Math.abs(bulbD) < 0.02
      ? ANCESTRAL_LOOK.bulb
      : oklch(bulbL, bulbC + 0.05, quantize(bulbH + hueShift(bulbD), 18));
  const markHue = quantize(hue + 0.06 + hueShift(markD) * 0.7, 18);
  const mark =
    untouched && Math.abs(markD) < 0.02
      ? ANCESTRAL_LOOK.mark
      : oklch(clamp(light - 0.17, 0.3, 0.86), 0.13, markHue);

  const rare = rareOf(genome);
  const dressed = RARE_INK[rare];

  return {
    ...(rare ? { rare } : {}),
    body: dressed?.body ?? body,
    cloth,
    bulb: dressed?.bulb ?? bulb,
    iris: Math.abs(bulbD) < 0.02 ? ANCESTRAL_LOOK.iris : oklch(0.42, 0.11, markHue),
    mark: dressed?.mark ?? mark,
    ears: form(gene(genome, GENE.ears), [EARS.floppy, EARS.horns, EARS.antlers], EARS.antennae, [
      EARS.round,
      EARS.bunny,
      EARS.fennec,
    ]),
    tail: form(gene(genome, GENE.tail), [TAIL.leaf, TAIL.fin], TAIL.none, [
      TAIL.puff,
      TAIL.cat,
      TAIL.bushy,
    ]),
    crest: form(gene(genome, GENE.crest), [CREST.sprout, CREST.flower], CREST.none, [
      CREST.tuft,
      CREST.mane,
    ]),
    pattern: form(gene(genome, GENE.pattern), [PATTERN.freckles, PATTERN.mask], PATTERN.plain, [
      PATTERN.spots,
      PATTERN.stripes,
    ]),
    coat: form(gene(genome, GENE.fur), [COAT.sleek], COAT.smooth, [COAT.fluffy, COAT.woolly]),
    glow: Math.max(dressed?.glow ?? 0, clamp01((gene(genome, GENE.glow) - 0.66) / 0.24)),
  };
}

/** Mapeamento genótipo → fenótipo. Único ponto que conhece as faixas dos atributos. */
export function express(genome: Genome): Phenotype {
  const giant = rareOf(genome) === RARE.giant;
  // Maior que a maior das comuns, e não só grande: tem de se ver do outro lado do lago.
  const size = giant ? 19 : lerp(8, 15, gene(genome, GENE.size));
  const species = speciesAt(Math.floor(gene(genome, GENE.species) * SPECIES_COUNT));

  // Traços = genes + viés da espécie. O viés inclina, mas não determina:
  // ainda existem Noturnos gentis e Folhinhas ariscas.
  const trait = (key: keyof PersonalityTraits, geneIndex: number): number =>
    clamp01(gene(genome, geneIndex) + (species.bias[key] ?? 0));

  const aggression = trait('aggression', GENE.aggression);
  const look = expressLook(genome);

  return {
    speed: lerp(20, 52, gene(genome, GENE.speed)) * lerp(1.1, 0.85, gene(genome, GENE.size)),
    vision: lerp(70, 175, gene(genome, GENE.vision)),
    strength: giant ? 1 : lerp(0.15, 0.9, (aggression + gene(genome, GENE.size)) / 2),
    fertility: lerp(0.2, 1, gene(genome, GENE.fertility)),
    size,
    metabolism: lerp(0.7, 1.4, gene(genome, GENE.metabolism)),
    lifespan: lerp(900, 1800, gene(genome, GENE.longevity)),
    bodyColor: look.body,
    accentColor: look.cloth,
    eyeColor: look.iris,
    features: Math.floor(gene(genome, GENE.features) * 0xffffff),
    look,
    insulation: (gene(genome, GENE.fur) - 0.5) * 2,
    species,
    personality: {
      curiosity: trait('curiosity', GENE.curiosity),
      bravery: trait('bravery', GENE.bravery),
      aggression,
      kindness: trait('kindness', GENE.kindness),
      sociability: trait('sociability', GENE.sociability),
      activity: trait('activity', GENE.activity),
      territoriality: trait('territoriality', GENE.territoriality),
      playfulness: trait('playfulness', GENE.playfulness),
    },
  };
}

interface TraitLabel {
  readonly key: keyof PersonalityTraits;
  readonly high: string;
  readonly low: string;
}

const TRAIT_LABELS: readonly TraitLabel[] = [
  { key: 'curiosity', high: 'Curiosa', low: 'Cautelosa' },
  { key: 'bravery', high: 'Corajosa', low: 'Medrosa' },
  { key: 'aggression', high: 'Agressiva', low: 'Pacífica' },
  { key: 'kindness', high: 'Gentil', low: 'Egoísta' },
  { key: 'sociability', high: 'Sociável', low: 'Solitária' },
  { key: 'activity', high: 'Enérgica', low: 'Preguiçosa' },
  { key: 'territoriality', high: 'Territorial', low: 'Tranquila' },
  { key: 'playfulness', high: 'Brincalhona', low: 'Séria' },
];

/**
 * Rótulos dos traços mais marcantes (os mais distantes da média), para a UI.
 * É descrição, não comportamento — o comportamento vem da pontuação das ações.
 */
export function describePersonality(traits: PersonalityTraits, max = 3): string[] {
  return TRAIT_LABELS.map((label) => {
    const value = traits[label.key];
    return { label, distance: Math.abs(value - 0.5), value };
  })
    .sort((a, b) => b.distance - a.distance)
    .slice(0, max)
    .filter((entry) => entry.distance > 0.12)
    .map((entry) => {
      const name = entry.value >= 0.5 ? entry.label.high : entry.label.low;
      return entry.distance > 0.35 ? `Muito ${name.toLowerCase()}` : name;
    });
}
