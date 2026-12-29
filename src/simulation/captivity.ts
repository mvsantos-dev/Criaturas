import { MEANING, POSE, TAU, clamp, clamp01, subjects } from '@core';
import { Transform, Velocity, defineComponent, type System, type World } from '@engine';
import {
  Attributes,
  Behavior,
  Bio,
  Bond,
  Carried,
  Creature,
  Emotions,
  Identity,
  Lineage,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import { BOULDER_RADIUS, Item, TerrainResource, isWaterAt, makeNoise } from '@world';
import { isBaby } from './age';
import { chronicle } from './chronicle';
import { dreadCard, terrify } from './dread';
import { ORDER, orderOf } from './orders';
import { dropCarried, pickUp } from './routines';
import { solids } from './solids';
import { utter } from './systems/tongueSystem';

/**
 * PRESA.
 *
 * O jardim já sabia que alguém estava cercado — e a única coisa que acontecia era o
 * medo encher. Mas ficar presa não é um número: é uma história com começo, meio e
 * fim, e o fim depende de quem vem.
 *
 * - Primeiro o SUSTO: ela congela, olha em volta.
 * - Depois o PÂNICO: corre de uma pedra à outra, empurra, grita por alguém.
 * - Depois o CANSAÇO: senta, chora, olha para você. A barriga e a sede chegam aqui.
 * - E por fim ela DESISTE, encolhida num canto. É a parte que dá vergonha.
 *
 * O corpo não deixa de ser corpo lá dentro: a fome e a sede sobem como sempre, e
 * matam como sempre — só que devagar, porque isto é uma cena e não uma execução. Uma
 * fruta jogada por cima do muro é comida. Uma nuvem sua é água.
 *
 * E AS OUTRAS NÃO FICAM OLHANDO. Quem gosta dela vem, joga comida por cima, e puxa
 * uma pedra até abrir. Duas puxam mais depressa. Você pode espantar todas — e isso
 * também é uma coisa que elas vão lembrar.
 */
export interface Captive {
  /** Segundos presa. */
  since: number;
  /** O que faz agora, e por quanto tempo ainda. */
  act: number;
  clock: number;
  x: number;
  y: number;
  /** A pedra em que ela insiste. Empurrar sempre a mesma é o que abre. */
  stone: number;
  /** Quem abriu: -2 ninguém, -1 você, ou uma amiga; e há quanto tempo. */
  opener: number;
  opened: number;
  /** Quantas vezes gritou. */
  calls: number;
  /** O caminho para fora, em pares x, y; vazio enquanto não há saída. */
  exit: number[];
}
export const Captive = defineComponent<Captive>('Captive');

/** Quem está ajudando, e a quem. */
export interface Rescue {
  who: number;
  stage: number;
  clock: number;
  age: number;
  stone: number;
  item: number;
}
export const Rescue = defineComponent<Rescue>('Rescue');

const ACT = { startle: 0, dash: 1, push: 2, shout: 3, beg: 4, weep: 5, huddle: 6, eat: 7 } as const;
const STEP = { coming: 0, consoling: 1, fetching: 2, returning: 3, pulling: 4 } as const;

/** As fases, em segundos. */
export const PANIC_FROM = 3;
export const WEARY_FROM = 34;
export const BROKEN_FROM = 95;

/**
 * O CORPO DE QUEM ESTÁ PRESA.
 *
 * Com a conta de sempre, uma presa morria de sede em dois minutos: não dava tempo de
 * ninguém vir, nem de você sentir nada. Parada, o corpo gasta menos; e, no fim, ela
 * definha em vez de cair.
 */
export const CAPTIVE_BODY = 0.65;
export const CAPTIVE_DRAIN = 0.3;

const NOBODY = -2;
const YOU = -1;
/** Por quanto tempo a abertura ainda é obra de quem abriu. */
const CREDIT = 9;
/** De que distância se ouve um grito de quem está presa. */
const HEARS = 340;
const HELPERS = 3;
/** A pedra sai do lugar tantos pixels por segundo, para cada uma que puxa. */
const PULL = 1.5;
/** E a cada empurrão de quem está dentro — só as fortes. */
const SHOVE = 1.6;
const STRONG = 0.5;
const GIVES_UP = 75;
const AT_WALL = BOULDER_RADIUS + 12;

export const isCaptive = (world: World, id: number): boolean =>
  world.hasComponent(Captive) && world.store(Captive).has(id);

/** Presa, ou ajudando quem está: não é hora de historinha nem de pedir brinquedo. */
export const inTheCage = (world: World, id: number): boolean =>
  isCaptive(world, id) || (world.hasComponent(Rescue) && world.store(Rescue).has(id));

/** Há quantos segundos ela está presa; -1 se não está. */
export const captiveFor = (world: World, id: number): number =>
  world.hasComponent(Captive) ? (world.store(Captive).get(id)?.since ?? -1) : -1;

/** O pavor de você: na hora em que fecha, e o que cada segundo lá dentro acrescenta. */
const CAUGHT = 0.16;
const HELD = 0.0014;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

/** Fechou-se a volta. */
export function capture(world: World, id: number): void {
  if (!world.hasComponent(Captive)) return;
  const store = world.store(Captive);
  const captive = store.get(id);
  if (captive) {
    // Fecharam de novo.
    captive.exit.length = 0;
    return;
  }
  store.set(id, {
    since: 0,
    act: ACT.startle,
    clock: 0,
    x: 0,
    y: 0,
    stone: -1,
    opener: NOBODY,
    opened: 0,
    calls: 0,
    exit: [],
  });
  // As pedras vieram do céu, e do céu só vem você.
  terrify(world, id, CAUGHT);
  chronicle(world, 'primeira-presa', `Você fechou ${nameOf(world, id)} entre as pedras`, true);
}

/**
 * UMA PEDRA SAIU DO LUGAR PELA MÃO DE ALGUÉM. Quem estava presa ali perto fica
 * sabendo de quem foi — e é essa pessoa que ela vai agradecer, ou temer menos.
 */
export function openedBy(world: World, x: number, y: number, who: number = YOU): void {
  if (!world.hasComponent(Captive)) return;
  world.store(Captive).forEach((captive, id) => {
    const spot = world.store(Transform).get(id);
    if (!spot || Math.hypot(spot.x - x, spot.y - y) > 90) return;
    captive.opener = who;
    captive.opened = CREDIT;
  });
}

/** Abriu um vão, e ela viu por onde. */
export function showTheWay(world: World, id: number, path: readonly number[]): void {
  const captive = world.hasComponent(Captive) ? world.store(Captive).get(id) : undefined;
  if (!captive) return;
  // Mal deu tempo de fechar: não houve cativeiro nenhum.
  if (captive.since < PANIC_FROM || path.length < 2) release(world, id);
  else if (captive.exit.length === 0) captive.exit.push(...path);
}

/** Está do lado de fora. */
export function release(world: World, id: number): void {
  if (!world.hasComponent(Captive)) return;
  const store = world.store(Captive);
  const captive = store.get(id);
  if (!captive) return;
  store.remove(id);
  const mind = world.store(Mind).get(id);
  const behavior = world.store(Behavior).get(id);
  if (mind) mind.commitment = 0;
  if (behavior && behavior.pose !== POSE.none) behavior.elapsed = behavior.duration;
  // Um segundo entre duas pedras não é cativeiro.
  if (captive.since < PANIC_FROM) return;

  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const spot = world.store(Transform).get(id);
  if (!emotions || !memory || !spot) return;
  const lifted = world.hasComponent(Carried) && world.store(Carried).has(id);
  const opener = lifted ? YOU : captive.opened > 0 ? captive.opener : NOBODY;
  const long = clamp01(captive.since / BROKEN_FROM);
  emotions.happiness = clamp01(emotions.happiness + 0.3);
  emotions.stress = clamp01(emotions.stress - 0.35);
  emotions.fear = clamp01(emotions.fear - 0.25);

  const told = {
    valence: 0.7,
    intensity: 0.6 + long * 0.4,
    emotion: 'alívio',
    tick: world.tick,
    x: spot.x,
    y: spot.y,
  };
  if (opener === YOU) {
    // Quem fecha e depois abre não zera a conta. Mas também não fica como estava.
    memory.record(subjects.player(), 0.5, 0.14);
    const dread = dreadCard(world, id);
    dread.level = clamp01(dread.level - CAUGHT * 0.6);
    memory.addEpisode({ ...told, text: 'Você abriu as pedras e eu saí', actor: 'você' });
    if (behavior) pose(behavior, POSE.cheer, 1.4);
  } else if (opener >= 0) {
    const friend = nameOf(world, opener);
    memory.record(subjects.creature(opener), 1, 0.7);
    memory.addEpisode({
      ...told,
      text: `${friend} puxou a pedra e me tirou de lá`,
      valence: 1,
      actor: friend,
    });
    emotions.loneliness = clamp01(emotions.loneliness - 0.5);
    if (behavior) pose(behavior, POSE.cheer, 1.6);
    makeNoise(world, 'cheer', spot.x, spot.y, 0.8);
    chronicle(world, `resgate-${opener}-${id}`, `${friend} soltou ${nameOf(world, id)} das pedras`);
  } else {
    memory.addEpisode({ ...told, text: 'Empurrei a pedra até abrir, e saí sozinha', actor: 'eu' });
    chronicle(world, `fuga-${id}`, `${nameOf(world, id)} abriu caminho e fugiu das suas pedras`);
    if (behavior) pose(behavior, POSE.proud, 1.4);
  }
}

function pose(behavior: Behavior, which: number, seconds: number): void {
  if (behavior.pose !== which) behavior.elapsed = 0;
  behavior.pose = which;
  behavior.duration = seconds;
  behavior.cooldown = 1;
}

// ---------------------------------------------------------------------------
// Do lado de dentro
// ---------------------------------------------------------------------------

function inside(world: World, id: number, captive: Captive, dt: number): void {
  const mind = world.store(Mind).get(id);
  const here = world.store(Transform).get(id);
  const behavior = world.store(Behavior).get(id);
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  if (!mind || !here || !behavior || !needs || !emotions) return;
  captive.since += dt;
  terrify(world, id, HELD * dt);
  captive.opened = Math.max(0, captive.opened - dt);
  captive.clock -= dt;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
  if (captive.exit.length > 0) {
    leave(world, id, captive, here, mind, behavior);
    return;
  }
  // Dor manda em tudo, e o que a sua mão faz com ela também.
  if (behavior.pose === POSE.hurt || behavior.pose === POSE.slapped) return;
  if (behavior.pose === POSE.faint || behavior.pose === POSE.freeze) return;

  // Comida ou água AQUI DENTRO: o corpo resolve, como sempre resolveu.
  const meal = needs.hunger > 0.25 ? within(world, here) : null;
  if (meal) {
    mind.intent = 'seekFood';
    mind.targetEntity = meal.id;
    mind.targetX = meal.x;
    mind.targetY = meal.y;
    mind.commitment = 1;
    mind.pause = 0;
    captive.act = ACT.eat;
    captive.clock = 0;
    return;
  }
  // E de tão cansada ela dorme, mesmo ali.
  if (mind.intent === 'sleep' && captive.since > WEARY_FROM && emotions.fear < 0.7) return;

  if (captive.clock <= 0) choose(world, id, captive, here, needs);
  perform(world, id, captive, here, mind, behavior);
}

/** Um passo de cada vez, pelo vão. */
function leave(
  world: World,
  id: number,
  captive: Captive,
  here: Transform,
  mind: Mind,
  behavior: Behavior,
): void {
  const { exit } = captive;
  while (exit.length > 0 && Math.hypot(exit[0]! - here.x, exit[1]! - here.y) < 11) {
    exit.splice(0, 2);
  }
  if (exit.length === 0) {
    release(world, id);
    return;
  }
  if (behavior.pose !== POSE.hurt && behavior.pose !== POSE.faint) behavior.pose = POSE.none;
  mind.intent = 'search';
  mind.targetEntity = -1;
  mind.targetX = exit[0]!;
  mind.targetY = exit[1]!;
  mind.commitment = 1;
  mind.pause = 0;
  mind.detour = 0;
  mind.blocked = 0;
}

/** O que ela faz agora. Depende de há quanto tempo está ali, e do que falta. */
function choose(world: World, id: number, captive: Captive, here: Transform, needs: Needs): void {
  const { rng } = world;
  const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
  const roll = rng.range(0, 1);
  const craving = Math.max(needs.hunger, needs.thirst) > 0.6;
  const go = (act: number, seconds: number): void => {
    captive.act = act;
    captive.clock = seconds * rng.range(0.8, 1.25);
  };
  if (captive.since < PANIC_FROM) {
    go(ACT.startle, PANIC_FROM);
    return;
  }
  if (captive.since < WEARY_FROM) {
    if (roll < 0.42) go(ACT.dash, 2.1);
    else if (roll < 0.62 + brave * 0.14) go(ACT.push, 3.4);
    else go(ACT.shout, 1.9);
  } else if (captive.since < BROKEN_FROM) {
    if (roll < (craving ? 0.42 : 0.24)) go(ACT.beg, 3.6);
    else if (roll < 0.52) go(ACT.weep, 3.8);
    else if (roll < 0.8) go(ACT.push, 4.2);
    else if (roll < 0.9) go(ACT.shout, 1.9);
    else go(ACT.huddle, 4);
  } else if (roll < 0.52) go(ACT.huddle, 7);
  else if (roll < 0.76) go(ACT.weep, 4.5);
  else if (roll < 0.9) go(ACT.beg, 3.6);
  else go(ACT.push, 3.4);

  if (captive.act === ACT.dash) {
    const angle = rng.range(0, TAU);
    captive.x = here.x + Math.cos(angle) * 60;
    captive.y = here.y + Math.sin(angle) * 60;
  } else if (captive.act === ACT.push) {
    const stones = world.store(Item);
    if (captive.stone < 0 || !stones.has(captive.stone)) {
      captive.stone = nearestStone(world, here.x, here.y, 90);
    }
    if (captive.stone < 0) captive.act = ACT.weep;
  } else if (captive.act === ACT.shout) {
    captive.calls += 1;
    utter(world, id, [MEANING.danger, MEANING.friend], { tone: 'shout' });
    makeNoise(world, 'yelp', here.x, here.y, 0.5);
    callForHelp(world, id, here);
  }
}

function perform(
  world: World,
  id: number,
  captive: Captive,
  here: Transform,
  mind: Mind,
  behavior: Behavior,
): void {
  const still = (which: number): void => {
    mind.intent = 'watch';
    mind.targetEntity = -1;
    mind.targetX = here.x;
    mind.targetY = here.y;
    mind.commitment = 1;
    mind.pause = 0;
    if (behavior.pose !== which) behavior.elapsed = 0;
    behavior.pose = which;
    behavior.duration = behavior.elapsed + 0.6;
  };
  const walk = (x: number, y: number): void => {
    if (behavior.pose !== POSE.none) behavior.pose = POSE.none;
    mind.intent = 'flee';
    mind.targetEntity = -1;
    mind.targetX = clamp(x, 4, world.config.width - 4);
    mind.targetY = clamp(y, 4, world.config.height - 4);
    mind.commitment = 1;
    mind.pause = 0;
    mind.detour = 0;
    // Bater na parede é o que ela veio fazer: não conta como desistir do caminho.
    mind.blocked = 0;
  };

  switch (captive.act) {
    case ACT.startle:
      still(POSE.freeze);
      break;
    case ACT.dash:
      walk(captive.x, captive.y);
      break;
    case ACT.push: {
      const spot = world.store(Transform).get(captive.stone);
      if (!spot) {
        captive.clock = 0;
        break;
      }
      const away = Math.hypot(spot.x - here.x, spot.y - here.y);
      if (away > AT_WALL) {
        walk(spot.x, spot.y);
        break;
      }
      if (behavior.pose !== POSE.push) {
        makeNoise(world, 'scrape', spot.x, spot.y, 0.5);
        const strength = world.store(Attributes).get(id)?.strength ?? 0;
        if (strength > STRONG) shift(world, spot, here, SHOVE * strength);
      }
      still(POSE.push);
      break;
    }
    case ACT.shout:
      still(POSE.scream);
      break;
    case ACT.beg: {
      const needs = world.store(Needs).get(id)!;
      still(
        needs.thirst > 0.55 && needs.thirst >= needs.hunger
          ? POSE.askWater
          : needs.hunger > 0.55
            ? POSE.askFood
            : POSE.beg,
      );
      mind.attention = Math.max(mind.attention, 1.5);
      break;
    }
    case ACT.weep:
      still(POSE.weep);
      break;
    case ACT.huddle:
      still(POSE.huddle);
      break;
    default:
      captive.clock = 0;
      break;
  }
  const velocity = world.store(Velocity).get(id);
  if (behavior.pose !== POSE.none && velocity) {
    velocity.x = 0;
    velocity.y = 0;
  }
}

/** A pedra escorrega para longe daquele ponto. */
function shift(
  world: World,
  stone: Transform,
  from: { x: number; y: number },
  distance: number,
): void {
  const length = Math.hypot(stone.x - from.x, stone.y - from.y) || 1;
  const x = clamp(stone.x + ((stone.x - from.x) / length) * distance, 6, world.config.width - 6);
  const y = clamp(stone.y + ((stone.y - from.y) / length) * distance, 6, world.config.height - 6);
  if (isWaterAt(world.getResource(TerrainResource), x, y)) return;
  stone.prevX = stone.x;
  stone.prevY = stone.y;
  stone.x = x;
  stone.y = y;
}

function nearestStone(world: World, x: number, y: number, reach: number): number {
  const transforms = world.store(Transform);
  let found = -1;
  let nearest = reach;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'boulder' || item.held) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - x, spot.y - y);
    if (away < nearest) {
      nearest = away;
      found = id;
    }
  });
  return found;
}

