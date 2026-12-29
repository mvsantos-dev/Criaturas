import { MEANING, POSE, clamp01, subjects } from '@core';
import { Transform, defineComponent, defineResource, type System, type World } from '@engine';
import {
  Behavior,
  Bond,
  Carried,
  Creature,
  Egg,
  Emotions,
  Identity,
  Lineage,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import {
  Ball,
  ForcesResource,
  Item,
  TerrainResource,
  WeatherResource,
  findNearestWater,
} from '@world';
import { chillOf } from './climate';
import { chronicle } from './chronicle';
import { formsFor } from './dictionary';
import { DEVOUT, aweOf, faithOf } from './faith';
import { ORDER, orderOf } from './orders';
import { Captive, inTheCage, isCaptive } from './captivity';
import { COWED, dreadCard, dreadOf } from './dread';
import { PlayerResource } from './player';
import { ROUTINE, dropCarried } from './routines';
import { Plan } from './systems/planSystem';
import { sayingFor, utter } from './systems/tongueSystem';

/**
 * ELAS TENTAM FALAR COM VOCÊ.
 *
 * Até aqui a conversa era delas, e você ouvia de fora. Um PEDIDO é o contrário:
 * alguém decide que você pode ajudar, larga o que está fazendo, vai até a sua mão,
 * olha para cima e diz — na língua dela, que você talvez não entenda. Por isso ela
 * também MOSTRA: esfrega a barriga, treme de frio, anda até a amiga doente e olha
 * para trás, para ver se você veio.
 *
 * Três regras impedem que isto vire uma lista de tarefas:
 *
 * - POUCAS POR VEZ. Duas no jardim inteiro, e um silêncio depois de cada uma. Um
 *   pedido é um acontecimento; dez são um balcão de reclamações.
 * - ELA NÃO ESPERA SENTADA. Se a fome aperta de verdade, desiste de você e vai
 *   procurar. Ninguém morre de fome olhando para a sua mão.
 * - IGNORAR TEM PREÇO, E É PEQUENO. Ela fica triste, conta a si mesma que você não
 *   veio, e demora mais para pedir de novo. Atender tem um preço muito maior, a seu
 *   favor: é a coisa que mais aproxima as duas partes.
 *
 * Se você nunca apareceu no jardim, ninguém pede nada: reza-se para alguém.
 */
export const PLEA = {
  none: 0,
  food: 1,
  water: 2,
  warmth: 3,
  shade: 4,
  heal: 5,
  fire: 6,
  play: 7,
  company: 8,
  gift: 9,
  egg: 10,
  thanks: 11,
  /** Está presa entre as pedras, e sabe de quem são as pedras. */
  free: 12,
} as const;
export type PleaKind = (typeof PLEA)[keyof typeof PLEA];

const STAGE = { coming: 0, asking: 1, leading: 2, showing: 3, thanking: 4 } as const;

export interface Plea {
  kind: number;
  stage: number;
  /** Segundos neste pedido, e nesta parte dele. */
  age: number;
  clock: number;
  /** Segundos até repetir. */
  again: number;
  /** De quem ou do que ela fala, ou -1. */
  about: number;
  /** Onde aquilo está. */
  x: number;
  y: number;
  /** Como a coisa estava quando ela pediu: é a mudança que diz que você ajudou. */
  was: number;
  /** Segundos até poder pedir de novo. */
  rest: number;
  answered: number;
  ignored: number;
}
export const Plea = defineComponent<Plea>('Plea');

export interface Pleas {
  /** Segundos até alguém pensar em pedir. */
  next: number;
  /** Onde a sua mão foi vista pela última vez, e há quantos segundos. */
  x: number;
  y: number;
  unseen: number;
}
export const PleasResource = defineResource<Pleas>('Pleas');
export const createPleas = (): Pleas => ({ next: 12, x: 0, y: 0, unseen: Infinity });

/** O que cada pedido diz. A mesma frase sempre: é assim que se aprende uma língua. */
const SAYS: Readonly<Record<number, readonly number[]>> = {
  [PLEA.food]: [MEANING.want, MEANING.food],
  [PLEA.water]: [MEANING.want, MEANING.water],
  [PLEA.warmth]: [MEANING.want, MEANING.home],
  [PLEA.shade]: [MEANING.want, MEANING.rain],
  [PLEA.heal]: [MEANING.look, MEANING.friend],
  [PLEA.fire]: [MEANING.danger, MEANING.rain],
  [PLEA.play]: [MEANING.want, MEANING.play],
  [PLEA.company]: [MEANING.want, MEANING.player],
  [PLEA.gift]: [MEANING.gift, MEANING.player],
  [PLEA.egg]: [MEANING.look, MEANING.baby],
  [PLEA.thanks]: [MEANING.thanks, MEANING.player],
  [PLEA.free]: [MEANING.danger, MEANING.rock],
};

/** E o que o corpo dela mostra, para quem ainda não entende palavra nenhuma. */
const SHOWS: Readonly<Record<number, string>> = {
  [PLEA.food]: 'esfrega a barriga e olha para você',
  [PLEA.water]: 'passa a língua nos lábios secos',
  [PLEA.warmth]: 'treme e esfrega os braços',
  [PLEA.shade]: 'ofega e aponta para o céu limpo',
  [PLEA.heal]: 'puxa você na direção de alguém',
  [PLEA.fire]: 'aponta para o fogo, aflita',
  [PLEA.play]: 'dá pulinhos e olha para a sua mão',
  [PLEA.company]: 'encosta a cabeça onde a sua mão estaria',
  [PLEA.gift]: 'estende alguma coisa para você',
  [PLEA.egg]: 'quer que você veja uma coisa',
  [PLEA.thanks]: 'olha para cima e sorri',
  [PLEA.free]: 'bate nas pedras e olha para você',
};

const POSES: Readonly<Record<number, number>> = {
  [PLEA.food]: POSE.askFood,
  [PLEA.water]: POSE.askWater,
  [PLEA.warmth]: POSE.askHelp,
  [PLEA.shade]: POSE.askWater,
  [PLEA.heal]: POSE.askHelp,
  [PLEA.fire]: POSE.askHelp,
  [PLEA.play]: POSE.ask,
  [PLEA.company]: POSE.ask,
  [PLEA.gift]: POSE.offer,
  [PLEA.egg]: POSE.beckon,
  [PLEA.thanks]: POSE.thank,
  [PLEA.free]: POSE.beg,
};

/** As poses que são de um pedido, e que terminam com ele. */
const pleading = (pose: number): boolean => pose >= POSE.ask && pose <= POSE.thank;

/** Quem fala de um lugar mostra o lugar. */
const LEADS: ReadonlySet<number> = new Set([PLEA.heal, PLEA.fire, PLEA.egg]);

const MAX_AT_ONCE = 2;
/** Segundos entre uma olhada e outra em quem quer pedir. */
const LOOK_EVERY = 3;
/** Depois de um pedido, o jardim respira. */
const BREATHER = 22;
/** Sem ver a sua mão há tanto tempo, ninguém fala com o vazio. */
const GONE = 300;
/** Mais longe que isto ela não atravessa o jardim: chama de onde está. */
const WALKS = 420;
/** Encostar na sua mão. */
const AT_HAND = 34;
/** E a distância de quem prefere não ser alcançada. */
const OUT_OF_REACH = 80;
/** Segundos presa até ela entender que é com você que tem de falar. */
const BEFORE_BEGGING = 9;
/** Ninguém abriu ainda; e a sua mão, quando foi ela. */
const UNOPENED = -2;
const BY_YOU = -1;
const PATIENCE = 46;
const PATIENCE_SHORT = 20;
/** O quanto ela fica diante de você antes de ir mostrar. */
const BEFORE_LEADING = 7;
const REPEAT_MIN = 4.5;
const REPEAT_MAX = 7;
/** Abaixo disto ela não acha que valha a pena. */
const WORTH_ASKING = 0.3;
/** E a fome que não espera ninguém. */
const DESPERATE = 0.8;

const AT_LEISURE: ReadonlySet<string> = new Set([
  'wander',
  'watch',
  'sunbathe',
  'socialize',
  'follow',
  'approachPlayer',
  'seekFood',
  'seekWater',
  'play',
  'shelter',
]);
/** O que dá para estender para um deus. */
const OFFERABLE: ReadonlySet<string> = new Set([
  'feather',
  'shell',
  'stone',
  'seed',
  'stick',
  'gift',
]);

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

const blank = (): Plea => ({
  kind: PLEA.none,
  stage: STAGE.coming,
  age: 0,
  clock: 0,
  again: 0,
  about: -1,
  x: 0,
  y: 0,
  was: 0,
  rest: 0,
  answered: 0,
  ignored: 0,
});

interface Wish {
  kind: number;
  score: number;
  about: number;
  x: number;
  y: number;
  was: number;
}

/** O pedido em curso de alguém, ou `none`. */
export const pleaOf = (world: World, id: number): number =>
  world.hasComponent(Plea) ? (world.store(Plea).get(id)?.kind ?? PLEA.none) : PLEA.none;

function start(world: World, id: number, wish: Wish): void {
  const store = world.store(Plea);
  const plea = store.get(id) ?? blank();
  plea.kind = wish.kind;
  plea.stage = STAGE.coming;
  plea.age = 0;
  plea.clock = 0;
  plea.again = 0;
  plea.about = wish.about;
  plea.x = wish.x;
  plea.y = wish.y;
  plea.was = wish.was;
  store.set(id, plea);
  const mind = world.store(Mind).get(id);
  if (mind) {
    mind.commitment = 0;
    mind.attention = Math.max(mind.attention, 2);
  }
}

/** Ela vem agradecer: você fez uma coisa grande, e ela não vai fingir que não viu. */
export function comeThank(world: World, id: number): void {
  if (!world.hasComponent(Plea) || !world.hasResource(PleasResource)) return;
  if (world.getResource(PleasResource).unseen > GONE) return;
  if (pleaOf(world, id) !== PLEA.none) return;
  const here = world.store(Transform).get(id);
  if (!here) return;
  start(world, id, { kind: PLEA.thanks, score: 1, about: -1, x: here.x, y: here.y, was: 0 });
}

function finish(world: World, id: number, plea: Plea, rest: number): void {
  if (plea.kind === PLEA.gift) dropCarried(world, id);
  plea.kind = PLEA.none;
  plea.about = -1;
  plea.rest = rest;
  const behavior = world.store(Behavior).get(id);
  if (behavior && pleading(behavior.pose)) behavior.pose = POSE.none;
  const mind = world.store(Mind).get(id);
  if (mind) mind.commitment = 0;
  const pleas = world.getResource(PleasResource);
  pleas.next = Math.max(pleas.next, BREATHER * world.rng.range(0.7, 1.5));
}

/** VOCÊ OUVIU. É o acontecimento que mais aproxima uma criatura de você. */
function answered(world: World, id: number, plea: Plea): void {
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const here = world.store(Transform).get(id);
  plea.answered += 1;
  plea.stage = STAGE.thanking;
  plea.clock = 0;
  plea.again = 0;
  if (emotions) {
    emotions.happiness = clamp01(emotions.happiness + 0.25);
    emotions.trust = clamp01(emotions.trust + 0.12);
    emotions.loneliness = clamp01(emotions.loneliness - 0.2);
  }
  memory?.record(subjects.player(), 1, 0.3);
  memory?.addEpisode({
    text: ANSWERED[plea.kind] ?? 'Eu chamei e você veio',
    valence: 1,
    intensity: 0.8,
    emotion: 'gratidão',
    tick: world.tick,
    x: here?.x ?? 0,
    y: here?.y ?? 0,
    actor: 'você',
  });
  if (plea.kind === PLEA.gift && dreadOf(world, id) > 0.2) {
    // Você pegou, e não aconteceu nada de ruim.
    const dread = dreadCard(world, id);
    dread.level = clamp01(dread.level - 0.14);
  }
  const faith = faithOf(world, id);
  faith.awe = clamp01(faith.awe + 0.08);
  chronicle(world, 'primeiro-pedido', `${nameOf(world, id)} pediu ajuda, e você entendeu`, true);
}

const ANSWERED: Readonly<Record<number, string>> = {
  [PLEA.food]: 'Pedi comida e você me deu',
  [PLEA.water]: 'Pedi água e veio água',
  [PLEA.warmth]: 'Eu tremia e você me esquentou',
  [PLEA.shade]: 'Pedi chuva e choveu',
  [PLEA.heal]: 'Levei você até quem precisava, e você ajudou',
  [PLEA.fire]: 'Mostrei o fogo e você apagou',
  [PLEA.play]: 'Eu queria brincar e você quis também',
  [PLEA.company]: 'Eu queria a sua mão, e ela veio',
  [PLEA.gift]: 'Dei uma coisa minha para você, e você quis',
  [PLEA.egg]: 'Mostrei o ovo para você',
  [PLEA.free]: 'Eu gritava nas pedras e você me tirou de lá',
};

/** Você não veio. */
function ignored(world: World, id: number, plea: Plea): void {
  const { rng } = world;
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const here = world.store(Transform).get(id);
  plea.ignored += 1;
  if (emotions) {
    emotions.happiness = clamp01(emotions.happiness - 0.08);
    emotions.loneliness = clamp01(emotions.loneliness + 0.08);
  }
  // Só magoa se a sua mão estava ali o tempo todo. Quem não estava não ignorou.
  const present = world.getResource(PlayerResource).present;
  if (present && plea.kind !== PLEA.thanks) {
    memory?.record(subjects.player(), -0.3, 0.05);
    const faith = faithOf(world, id);
    faith.awe = clamp01(faith.awe - 0.03);
    if (plea.ignored % 3 === 0) {
      memory?.addEpisode({
        text: 'Chamei, chamei, e você não entendeu',
        valence: -0.4,
        intensity: 0.4,
        emotion: 'desânimo',
        tick: world.tick,
        x: here?.x ?? 0,
        y: here?.y ?? 0,
        actor: 'você',
      });
    }
  }
  // De dentro da cerca não há mais nada para fazer além de pedir de novo.
  if (plea.kind === PLEA.free) finish(world, id, plea, rng.range(18, 34));
  else finish(world, id, plea, rng.range(150, 260) * (1 + Math.min(3, plea.ignored) * 0.3));
}

/** Aquilo de que ela falou mudou? Foi você, a chuva ou o acaso: para ela, foi você. */
function granted(world: World, id: number, plea: Plea): boolean {
  const needs = world.store(Needs).get(id);
  const mind = world.store(Mind).get(id);
  const here = world.store(Transform).get(id);
  if (!needs || !mind || !here) return false;
  switch (plea.kind) {
    case PLEA.food:
      return needs.hunger < plea.was - 0.12;
    case PLEA.water:
      return needs.thirst < plea.was - 0.1;
    case PLEA.warmth:
      return inside(world, 'beams', here) || chillOf(world, id) > -0.08;
    case PLEA.shade:
      return inside(world, 'clouds', here) || rainingNow(world) || chillOf(world, id) < 0.08;
    case PLEA.heal: {
      const them = world.store(Needs).get(plea.about);
      const pain = world.store(Emotions).get(plea.about)?.pain ?? 0;
      return !!them && them.health - pain > plea.was + 0.2;
    }
    case PLEA.fire:
      return !fireNear(world, plea.x, plea.y, 70);
    case PLEA.play:
      return needs.play < plea.was - 0.15 || ballNear(world, here.x, here.y, 110);
    case PLEA.company:
      return mind.affection > plea.was + 0.25;
    case PLEA.gift: {
      const item = world.store(Item).get(plea.about);
      return plea.stage === STAGE.asking && (!!item?.held || mind.affection > plea.was + 0.25);
    }
    case PLEA.egg: {
      const you = world.getResource(PlayerResource);
      return (
        plea.stage === STAGE.showing &&
        you.present &&
        Math.hypot(you.x - plea.x, you.y - plea.y) < 40
      );
    }
    default:
      return false;
  }
}

/** O que ela queria mostrar deixou de existir. */
function moot(world: World, plea: Plea): boolean {
  if (plea.kind === PLEA.heal) return !world.store(Creature).has(plea.about);
  if (plea.kind === PLEA.egg) return !world.store(Egg).has(plea.about);
  if (plea.kind === PLEA.gift) return !world.store(Item).has(plea.about);
  return false;
}

const inside = (world: World, what: 'beams' | 'clouds', at: { x: number; y: number }): boolean => {
  if (!world.hasResource(ForcesResource)) return false;
  const all = world.getResource(ForcesResource)[what];
  return all.some((one) => one.body > 0.4 && Math.hypot(one.x - at.x, one.y - at.y) < 62);
};

const rainingNow = (world: World): boolean =>
  world.hasResource(WeatherResource) && world.getResource(WeatherResource).intensity > 0.3;

const fireNear = (
  world: World,
  x: number,
  y: number,
  reach: number,
): { x: number; y: number } | null =>
  (world.hasResource(ForcesResource) &&
    world
      .getResource(ForcesResource)
      .fires.find((one) => Math.hypot(one.x - x, one.y - y) < reach)) ||
  null;

export function ballNear(world: World, x: number, y: number, reach: number): boolean {
  if (!world.hasComponent(Ball)) return false;
  let found = false;
  const transforms = world.store(Transform);
  world.store(Ball).forEach((_ball, id) => {
    const spot = transforms.get(id);
    if (spot && Math.hypot(spot.x - x, spot.y - y) < reach) found = true;
  });
  return found;
}

/** O que ela pediria agora, se fosse pedir. */
function wishOf(world: World, id: number, pleas: Pleas): Wish | null {
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const here = world.store(Transform).get(id);
  if (!needs || !emotions || !memory || !here) return null;
  const bond = memory.valenceOf(subjects.player());
  const awe = aweOf(world, id);
  // Quem tem PAVOR não pede: traz. É o que se faz com um deus bravo.
  const dread = dreadOf(world, id);
  if (dread > COWED && emotions.fear < 0.5 && emotions.pain < 0.35) {
    const thing = offering(world, here);
    const present = world.getResource(PlayerResource).present;
    if (thing && present) {
      return {
        kind: PLEA.gift,
        score: 0.9 + dread,
        about: thing.id,
        x: thing.x,
        y: thing.y,
        was: 2,
      };
    }
  }
  // Quem tem medo de você não vem pedir nada a você.
  if ((bond < -0.15 && awe < DEVOUT) || emotions.fear > 0.45 || emotions.pain > 0.35) return null;
  const open = 0.4 + bond * 0.5 + awe * 0.45;
  const away = Math.hypot(pleas.x - here.x, pleas.y - here.y);
  // Perto de você é que se pede. Devota pede de longe: é o que a faz devota.
  const near = Math.max(awe > DEVOUT ? 0.7 : 0.25, 1 - away / 620);
  const traits = world.store(Personality).get(id);
  let best: Wish | null = null;
  const consider = (
    kind: number,
    score: number,
    about = -1,
    x = here.x,
    y = here.y,
    was = 0,
  ): void => {
    const total = score * open * near;
    if (total > WORTH_ASKING && (!best || total > best.score)) {
      best = { kind, score: total, about, x, y, was };
    }
  };

  const fire = fireNear(world, here.x, here.y, 170);
  if (fire) consider(PLEA.fire, 1.6, -1, fire.x, fire.y);

  const friend = world.hasComponent(Bond) ? world.store(Bond).get(id) : undefined;
  if (friend && friend.friend >= 0 && friend.friendship > 0.25) {
    const them = world.store(Needs).get(friend.friend);
    const pain = world.store(Emotions).get(friend.friend)?.pain ?? 0;
    const spot = world.store(Transform).get(friend.friend);
    if (them && spot && (them.health < 0.45 || pain > 0.4)) {
      if (Math.hypot(spot.x - here.x, spot.y - here.y) < 260) {
        consider(PLEA.heal, 1.5, friend.friend, spot.x, spot.y, them.health - pain);
      }
    }
  }

  if (needs.hunger > 0.48 && needs.hunger < DESPERATE - 0.05 && !fruitNear(world, here, 130)) {
    consider(PLEA.food, 0.5 + needs.hunger, -1, here.x, here.y, needs.hunger);
  }
  if (needs.thirst > 0.5 && needs.thirst < DESPERATE - 0.05) {
    const terrain = world.getResource(TerrainResource);
    if (!findNearestWater(terrain, here.x, here.y, 190)) {
      consider(PLEA.water, 0.55 + needs.thirst, -1, here.x, here.y, needs.thirst);
    }
  }
  const chill = chillOf(world, id);
  if (chill < -0.22) consider(PLEA.warmth, 0.6 - chill);
  else if (chill > 0.22 && !rainingNow(world)) consider(PLEA.shade, 0.6 + chill);

  if (needs.play > 0.55 && !ballNear(world, here.x, here.y, 220)) {
    const playful = traits?.playfulness ?? 0.5;
    consider(PLEA.play, 0.35 + needs.play * playful, -1, here.x, here.y, needs.play);
  }
  if (bond > 0.2 && emotions.loneliness > 0.35) {
    const mind = world.store(Mind).get(id)!;
    consider(PLEA.company, 0.4 + emotions.loneliness, -1, here.x, here.y, mind.affection);
  }

  const mine = eggOf(world, id, here);
  if (mine) consider(PLEA.egg, 0.95, mine.id, mine.x, mine.y);

  if ((bond > 0.35 || awe > DEVOUT) && emotions.happiness > 0.5) {
    const thing = offering(world, here);
    if (thing) {
      const mind = world.store(Mind).get(id)!;
      consider(
        PLEA.gift,
        0.55 + bond * 0.3 + awe * 0.2,
        thing.id,
        thing.x,
        thing.y,
        mind.affection,
      );
    }
  }
  return best;
}

/** A fruta solta mais perto, ou nada. */
function fruitNear(
  world: World,
  here: { x: number; y: number },
  reach: number,
): { id: number; x: number; y: number } | null {
  const transforms = world.store(Transform);
  let found: { id: number; x: number; y: number } | null = null;
  let nearest = reach;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'fruit' || item.held || item.hidden || item.carriedBy >= 0) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away < nearest) {
      nearest = away;
      found = { id, x: spot.x, y: spot.y };
    }
  });
  return found;
}

