import { MEANING, POSE, POSE_DURATION, clamp01, subjects } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import {
  Behavior,
  Bio,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import { DayNightResource, Item, VARIANT, modThing } from '@world';
import { isBaby } from './age';
import { chronicle } from './chronicle';
import { aweOf } from './faith';
import { utter } from './systems/tongueSystem';

/**
 * OS OFÍCIOS — o que uma criatura descobre que dá para fazer com as coisas.
 *
 * O jardim sempre teve gravetos, sementes e ursinhos, e para elas tudo isso era a
 * mesma coisa: bugiganga que se cata. Um objeto só vira FERRAMENTA quando alguém
 * descobre para que serve — e é a descoberta que interessa aqui, mais que o uso.
 *
 * Um saber entra por quatro portas, e nenhuma é o nascimento:
 *
 * - MEXENDO. Ela vira e revira uma coisa nova. As curiosas entendem na hora; as
 *   outras ficam no "quase" e voltam a ela outro dia.
 * - PRECISANDO. Quem já passou uma noite de barriga vazia guarda comida na próxima.
 * - OLHANDO. Quem está perto quando a fruta cai aprende um pouco. É assim que o
 *   jeito de uma vira o costume de um canto do jardim — e que se perde, se a última
 *   que sabia morrer sem que ninguém tivesse visto.
 * - OLHANDO VOCÊ. Sacudir uma árvore ou plantar uma semente na frente de alguém é
 *   dar aula, sem menu nenhum. E quem acha que você é um deus presta mais atenção.
 */
export const CRAFT = {
  /** Bater no galho com um graveto, e a fruta cai. */
  knock: 0,
  /** Enterrar uma semente. */
  plant: 1,
  /** Levar comida para casa antes de escurecer. */
  stash: 2,
  /** Abraçar uma coisa macia quando o mundo pesa. */
  cuddle: 3,
} as const;
export type Craft = (typeof CRAFT)[keyof typeof CRAFT];
export const CRAFT_COUNT = 4;

/** "aprendeu a …" */
export const CRAFT_TEXT: readonly string[] = [
  'derrubar fruta com um graveto',
  'plantar uma semente',
  'guardar comida para a noite',
  'abraçar o que é macio',
];

export interface Crafts {
  /** 0..1 em cada ofício. De `KNOWS` para cima, ela sabe. */
  know: number[];
  /** As coisas que ela já revirou e entendeu. */
  seen: number[];
  /** O que acabou de fazer, e há quantos segundos: é isso que um carinho elogia. */
  last: number;
  ago: number;
}
export const Crafts = defineComponent<Crafts>('Crafts');

/** Daqui para cima, sabe. Abaixo, está quase. */
export const KNOWS = 0.5;

/** O que cada coisa ensina a quem a examina. */
const TEACHES: Readonly<Record<number, Craft>> = {
  [VARIANT.stick]: CRAFT.knock,
  [VARIANT.seed]: CRAFT.plant,
  [VARIANT.bear]: CRAFT.cuddle,
  [VARIANT.pillow]: CRAFT.cuddle,
};

/** O ofício que esta coisa ensina, ou nada. */
export const craftOf = (world: World, variant: number): Craft | undefined =>
  TEACHES[variant] ?? (modThing(world, variant)?.soft ? CRAFT.cuddle : undefined);

/** O que se diz quando dá certo. A palavra junto do feito: é assim que ela pega. */
const CRIES: readonly (readonly number[])[] = [
  [MEANING.look, MEANING.food],
  [MEANING.look, MEANING.tree],
  [MEANING.food, MEANING.home],
  [MEANING.good],
];

/**
 * O quanto cada um se explica sozinho a quem mexe.
 *
 * Uma semente já vem querendo brotar e um ursinho já vem macio; que um graveto serve
 * para alcançar o que está alto é uma ideia, e ideia não se tem todo dia.
 */
const PLAIN: readonly number[] = [0, 0.14, 0, 0.3];

const SEEN_FROM = 150;
/** Quem está olhando aprende isto por vez que vê, de perto e com confiança. */
const BY_WATCHING = 0.24;
const BABY_FACTOR = 1.7;
/** Por segundo de noite com fome: meia noite ruim basta para aprender. */
const BY_NEED = 0.014;
const HUNGRY_NIGHT = 0.5;
/** Quanto tempo um elogio ainda encontra o feito. */
const PRAISED_WITHIN = 9;
/** O sono com uma almofada por perto. */
const PILLOW_REACH = 46;
const PILLOW_REST = 0.004;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

/** Os ofícios de alguém. Jardim guardado antes disto não tem, e ganha agora. */
export function craftsOf(world: World, id: number): Crafts {
  const store = world.store(Crafts);
  let crafts = store.get(id);
  if (!crafts) {
    crafts = { know: new Array<number>(CRAFT_COUNT).fill(0), seen: [], last: -1, ago: 0 };
    store.set(id, crafts);
  }
  return crafts;
}

export const knowOf = (world: World, id: number, craft: Craft): number =>
  world.hasComponent(Crafts) ? (world.store(Crafts).get(id)?.know[craft] ?? 0) : 0;
export const knows = (world: World, id: number, craft: Craft): boolean =>
  knowOf(world, id, craft) >= KNOWS;

/** De quem veio o saber: dela mesma, da necessidade, de outra, ou de você. */
type Source = { kind: 'self' } | { kind: 'need' } | { kind: 'you' } | { kind: 'kin'; id: number };

/** Entendeu mais um pouco. Devolve se foi AGORA que ela passou a saber. */
export function learn(
  world: World,
  id: number,
  craft: Craft,
  amount: number,
  from: Source,
): boolean {
  const crafts = craftsOf(world, id);
  const before = crafts.know[craft] ?? 0;
  const after = clamp01(before + amount);
  crafts.know[craft] = after;
  if (before >= KNOWS || after < KNOWS) return false;

  const name = nameOf(world, id);
  const what = CRAFT_TEXT[craft]!;
  const emotions = world.store(Emotions).get(id);
  if (emotions) {
    emotions.happiness = clamp01(emotions.happiness + 0.15);
    emotions.curiosity = clamp01(emotions.curiosity + 0.1);
  }
  const teacher =
    from.kind === 'kin' ? nameOf(world, from.id) : from.kind === 'you' ? 'você' : null;
  const here = world.store(Transform).get(id);
  world
    .store(Memory)
    .get(id)
    ?.addEpisode({
      text: teacher
        ? `Aprendi a ${what} olhando ${teacher}`
        : from.kind === 'need'
          ? `Passei fome no escuro. Da próxima vez vou ${what}`
          : `Descobri como ${what}`,
      valence: 0.8,
      intensity: 0.7,
      emotion: 'descoberta',
      tick: world.tick,
      x: here?.x ?? 0,
      y: here?.y ?? 0,
      actor: teacher,
    });
  // A primeira de todas é notícia; a primeira a aprender com alguém também: é o
  // instante em que um truque vira costume.
  if (from.kind === 'kin') {
    chronicle(
      world,
      `oficio-${craft}-visto`,
      `${name} aprendeu a ${what} olhando ${teacher}`,
      true,
    );
  } else if (from.kind === 'you') {
    chronicle(world, `oficio-${craft}-voce`, `${name} aprendeu a ${what} olhando você`, true);
  } else {
    chronicle(world, `oficio-${craft}`, `${name} descobriu como ${what}`, true);
  }
  show(world, id, POSE.proud);
  return true;
}

/** Uma pose que o acontecimento impõe — a não ser que ela esteja com medo ou dormindo. */
export function show(world: World, id: number, pose: number): void {
  const behavior = world.store(Behavior).get(id);
  const mind = world.store(Mind).get(id);
  if (!behavior || !mind || mind.intent === 'sleep' || mind.intent === 'flee') return;
  behavior.pose = pose;
  behavior.elapsed = 0;
  behavior.duration = POSE_DURATION[pose] ?? 1.5;
}

/**
 * ALGUÉM FEZ, E TINHA GENTE OLHANDO.
 *
 * `actor` é quem fez, ou -1 para a sua mão. Aprende-se mais de quem se gosta, e
 * filhote aprende quase o dobro. Devolve quantas aprenderam alguma coisa.
 */
export function showHow(world: World, craft: Craft, x: number, y: number, actor: number): number {
  if (!world.hasComponent(Crafts) || !world.hasComponent(Creature)) return 0;
  let watching = 0;
  world.store(Creature).forEach((_tag, id) => {
    if (id === actor) return;
    const here = world.store(Transform).get(id);
    const mind = world.store(Mind).get(id);
    const memory = world.store(Memory).get(id);
    const emotions = world.store(Emotions).get(id);
    if (!here || !mind || !memory || !emotions) return;
    const away = Math.hypot(here.x - x, here.y - y);
    if (away > SEEN_FROM || mind.intent === 'sleep' || emotions.fear > 0.6) return;
    const trust =
      actor >= 0
        ? 0.7 + memory.valenceOf(subjects.creature(actor)) * 0.6
        : 0.8 + memory.valenceOf(subjects.player()) * 0.5 + aweOf(world, id) * 0.6;
    if (trust <= 0) return;
    const bio = world.store(Bio).get(id);
    const curious = 0.6 + (world.store(Personality).get(id)?.curiosity ?? 0.5) * 0.8;
    const amount =
      BY_WATCHING *
      trust *
      curious *
      (0.5 + (1 - away / SEEN_FROM) * 0.5) *
      (bio && isBaby(bio) ? BABY_FACTOR : 1);
    learn(world, id, craft, amount, actor >= 0 ? { kind: 'kin', id: actor } : { kind: 'you' });
    mind.attention = Math.max(mind.attention, 1.6);
    watching += 1;
  });
  return watching;
}

/** Ela fez, e deu certo: pratica, conta para quem está perto, e é vista fazendo. */
export function perform(world: World, id: number, craft: Craft): void {
  if (!world.hasComponent(Crafts)) return;
  const crafts = craftsOf(world, id);
  crafts.last = craft;
  crafts.ago = 0;
  crafts.know[craft] = clamp01((crafts.know[craft] ?? 0) + 0.08);
  const here = world.store(Transform).get(id);
  if (!here) return;
  showHow(world, craft, here.x, here.y, id);
  utter(world, id, CRIES[craft]!);
}

/** Virou, revirou, cheirou. O que ela entendeu daquilo? */
export function discover(world: World, id: number, variant: number): void {
  if (!world.hasComponent(Crafts)) return;
  const crafts = craftsOf(world, id);
  const curious = world.store(Personality).get(id)?.curiosity ?? 0.5;
  const craft = craftOf(world, variant);
  const emotions = world.store(Emotions).get(id);
  if (emotions) emotions.curiosity = clamp01(emotions.curiosity - 0.15);
  // Não se estraga o gosto: mexer numa coisa deixa uma opinião pequena sobre ela.
  world.store(Memory).get(id)?.record(subjects.thing(variant), 0.4, 0.15);
  if (craft !== undefined) {
    learn(world, id, craft, 0.18 + curious * 0.45 + PLAIN[craft]!, { kind: 'self' });
    // No "quase", a coisa continua sendo um mistério, e ela volta.
    if (!knows(world, id, craft)) return;
  }
  if (!crafts.seen.includes(variant)) crafts.seen.push(variant);
}

/**
 * Isto ainda é novidade para ela?
 *
 * Uma pena de que ela já tem opinião não é. Um graveto é, até ela entender para que
 * serve: dele se pode gostar a vida inteira sem nunca ter tido a ideia.
 */
export function isNovel(world: World, id: number, variant: number): boolean {
  if (!world.hasComponent(Crafts)) return false;
  if (world.store(Crafts).get(id)?.seen.includes(variant)) return false;
  if (TEACHES[variant] !== undefined) return true;
  return Math.abs(world.store(Memory).get(id)?.valenceOf(subjects.thing(variant)) ?? 0) < 0.15;
}

/** Um carinho (ou um tapa) logo depois de um feito fala do feito. */
export function praiseCraft(
  world: World,
  id: number,
  sign: 1 | -1,
  weight: number,
): { text: string; value: number } | null {
  if (!world.hasComponent(Crafts)) return null;
  const crafts = world.store(Crafts).get(id);
  if (!crafts || crafts.last < 0 || crafts.ago > PRAISED_WITHIN) return null;
  const craft = crafts.last as Craft;
  const value = clamp01((crafts.know[craft] ?? 0) + sign * 0.3 * weight);
  crafts.know[craft] = value;
  crafts.last = -1;
  return { text: CRAFT_TEXT[craft]!, value };
}

/** O que ela sabe e o que está quase, para a ficha. */
export interface CraftView {
  craft: number;
  text: string;
  know: number;
}
export function readCrafts(world: World, id: number): CraftView[] {
  if (!world.hasComponent(Crafts)) return [];
  const crafts = world.store(Crafts).get(id);
  if (!crafts) return [];
  return crafts.know
    .map((know, craft) => ({ craft, know, text: CRAFT_TEXT[craft] ?? '' }))
    .filter((one) => one.know > 0.05)
    .sort((a, b) => b.know - a.know);
}

/** O que se aprende só de viver, uma vez por segundo. */
export const craftSystem: System = {
  name: 'craft',
  update(world, dt) {
    if (!world.hasComponent(Crafts)) return;
    world.store(Crafts).forEach((crafts) => {
      if (crafts.last >= 0) crafts.ago += dt;
    });
    // De segundo em segundo, contado pelo tique: guardar o relógio aqui faria um
    // jardim reaberto acordar fora de compasso.
    if (world.tick % Math.round(1 / dt) !== 0) return;

    const dark = world.hasResource(DayNightResource)
      ? world.getResource(DayNightResource).darkness
      : 0;
    const transforms = world.store(Transform);
    const pillows: { x: number; y: number }[] = [];
    world.store(Item).forEach((item, id) => {
      if (item.variant !== VARIANT.pillow || item.held || item.carriedBy >= 0) return;
      const spot = transforms.get(id);
      if (spot) pillows.push(spot);
    });
    world.store(Creature).forEach((_tag, id) => {
      const needs = world.store(Needs).get(id);
      const mind = world.store(Mind).get(id);
      if (!needs || !mind) return;
      if (dark > 0.5 && needs.hunger > HUNGRY_NIGHT) {
        learn(world, id, CRAFT.stash, BY_NEED, { kind: 'need' });
      }
      if (mind.intent !== 'sleep' || pillows.length === 0) return;
      const here = transforms.get(id);
      if (!here) return;
      if (!pillows.some((one) => Math.hypot(one.x - here.x, one.y - here.y) < PILLOW_REACH)) return;
      // Dorme melhor: acorda mais inteira e mais contente.
      needs.energy = clamp01(needs.energy + PILLOW_REST);
      const emotions = world.store(Emotions).get(id);
      if (emotions) {
        emotions.stress = clamp01(emotions.stress - 0.01);
        emotions.happiness = clamp01(emotions.happiness + 0.006);
      }
    });
  },
};