/** Fruta que dá para alcançar sem passar por pedra nenhuma. */
function within(world: World, here: Transform): { id: number; x: number; y: number } | null {
  const terrain = world.getResource(TerrainResource);
  const transforms = world.store(Transform);
  let found: { id: number; x: number; y: number } | null = null;
  let nearest = 60;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'fruit' || item.held || item.carriedBy >= 0) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away >= nearest) return;
    for (let d = 8; d < away - 4; d += 8) {
      const t = d / away;
      if (solids.blocked(terrain, here.x + (spot.x - here.x) * t, here.y + (spot.y - here.y) * t)) {
        return;
      }
    }
    nearest = away;
    found = { id, x: spot.x, y: spot.y };
  });
  return found;
}

// ---------------------------------------------------------------------------
// Do lado de fora
// ---------------------------------------------------------------------------

/** O quanto aquela ali se importa com esta aqui, de 0 a 1 e pouco. */
function cares(world: World, helper: number, who: number): number {
  const memory = world.store(Memory).get(helper);
  const traits = world.store(Personality).get(helper);
  const bond = world.hasComponent(Bond) ? world.store(Bond).get(helper) : undefined;
  let care = Math.max(0, memory?.valenceOf(subjects.creature(who)) ?? 0) * 0.6;
  if (bond?.friend === who) care += 0.35 + bond.friendship * 0.4;
  if (bond?.rival === who) care -= 0.5;
  // Mãe e filha se conhecem pelo nome, e isso basta.
  const mine = world.hasComponent(Lineage) ? world.store(Lineage).get(helper) : undefined;
  const theirs = world.hasComponent(Lineage) ? world.store(Lineage).get(who) : undefined;
  const me = nameOf(world, helper);
  const her = nameOf(world, who);
  if (theirs?.parentA === me || theirs?.parentB === me) care += 0.7;
  if (mine?.parentA === her || mine?.parentB === her) care += 0.4;
  return care + ((traits?.kindness ?? 0.5) - 0.45) * 0.9;
}