/** Uma coisa bonita largada por perto, que ela possa trazer. */
function offering(
  world: World,
  here: { x: number; y: number },
): { id: number; x: number; y: number } | null {
  const transforms = world.store(Transform);
  let best: { id: number; x: number; y: number } | null = null;
  let nearest = 170;
  world.store(Item).forEach((item, id) => {
    if (!OFFERABLE.has(item.kind) || item.held || item.hidden || item.carriedBy >= 0) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away < nearest) {
      nearest = away;
      best = { id, x: spot.x, y: spot.y };
    }
  });
  return best;
}

/** O ovo que ela acabou de pôr no mundo. */
function eggOf(
  world: World,
  id: number,
  here: { x: number; y: number },
): { id: number; x: number; y: number } | null {
  if (!world.hasComponent(Egg)) return null;
  const name = nameOf(world, id);
  const transforms = world.store(Transform);
  let found: { id: number; x: number; y: number } | null = null;
  world.store(Egg).forEach((egg, other) => {
    if (found || egg.time > 45) return;
    const line = world.store(Lineage).get(other);
    if (line?.parentA !== name && line?.parentB !== name) return;
    const spot = transforms.get(other);
    if (spot && Math.hypot(spot.x - here.x, spot.y - here.y) < 240) {
      found = { id: other, x: spot.x, y: spot.y };
    }
  });
  return found;
}