/** Alguém ouve e vem? */
function callForHelp(world: World, who: number, here: Transform): void {
  const rescues = world.store(Rescue);
  let helping = 0;
  rescues.forEach((rescue) => {
    if (rescue.who === who) helping += 1;
  });
  if (helping >= HELPERS) return;
  let best = -1;
  let most = 0.22;
  world.store(Creature).forEach((_tag, id) => {
    if (id === who || rescues.has(id) || isCaptive(world, id)) return;
    const spot = world.store(Transform).get(id);
    const emotions = world.store(Emotions).get(id);
    const needs = world.store(Needs).get(id);
    const bio = world.store(Bio).get(id);
    if (!spot || !emotions || !needs || !bio || isBaby(bio)) return;
    if (emotions.fear > 0.5 || emotions.pain > 0.3) return;
    if (needs.hunger > 0.75 || needs.thirst > 0.75 || needs.health < 0.35) return;
    if (orderOf(world, id) !== ORDER.none) return;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away > HEARS) return;
    const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
    const will = cares(world, id, who) + (brave - 0.5) * 0.3 - (away / HEARS) * 0.2;
    if (will > most) {
      most = will;
      best = id;
    }
  });
  if (best < 0) return;
  dropCarried(world, best);
  rescues.set(best, { who, stage: STEP.coming, clock: 0, age: 0, stone: -1, item: -1 });
  const mind = world.store(Mind).get(best);
  if (mind) {
    mind.commitment = 0;
    mind.surprise = Math.max(mind.surprise, 1);
  }
}