export const pleaSystem: System = {
  name: 'plea',
  update(world, dt) {
    if (!world.hasResource(PleasResource) || !world.hasComponent(Plea)) return;
    const pleas = world.getResource(PleasResource);
    const you = world.getResource(PlayerResource);
    if (you.present) {
      pleas.x = you.x;
      pleas.y = you.y;
      pleas.unseen = 0;
    } else pleas.unseen += dt;

    let active = 0;
    world.store(Plea).forEach((plea, id) => {
      if (plea.kind === PLEA.none) {
        plea.rest = Math.max(0, plea.rest - dt);
        return;
      }
      active += 1;
      conduct(world, id, plea, pleas, dt);
    });

    pleas.next -= dt;
    if (pleas.next > 0) return;
    pleas.next = LOOK_EVERY;
    // Com o tempo correndo depressa, um pedido duraria um piscar de olhos seu.
    if (active >= MAX_AT_ONCE || pleas.unseen > GONE || you.hurried) return;

    let who = -1;
    let best: Wish | null = null;
    world.store(Creature).forEach((_tag, id) => {
      const cage = world.hasComponent(Captive) ? world.store(Captive).get(id) : undefined;
      if (cage) {
        // Presa, ela não espera a vez de ninguém — e medo de você não a cala: quem
        // tem a pedra na mão é você, e não há mais ninguém a quem pedir.
        const mine = world.store(Plea).get(id);
        if (cage.since < BEFORE_BEGGING || (mine && mine.rest > 0)) return;
        if (mine && mine.kind !== PLEA.none) return;
        const here = world.store(Transform).get(id);
        if (here && (!best || best.score < 9)) {
          best = { kind: PLEA.free, score: 9, about: -1, x: here.x, y: here.y, was: UNOPENED };
          who = id;
        }
        return;
      }
      if (!free(world, id)) return;
      const wish = wishOf(world, id, pleas);
      if (wish && (!best || wish.score > best.score)) {
        best = wish;
        who = id;
      }
    });
    if (who >= 0 && best) start(world, who, best);
  },
};