/** Uma amiga ajudando: vem, consola, traz comida, puxa a pedra. Devolve se continua. */
function assist(world: World, id: number, rescue: Rescue, dt: number): boolean {
  const captive = world.store(Captive).get(rescue.who);
  const her = world.store(Transform).get(rescue.who);
  const here = world.store(Transform).get(id);
  const mind = world.store(Mind).get(id);
  const behavior = world.store(Behavior).get(id);
  const emotions = world.store(Emotions).get(id);
  const needs = world.store(Needs).get(id);
  if (!captive || !her || !here || !mind || !behavior || !emotions || !needs) return false;
  rescue.age += dt;
  rescue.clock += dt;
  // Coragem tem fim. E você sabe onde ele fica.
  const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
  if (emotions.fear > 0.45 + brave * 0.35 || emotions.pain > 0.35) return false;
  if (needs.hunger > 0.85 || needs.thirst > 0.85 || rescue.age > GIVES_UP) return false;
  if (isCaptive(world, id) || orderOf(world, id) !== ORDER.none) return false;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return false;
  if ((mind.detour ?? 0) > 0) return true;

  const walk = (x: number, y: number): number => {
    if (behavior.pose !== POSE.none) behavior.pose = POSE.none;
    mind.intent = 'search';
    mind.targetEntity = -1;
    mind.targetX = x;
    mind.targetY = y;
    mind.commitment = 1.5;
    mind.pause = 0;
    return Math.hypot(x - here.x, y - here.y);
  };
  const stand = (which: number): void => {
    const was = behavior.pose;
    walk(here.x, here.y);
    if (was !== which) behavior.elapsed = 0;
    behavior.pose = which;
    behavior.duration = behavior.elapsed + 0.6;
  };
  const to = (stage: number): void => {
    rescue.stage = stage;
    rescue.clock = 0;
  };

  const stones = world.store(Item);
  if (rescue.stone < 0 || !stones.has(rescue.stone)) {
    rescue.stone = stoneBetween(world, her, here);
  }
  const wall = rescue.stone >= 0 ? world.store(Transform).get(rescue.stone) : undefined;
  if (!wall) return false;
  // Do lado de fora da pedra, na linha que sai de dentro.
  const out = Math.hypot(wall.x - her.x, wall.y - her.y) || 1;
  const standX = wall.x + ((wall.x - her.x) / out) * (BOULDER_RADIUS + 9);
  const standY = wall.y + ((wall.y - her.y) / out) * (BOULDER_RADIUS + 9);
  const near = (reach: number): boolean =>
    Math.hypot(standX - here.x, standY - here.y) < reach || walk(standX, standY) < reach;

  switch (rescue.stage) {
    case STEP.coming:
      if (near(20)) to(STEP.consoling);
      return true;
    case STEP.consoling: {
      if (rescue.clock < 0.1) {
        utter(world, id, [MEANING.friend], { to: rescue.who });
        // Só de alguém ter vindo, já dá para respirar.
        const theirs = world.store(Emotions).get(rescue.who);
        if (theirs) {
          theirs.loneliness = clamp01(theirs.loneliness - 0.3);
          theirs.stress = clamp01(theirs.stress - 0.1);
        }
        world.store(Memory).get(rescue.who)?.record(subjects.creature(id), 0.8, 0.3);
      }
      stand(POSE.askHelp);
      if (rescue.clock < 1.8) return true;
      const hungry = (world.store(Needs).get(rescue.who)?.hunger ?? 0) > 0.45;
      rescue.item = hungry ? fruitFor(world, here) : -1;
      to(rescue.item >= 0 ? STEP.fetching : STEP.pulling);
      return true;
    }
    case STEP.fetching: {
      const fruit = world.store(Transform).get(rescue.item);
      const item = stones.get(rescue.item);
      if (!fruit || !item || (item.carriedBy >= 0 && item.carriedBy !== id) || rescue.clock > 16) {
        to(STEP.pulling);
        return true;
      }
      if (walk(fruit.x, fruit.y) < 14 && pickUp(world, id, rescue.item)) to(STEP.returning);
      return true;
    }
    case STEP.returning: {
      const item = stones.get(rescue.item);
      if (!item || item.carriedBy !== id) {
        to(STEP.pulling);
        return true;
      }
      if (!near(20)) {
        if (rescue.clock < 20) return true;
        dropCarried(world, id);
        to(STEP.pulling);
        return true;
      }
      // Por cima do muro. Quem já jogou alguma coisa sabe o quanto de braço vai.
      const fruit = world.store(Transform).get(rescue.item)!;
      item.carriedBy = -1;
      item.vx = (her.x - fruit.x) * 3.1;
      item.vy = (her.y - fruit.y) * 3.1;
      makeNoise(world, 'whoosh', fruit.x, fruit.y, 0.3);
      world.store(Memory).get(rescue.who)?.record(subjects.creature(id), 1, 0.4);
      chronicle(
        world,
        `por-cima-${id}-${rescue.who}`,
        `${nameOf(world, id)} jogou comida por cima do muro para ${nameOf(world, rescue.who)}`,
      );
      to(STEP.pulling);
      return true;
    }
    default: {
      // Quem puxa anda para trás com a pedra: o lugar dela anda junto.
      if (!near(16)) return true;
      if (rescue.clock > 1.2) {
        makeNoise(world, 'scrape', wall.x, wall.y, 0.6);
        rescue.clock = 0;
      }
      stand(POSE.push);
      const strength = world.store(Attributes).get(id)?.strength ?? 0.5;
      shift(world, wall, her, PULL * (0.6 + strength * 0.8) * dt);
      captive.opener = id;
      captive.opened = CREDIT;
      return true;
    }
  }
}