/** Ela pode largar o que está fazendo para falar com você? */
function free(world: World, id: number): boolean {
  if (inTheCage(world, id)) return false;
  const plea = world.store(Plea).get(id);
  if (plea && (plea.kind !== PLEA.none || plea.rest > 0)) return false;
  const mind = world.store(Mind).get(id);
  if (!mind || !AT_LEISURE.has(mind.intent)) return false;
  if (orderOf(world, id) !== ORDER.none) return false;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return false;
  return (world.store(Plan).get(id)?.routine ?? ROUTINE.none) === ROUTINE.none;
}

/** Uma criatura pedindo: vai, olha, diz, mostra, espera. */
function conduct(world: World, id: number, plea: Plea, pleas: Pleas, dt: number): void {
  const mind = world.store(Mind).get(id);
  const here = world.store(Transform).get(id);
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  if (!mind || !here || !needs || !emotions) return;
  plea.age += dt;
  plea.clock += dt;
  plea.again -= dt;

  if (plea.kind === PLEA.free && plea.stage !== STAGE.thanking) {
    fromTheCage(world, id, plea);
    return;
  }
  if (isCaptive(world, id)) {
    finish(world, id, plea, 0);
    return;
  }

  const thanking = plea.stage === STAGE.thanking || plea.kind === PLEA.thanks;
  if (!thanking && granted(world, id, plea)) {
    answered(world, id, plea);
    return;
  }
  // O corpo dela manda mais que o pedido.
  if (
    emotions.fear > 0.55 ||
    emotions.pain > 0.4 ||
    needs.hunger > DESPERATE ||
    needs.thirst > DESPERATE ||
    moot(world, plea)
  ) {
    finish(world, id, plea, 60);
    return;
  }
  // No colo, ou cumprindo uma ordem sua, ela espera: talvez a ordem SEJA a resposta.
  if (orderOf(world, id) !== ORDER.none) return;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
  if ((mind.detour ?? 0) > 0) return;

  const goTo = (intent: Mind['intent'], x: number, y: number): void => {
    mind.intent = intent;
    mind.targetX = x;
    mind.targetY = y;
    mind.targetEntity = -1;
    mind.commitment = 2;
  };
  const stand = (pose: number): void => {
    goTo('watch', here.x, here.y);
    mind.attention = Math.max(mind.attention, 1.5);
    const behavior = world.store(Behavior).get(id);
    if (!behavior) return;
    if (behavior.pose !== pose) behavior.elapsed = 0;
    behavior.pose = pose;
    behavior.duration = behavior.elapsed + 1;
  };
  const speak = (): void => {
    if (plea.again > 0) return;
    plea.again = world.rng.range(REPEAT_MIN, REPEAT_MAX);
    utter(world, id, SAYS[thanking ? PLEA.thanks : plea.kind]!, { tone: 'plea' });
  };
  const to = (stage: number): void => {
    plea.stage = stage;
    plea.clock = 0;
  };

  if (thanking && plea.stage === STAGE.thanking) {
    stand(POSE.thank);
    speak();
    if (plea.clock > 3.4) {
      const rest = world.rng.range(80, 170);
      finish(world, id, plea, rest);
    }
    return;
  }

  // Caiu uma fruta ali do lado: é a resposta, e ela não fica pedindo com a comida
  // aos pés. Come; e é comendo que o pedido se dá por atendido.
  if (plea.kind === PLEA.food) {
    const fruit = fruitNear(world, here, 110);
    if (fruit) {
      const behavior = world.store(Behavior).get(id);
      if (behavior && pleading(behavior.pose)) behavior.pose = POSE.none;
      goTo('seekFood', fruit.x, fruit.y);
      mind.targetEntity = fruit.id;
      if (plea.age < PATIENCE + 20) return;
    }
  }

  // Primeiro o embrulho: não se oferece de mão vazia.
  if (plea.kind === PLEA.gift && plea.stage === STAGE.coming) {
    const item = world.store(Item).get(plea.about)!;
    if (item.carriedBy !== id) {
      const spot = world.store(Transform).get(plea.about);
      if (!spot || item.held || item.carriedBy >= 0 || plea.age > 18) {
        finish(world, id, plea, 60);
        return;
      }
      goTo('search', spot.x, spot.y);
      if (Math.hypot(spot.x - here.x, spot.y - here.y) > 18) return;
      item.carriedBy = id;
      item.vx = item.vy = 0;
      item.hidden = false;
      item.stack = 0;
      return;
    }
  }

  const you = world.getResource(PlayerResource);
  const distance = Math.hypot(pleas.x - here.x, pleas.y - here.y);
  const reachable = you.present && distance < WALKS;

  if (plea.stage === STAGE.coming) {
    // A que tem pavor larga a oferenda de longe, sem chegar ao alcance da mão.
    const close = plea.kind === PLEA.gift && dreadOf(world, id) > COWED ? OUT_OF_REACH : AT_HAND;
    if (reachable && distance > close && plea.clock < 14) {
      goTo(plea.kind === PLEA.gift ? 'share' : 'approachPlayer', pleas.x, pleas.y);
      return;
    }
    if (plea.kind === PLEA.thanks) to(STAGE.thanking);
    else {
      // Chegou com o presente: põe no chão, diante de você.
      if (plea.kind === PLEA.gift) dropCarried(world, id);
      to(STAGE.asking);
    }
    return;
  }

  if (plea.stage === STAGE.asking) {
    // Longe de você: a devota olha para o céu, as outras acenam.
    const calling = distance > AT_HAND * 2.4;
    stand(calling ? (aweOf(world, id) > DEVOUT ? POSE.pray : POSE.beckon) : POSES[plea.kind]!);
    speak();
    if (LEADS.has(plea.kind) && plea.clock > BEFORE_LEADING) to(STAGE.leading);
    // A mão saiu de perto: ela vai atrás, uma vez ou outra, enquanto tiver esperança.
    else if (reachable && calling && plea.clock > 5 && plea.kind !== PLEA.gift) to(STAGE.coming);
  } else if (plea.stage === STAGE.leading) {
    if (plea.about >= 0) {
      const spot = world.store(Transform).get(plea.about);
      if (spot) {
        plea.x = spot.x;
        plea.y = spot.y;
      }
    }
    // Fogo se mostra de longe.
    const close = plea.kind === PLEA.fire ? 78 : 30;
    goTo('search', plea.x, plea.y);
    if (Math.hypot(plea.x - here.x, plea.y - here.y) < close || plea.clock > 14) {
      to(STAGE.showing);
      plea.again = 0;
    }
  } else if (plea.stage === STAGE.showing) {
    stand(plea.clock % 6 < 3 ? POSE.beckon : POSES[plea.kind]!);
    speak();
  }

  const patience = plea.kind === PLEA.gift || plea.kind === PLEA.play ? PATIENCE_SHORT : PATIENCE;
  if (plea.age > patience + (plea.stage === STAGE.showing ? 14 : 0)) ignored(world, id, plea);
}