/** A pedra da roda que está entre as duas. */
function stoneBetween(world: World, her: Transform, here: Transform): number {
  const transforms = world.store(Transform);
  const away = Math.hypot(here.x - her.x, here.y - her.y) || 1;
  const dx = (here.x - her.x) / away;
  const dy = (here.y - her.y) / away;
  let found = -1;
  let best = -Infinity;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'boulder' || item.held) return;
    const spot = transforms.get(id);
    if (!spot) return;
    const sx = spot.x - her.x;
    const sy = spot.y - her.y;
    const far = Math.hypot(sx, sy);
    if (far > 110) return;
    const score = (sx * dx + sy * dy) / (far || 1) - far / 120;
    if (score > best) {
      best = score;
      found = id;
    }
  });
  return found;
}

function fruitFor(world: World, here: Transform): number {
  const transforms = world.store(Transform);
  let found = -1;
  let nearest = 170;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'fruit' || item.toxic || item.held || item.hidden || item.carriedBy >= 0) {
      return;
    }
    const spot = transforms.get(id);
    if (!spot) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away < nearest) {
      nearest = away;
      found = id;
    }
  });
  return found;
}

const done: number[] = [];

export const captivitySystem: System = {
  name: 'captivity',
  update(world, dt) {
    if (!world.hasComponent(Captive) || !world.hasComponent(Rescue)) return;
    const captives = world.store(Captive);
    const rescues = world.store(Rescue);
    if (captives.size === 0 && rescues.size === 0) return;
    solids.rebuild(world);
    captives.forEach((captive, id) => inside(world, id, captive, dt));

    done.length = 0;
    rescues.forEach((rescue, id) => {
      if (!assist(world, id, rescue, dt)) done.push(id);
    });
    for (const id of done) {
      const { who } = rescues.get(id)!;
      rescues.remove(id);
      dropCarried(world, id);
      const behavior = world.store(Behavior).get(id);
      const mind = world.store(Mind).get(id);
      if (mind) mind.commitment = 0;
      if (!behavior) continue;
      if (behavior.pose === POSE.push || behavior.pose === POSE.askHelp) behavior.pose = POSE.none;
      // Saiu mesmo? Então as duas comemoram.
      if (isCaptive(world, who) || !world.store(Creature).has(who)) continue;
      const emotions = world.store(Emotions).get(id);
      if (emotions) emotions.happiness = clamp01(emotions.happiness + 0.3);
      world.store(Memory).get(id)?.record(subjects.creature(who), 0.9, 0.5);
      if (emotions && emotions.fear < 0.4) pose(behavior, POSE.cheer, 1.6);
    }
  },
};