/**
 * PEDINDO DE DENTRO.
 *
 * O corpo não é deste módulo: lá dentro ela corre, empurra, se encolhe (`captivity`).
 * Aqui é só a voz — e saber, no fim, se foi você quem abriu.
 */
function fromTheCage(world: World, id: number, plea: Plea): void {
  const captive = world.store(Captive).get(id);
  if (!captive) {
    const trust = world.store(Emotions).get(id)?.trust ?? 0;
    const lifted = world.hasComponent(Carried) && world.store(Carried).has(id);
    // Agradecer a quem prendeu custa. Quem já não confiava nada só vai embora.
    if ((plea.was === BY_YOU || lifted) && trust > 0.08) answered(world, id, plea);
    else finish(world, id, plea, 120);
    return;
  }
  plea.was = captive.opened > 0 ? captive.opener : UNOPENED;
  if (plea.again <= 0) {
    plea.again = world.rng.range(REPEAT_MIN, REPEAT_MAX);
    utter(world, id, SAYS[PLEA.free]!, { tone: 'plea' });
  }
  if (plea.age > PATIENCE * 1.4) ignored(world, id, plea);
}

/** O que está sendo pedido a você agora, para a tela contar. */
export interface PleaView {
  id: number;
  name: string;
  kind: number;
  /** As palavras dela, e a tradução se você já sabe todas. */
  said: string;
  means: string | null;
  shows: string;
  /** 1 = acabou de chegar, 0 = vai desistir. */
  hope: number;
  thanking: boolean;
}

/** Como está quem está presa. A tela diz, porque é de propósito que você saiba. */
function plight(world: World, id: number): string {
  const needs = world.store(Needs).get(id);
  if (!needs) return SHOWS[PLEA.free]!;
  if (needs.hunger > 0.6 && needs.thirst > 0.6) return 'presa nas pedras, com fome e com sede';
  if (needs.thirst > 0.6) return 'presa nas pedras, com a boca seca';
  if (needs.hunger > 0.6) return 'presa nas pedras, de barriga vazia';
  return SHOWS[PLEA.free]!;
}

export function readPleas(world: World, gloss: (meaning: number) => string): PleaView[] {
  const views: PleaView[] = [];
  if (!world.hasComponent(Plea)) return views;
  world.store(Plea).forEach((plea, id) => {
    if (plea.kind === PLEA.none) return;
    const thanking = plea.stage === STAGE.thanking || plea.kind === PLEA.thanks;
    const kind = thanking ? PLEA.thanks : plea.kind;
    const words = SAYS[kind]!;
    const forms = words.map((meaning) => sayingFor(world, id, meaning));
    const known = words.every((meaning, i) => formsFor(world, meaning).includes(forms[i]!));
    const patience = plea.kind === PLEA.gift || plea.kind === PLEA.play ? PATIENCE_SHORT : PATIENCE;
    views.push({
      id,
      name: nameOf(world, id),
      kind: plea.kind,
      said: forms.join(' '),
      means: known ? words.map(gloss).join(' ') : null,
      shows: plea.kind === PLEA.free && !thanking ? plight(world, id) : SHOWS[kind]!,
      hope: clamp01(1 - plea.age / patience),
      thanking,
    });
  });
  return views;
}
