import { BIOME, GERM, POSE, TAU, clamp, clamp01, createRng, subjects, type Rng } from '@core';
import { Transform, defineComponent, defineResource, type System, type World } from '@engine';
import {
  Behavior,
  Bio,
  Carried,
  Creature,
  Egg,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import {
  BiomeResource,
  ForcesResource,
  Item,
  SceneryResource,
  TerrainResource,
  biomeAt,
  isWaterAt,
  makeNoise,
} from '@world';
import { isBaby } from './age';
import { infect } from './blood';
import { inTheCage } from './captivity';
import { chronicle } from './chronicle';
import { CreatureIndexResource } from './creatureIndex';
import { runFrom } from './faith';
import { fireAt } from './machines';
import { moment } from './moments';
import { PlayerResource } from './player';
import { plod, type Gait } from './plod';
import { RegionsResource } from './regions';
import { dropCarried } from './routines';
import { solids } from './solids';
import { likes } from './ties';

/**
 * OS TRASGOS — o outro povo.
 *
 * Em 1996 eram os Grendels: moravam no fundo do mesmo mundo, roubavam comida, levavam
 * ovo, batiam em quem estivesse sozinho e espalhavam doença. E eram o que o jogo tinha de
 * mais esperto, porque não eram um obstáculo: eram bichos, com fome e com cabeça, e dava
 * para ensinar um deles a ser outra coisa.
 *
 * É esse o papel. A fera (`beast`) é um susto que você solta e que some; o trasgo MORA
 * aqui. Tem nome, genes, fome, tédio, sono, idade. Tem três manias — catar o que não é
 * dele, bater, levar ovo — e cada uma é um número que sobe e desce com o que acontece
 * logo depois: a sua mão que bate, a sua mão que dá comida, a criatura que revida. Um
 * trasgo bem tratado vira amigo, e o jardim aprende isso devagar, olhando.
 *
 * Não é uma `Creature`, e de propósito: não tem língua, linhagem nem amizade com elas, e
 * vinte sistemas que perguntam "quem é do jardim?" continuam com a mesma resposta.
 */
export type TrasgoDoing =
  | 'idle'
  | 'roam'
  | 'home'
  | 'sleep'
  | 'sneak'
  | 'haul'
  | 'eat'
  | 'chase'
  | 'strike'
  | 'laugh'
  | 'cower'
  | 'run'
  | 'held'
  | 'dizzy'
  | 'follow'
  | 'gift';

/** As manias, na ordem de `habits`. */
export const VICE = { steal: 0, hit: 1, nest: 2 } as const;
export const VICE_NAME = ['roubar', 'bater', 'levar ovo'] as const;

export interface Trasgo extends Gait {
  name: string;
  /** 0..1: pele, capa, olho, orelha, coragem, briga, esperteza, gula. */
  genes: number[];
  generation: number;
  age: number;
  lifespan: number;
  hunger: number;
  tired: number;
  bored: number;
  health: number;
  /** De você. */
  fear: number;
  trust: number;
  friend: boolean;
  habits: number[];
  doing: TrasgoDoing;
  /** Segundos fazendo isto. */
  clock: number;
  target: number;
  toX: number;
  toY: number;
  /** O que leva: uma fruta, ou um ovo. */
  load: number;
  /** A última que apanhou: a próxima é outra. */
  last: number;
  /** A última travessura, e há quantos segundos: é ela que o tapa ou o agrado ensina. */
  deed: number;
  since: number;
  thefts: number;
  blows: number;
  gifts: number;
}
export const Trasgo = defineComponent<Trasgo>('Trasgo');

/** A toca, no brejo. */
export interface Burrow {
  x: number;
  y: number;
  dug: boolean;
  /** O acaso deles: um gerador à parte, para não mudar a sorte de mais ninguém. */
  chance: number;
  /** Segundos até o próximo nascer, ou chegar; -1 = ninguém a caminho. */
  coming: number;
  /** Os genes de quem vem: vazio = um de fora. */
  parent: number[];
  generation: number;
  /** Frutas que já entraram na toca desde o último filhote. É do roubo que eles vivem. */
  larder: number;
  /** O ovo de criatura que está lá dentro; -1 = nenhum. */
  guest: number;
  /** Quantos já passaram por aqui. */
  ever: number;
}
export const BurrowResource = defineResource<Burrow>('Burrow');
export const createBurrow = (): Burrow => ({
  ...{ x: 0, y: 0, dug: false, chance: 0, coming: -1, parent: [], generation: 1 },
  ...{ larder: 0, guest: -1, ever: 0 },
});

/** O assunto "trasgo", na cabeça de uma criatura. */
export const TRASGO_THING = 220;
const THEM = subjects.thing(TRASGO_THING);

const NAMES = [
  ...['Rasgo', 'Bufo', 'Cisco', 'Grumo', 'Tosco', 'Ranço', 'Birra', 'Mofo', 'Zanga', 'Tramela'],
  ...['Pisco', 'Lodo', 'Teima', 'Farpa', 'Catimba', 'Sarna', 'Truco', 'Bagre', 'Encosto', 'Ruga'],
];
export const MOST_TRASGOS = 3;
/** Gente no jardim antes de o primeiro aparecer. */
const NEIGHBOURS = 4;
const FIRST_COMES = 25;
const NEXT_COMES = 420;
const HATCHES = 130;
/** Frutas roubadas que valem um filhote. */
const FEEDS_ONE = 6;

const SPEED: Readonly<Partial<Record<TrasgoDoing, number>>> = {
  ...{ roam: 19, home: 24, sneak: 27, haul: 31, chase: 44, run: 60, follow: 24, gift: 28 },
};
const GETS_HUNGRY = 1 / 150;
const GETS_BORED = 1 / 95;
const GETS_TIRED = 1 / 210;
const SMELLS_FRUIT = 420;
const PICKS_ON = 270;
const SMELLS_EGG = 520;
const GRAB = 12;
const REACH = 17;
/** Do braço no ar ao tapa. */
const SWING = 0.3;
const SEEN = 125;
const STAND_REACH = 62;
/** Quanto uma lição ainda pega: segundos depois da travessura. */
export const FRESH = 8;
const FRIENDLY = 0.72;
const ESTRANGED = 0.38;
/** O quanto o fogo o segura. */
const SCARED_OF_FIRE = 0.12;
const HEAD = 6;
const DEN = 26;
const EVERY = 4;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';
const far = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

export const trasgosOf = (world: World): number =>
  world.hasComponent(Trasgo) ? world.store(Trasgo).size : 0;

export function trasgoAt(world: World, x: number, y: number, reach: number): number {
  let found = -1;
  let nearest = reach;
  if (trasgosOf(world) === 0) return found;
  world.store(Trasgo).forEach((_one, id) => {
    const spot = world.store(Transform).get(id);
    const away = spot ? far(spot, { x, y }) : Infinity;
    if (away >= nearest) return;
    nearest = away;
    found = id;
  });
  return found;
}

// --- A TOCA E QUEM CHEGA -----------------------------------------------------------

/** Um canto seco do brejo, longe da beira do mundo. Uma vez na vida do jardim. */
function dig(world: World, burrow: Burrow): boolean {
  if (burrow.dug) return true;
  if (!world.hasResource(BiomeResource)) return false;
  const biomes = world.getResource(BiomeResource);
  const terrain = world.getResource(TerrainResource);
  const pieces = world.hasResource(SceneryResource) ? world.getResource(SceneryResource) : [];
  const rng = createRng((world.rng.seed ^ 0x7a5c0b0) >>> 0);
  const { width, height } = world.config;
  let best = -1;
  for (let tries = 0; tries < 700; tries++) {
    const x = rng.range(90, width - 90);
    const y = rng.range(90, height - 90);
    if (biomeAt(biomes, x, y) !== BIOME.wetland) continue;
    let room = 0;
    for (let turn = 0; turn < TAU; turn += 0.8) {
      const px = x + Math.cos(turn) * 22;
      const py = y + Math.sin(turn) * 22;
      if (!isWaterAt(terrain, px, py) && biomeAt(biomes, px, py) === BIOME.wetland) room += 1;
    }
    const crowd = pieces.reduce((near, one) => Math.min(near, far(one, { x, y })), 60);
    const score = isWaterAt(terrain, x, y) ? -1 : room + crowd / 20;
    if (score <= best) continue;
    best = score;
    burrow.x = x;
    burrow.y = y;
  }
  burrow.dug = best > 0;
  burrow.chance = rng.getState();
  return burrow.dug;
}

/** Os genes de quem vem: os do último, com um ou dois passos para o lado. */
function inherit(rng: Rng, parent: readonly number[]): number[] {
  const fresh = Array.from({ length: 8 }, () => rng.next());
  if (parent.length === 0) return fresh;
  return parent.map((gene, i) =>
    rng.chance(0.15) ? fresh[i]! : clamp01(gene + rng.range(-0.12, 0.12)),
  );
}

export function spawnTrasgo(
  world: World,
  x: number,
  y: number,
  options: { genes?: number[]; generation?: number; rng?: Rng } = {},
): number {
  const rng = options.rng ?? createRng((world.rng.seed ^ (world.tick * 2654435761)) >>> 0);
  const genes = options.genes ?? inherit(rng, []);
  const [, , , , nerve = 0.5, temper = 0.5, , greed = 0.5] = genes;
  const taken = new Set<string>();
  world.store(Trasgo).forEach((one) => taken.add(one.name));
  const names = NAMES.filter((name) => !taken.has(name));
  const id = world.createEntity();
  world.store(Transform).set(id, { x, y, prevX: x, prevY: y });
  world.store(Trasgo).set(id, {
    name: rng.pick(names),
    genes,
    generation: options.generation ?? 1,
    age: 0,
    lifespan: rng.range(1100, 1700),
    ...{ hunger: 0.35, tired: 0.1, bored: 0.3, health: 1 },
    ...{ fear: clamp01(0.35 - nerve * 0.3), trust: 0, friend: false },
    habits: [0.55 + greed * 0.4, 0.3 + temper * 0.6, 0.25 + greed * 0.3],
    ...{ doing: 'idle', clock: 0, target: -1, toX: x, toY: y, load: -1, last: -1 },
    ...{ deed: -1, since: 99, thefts: 0, blows: 0, gifts: 0 },
    ...{ stuck: 0, side: rng.chance(0.5) ? 1 : -1 },
  });
  return id;
}

/** Quem está a caminho, e quem acabou de chegar. */
function arrivals(world: World, burrow: Burrow, rng: Rng, dt: number): void {
  const living = trasgosOf(world);
  if (burrow.coming < 0) {
    if (living === 0) {
      const people = world.store(Creature).size;
      if (people < NEIGHBOURS) return;
      burrow.coming = burrow.ever === 0 ? FIRST_COMES : NEXT_COMES;
      if (burrow.ever === 0) burrow.parent = [];
    } else if (burrow.larder >= FEEDS_ONE && living < MOST_TRASGOS) {
      burrow.larder = 0;
      burrow.coming = HATCHES;
      world.store(Trasgo).forEach((one) => {
        burrow.parent = [...one.genes];
        burrow.generation = one.generation + 1;
      });
      chronicle(world, 'ovo-de-trasgo', 'Há um ovo escuro na toca dos trasgos');
    }
    return;
  }
  burrow.coming -= dt;
  if (burrow.coming > 0) return;
  burrow.coming = -1;
  if (living >= MOST_TRASGOS) return;
  const id = spawnTrasgo(world, burrow.x, burrow.y + 6, {
    genes: inherit(rng, burrow.parent),
    generation: burrow.generation,
    rng,
  });
  const { name } = world.store(Trasgo).get(id)!;
  // Quem veio de fora já veio crescido. Filhote é o que nasce aqui.
  if (burrow.parent.length === 0) world.store(Trasgo).get(id)!.age = 150;
  burrow.ever += 1;
  makeNoise(world, 'snicker', burrow.x, burrow.y);
  if (burrow.ever === 1) {
    moment(world, {
      kind: 'danger',
      title: `${name}, o trasgo`,
      text: 'Alguém já morava no brejo. Rouba fruta, bate, leva ovo. Um tapa na hora ensina; um agrado também.',
      who: -1,
    });
    chronicle(world, 'primeiro-trasgo', `${name}, um trasgo, saiu da toca no brejo`, true);
  } else {
    chronicle(world, `trasgo-${burrow.ever}`, `Mais um trasgo no brejo: ${name}`);
  }
}

// --- O SISTEMA ---------------------------------------------------------------------

const gone: number[] = [];
const crowd: number[] = [];

export const trasgoSystem: System = {
  name: 'trasgo',
  update(world, dt) {
    if (!world.hasResource(BurrowResource) || !world.hasComponent(Trasgo)) return;
    const burrow = world.getResource(BurrowResource);
    // Enquanto o brejo está na névoa, ninguém sabe que há alguém lá.
    if (world.hasResource(RegionsResource)) {
      if ((world.getResource(RegionsResource).lifted[BIOME.wetland] ?? 1) < 1) return;
    }
    if (!dig(world, burrow)) return;
    const rng = createRng(burrow.chance);
    arrivals(world, burrow, rng, dt);
    if (world.store(Trasgo).size > 0) {
      solids.rebuild(world);
      gone.length = 0;
      world.store(Trasgo).forEach((one, id) => {
        const spot = world.store(Transform).get(id);
        if (!spot) return;
        spot.prevX = spot.x;
        spot.prevY = spot.y;
        body(one, dt);
        weather(world, one, spot, dt);
        if (one.health <= 0 || one.age >= one.lifespan) {
          gone.push(id);
          return;
        }
        act(world, burrow, one, id, spot, rng, dt);
        carry(world, one, spot);
        if ((world.tick + id) % EVERY === 0) seen(world, one, id, spot, rng, dt * EVERY);
      });
      for (const id of gone) die(world, burrow, id);
    }
    raised(world, burrow);
    burrow.chance = rng.getState();
  },
};

function to(one: Trasgo, doing: TrasgoDoing, target = -1): void {
  one.doing = doing;
  one.clock = 0;
  one.target = target;
  one.stuck = 0;
}

function aim(world: World, one: Trasgo, x: number, y: number): void {
  one.toX = clamp(x, 8, world.config.width - 8);
  one.toY = clamp(y, 8, world.config.height - 8);
}

function body(one: Trasgo, dt: number): void {
  one.age += dt;
  one.clock += dt;
  one.since += dt;
  const asleep = one.doing === 'sleep';
  one.hunger = clamp01(one.hunger + GETS_HUNGRY * (asleep ? 0.4 : 1) * dt);
  one.bored = clamp01(one.bored + GETS_BORED * dt);
  one.tired = clamp01(one.tired + (asleep ? -0.045 : GETS_TIRED) * dt);
  one.fear = Math.max(0, one.fear - 0.004 * dt);
  if (one.hunger >= 1) one.health = clamp01(one.health - 0.006 * dt);
  else if (one.hunger < 0.6) one.health = clamp01(one.health + 0.012 * dt);
}

/** O céu também cai em cima dele. */
function weather(world: World, one: Trasgo, spot: { x: number; y: number }, dt: number): void {
  if (!world.hasResource(ForcesResource)) return;
  const { strikes, fires } = world.getResource(ForcesResource);
  for (const bolt of strikes) {
    if (bolt.age > 0 || far(bolt, spot) > 46) continue;
    one.health = clamp01(one.health - 0.6);
    one.fear = 1;
    bolted(world, one, spot, bolt);
  }
  for (const fire of fires) {
    if (far(fire, spot) > 40) continue;
    one.health = clamp01(one.health - 0.05 * dt);
    if (one.doing !== 'run') bolted(world, one, spot, fire);
  }
}

/** Corre daquilo, e larga o que levava. */
function bolted(
  world: World,
  one: Trasgo,
  spot: { x: number; y: number },
  from: { x: number; y: number },
): void {
  letGo(world, one);
  const angle = Math.atan2(spot.y - from.y, spot.x - from.x);
  to(one, 'run');
  aim(world, one, spot.x + Math.cos(angle) * 170, spot.y + Math.sin(angle) * 170);
}

function letGo(world: World, one: Trasgo): void {
  const item = one.load >= 0 ? world.store(Item).get(one.load) : undefined;
  if (item?.held && item.stack === HEAD) {
    item.held = false;
    item.stack = 0;
  }
  one.load = -1;
}

/** O que está na cabeça dele anda com ele; o ovo, ele vai rolando na frente. */
function carry(world: World, one: Trasgo, spot: { x: number; y: number }): void {
  if (one.load < 0) return;
  const at = world.store(Transform).get(one.load);
  const item = world.store(Item).get(one.load);
  const lifted = world.hasComponent(Carried) && world.store(Carried).has(one.load);
  const egg = world.store(Egg).has(one.load);
  // Você tirou da mão dele. Ou apodreceu, ou nasceu.
  if (!at || lifted || (item ? !item.held || item.stack !== HEAD : !egg)) {
    one.load = -1;
    if (one.doing === 'haul' || one.doing === 'gift') to(one, 'cower');
    return;
  }
  at.prevX = at.x;
  at.prevY = at.y;
  const angle = Math.atan2(one.toY - spot.y, one.toX - spot.x);
  at.x = item ? spot.x : spot.x + Math.cos(angle) * 11;
  at.y = item ? spot.y : spot.y + Math.sin(angle) * 11;
}

function did(one: Trasgo, vice: number): void {
  one.deed = vice;
  one.since = 0;
}

function act(
  world: World,
  burrow: Burrow,
  one: Trasgo,
  id: number,
  spot: { x: number; y: number },
  rng: Rng,
  dt: number,
): void {
  const walk = (x: number, y: number): number => {
    plod(world, spot, one, x, y, SPEED[one.doing] ?? 20, dt, true);
    return Math.hypot(spot.x - x, spot.y - y);
  };
  switch (one.doing) {
    case 'held':
      return;
    case 'dizzy':
      if (one.clock > 1.6) bolted(world, one, spot, { x: spot.x + rng.range(-1, 1), y: spot.y });
      return;
    case 'cower':
      if (one.clock > 0.9) {
        to(one, 'run');
        aim(world, one, burrow.x, burrow.y);
      }
      return;
    case 'run':
      if (walk(one.toX, one.toY) < 14 || one.clock > 4.5) to(one, 'home');
      return;
    case 'sleep':
      if (one.tired <= 0.02) to(one, 'idle');
      return;
    case 'laugh':
      if (one.clock > 1.5) to(one, 'idle');
      return;
    case 'eat':
      if (one.clock > 2.2) to(one, 'idle');
      return;
    case 'home':
      if (walk(burrow.x, burrow.y) < DEN || one.clock > 40) {
        to(one, one.tired > 0.5 ? 'sleep' : 'idle');
      }
      return;
    case 'roam':
      if (walk(one.toX, one.toY) < 12 || one.clock > 12 || one.stuck > 1.5) to(one, 'idle');
      return;
    case 'follow': {
      const player = world.hasResource(PlayerResource) ? world.getResource(PlayerResource) : null;
      if (!player?.present || one.clock > 14) return to(one, 'idle');
      if (Math.hypot(player.x - spot.x, player.y - spot.y) > 34) walk(player.x, player.y);
      return;
    }
    case 'sneak':
      return sneak(world, one, spot, walk);
    case 'haul':
      if (one.load < 0) return to(one, 'idle');
      aim(world, one, burrow.x, burrow.y);
      if (walk(burrow.x, burrow.y) < DEN || one.clock > 90) deliver(world, burrow, one, spot);
      return;
    case 'gift':
      return bring(world, one, spot, walk);
    case 'chase': {
      const prey = world.store(Creature).has(one.target)
        ? world.store(Transform).get(one.target)
        : undefined;
      const lifted = world.hasComponent(Carried) && world.store(Carried).has(one.target);
      if (!prey || lifted || one.clock > 9 || fireAt(world, prey.x, prey.y) > SCARED_OF_FIRE) {
        one.last = one.target;
        return to(one, 'idle');
      }
      if (walk(prey.x, prey.y) < REACH) to(one, 'strike', one.target);
      return;
    }
    case 'strike':
      if (one.clock >= SWING && one.clock - dt < SWING) strike(world, one, id, spot, rng);
      if (one.clock > 0.9 && one.doing === 'strike') to(one, 'laugh');
      return;
    default:
      if (one.clock > 0.8 + one.genes[5]! * 0.4) decide(world, burrow, one, spot, rng);
  }
}

/** O que fazer agora. A ordem é a do corpo: sono, barriga, e só depois a graça. */
function decide(
  world: World,
  burrow: Burrow,
  one: Trasgo,
  spot: { x: number; y: number },
  rng: Rng,
): void {
  if (one.tired > 0.8) return to(one, 'home');
  if (one.hunger > 0.42 + (one.friend ? 0.12 : 0) || rng.chance(one.habits[VICE.steal]! * 0.16)) {
    const fruit = nearestFruit(world, spot, one.friend);
    if (fruit >= 0) return to(one, 'sneak', fruit);
  }
  if (one.friend) {
    const someone = one.hunger < 0.6 && rng.chance(0.35) ? hungriest(world, spot) : -1;
    const fruit = someone >= 0 ? nearestFruit(world, spot, true) : -1;
    if (fruit >= 0) {
      one.last = someone;
      return to(one, 'gift', fruit);
    }
    const player = world.hasResource(PlayerResource) ? world.getResource(PlayerResource) : null;
    if (player?.present && rng.chance(0.4) && far(player, spot) < 320) return to(one, 'follow');
  } else {
    if (one.bored > 0.45 && rng.chance(one.habits[VICE.hit]! * (1 - one.trust * 0.7))) {
      const prey = victim(world, one, spot);
      if (prey >= 0) return to(one, 'chase', prey);
    }
    if (burrow.guest < 0 && rng.chance(one.habits[VICE.nest]! * 0.3)) {
      const egg = looseEgg(world, spot);
      if (egg >= 0) return to(one, 'sneak', egg);
    }
  }
  wander(world, burrow, one, spot, rng);
}

/** Passeia para o lado de onde tem gente: sozinho no brejo não acontece nada. */
function wander(
  world: World,
  burrow: Burrow,
  one: Trasgo,
  spot: { x: number; y: number },
  rng: Rng,
): void {
  to(one, 'roam');
  let x = spot.x + rng.range(-120, 120);
  let y = spot.y + rng.range(-120, 120);
  if (one.bored > 0.35 && rng.chance(0.65)) {
    let pick = -1;
    let seenOnes = 0;
    world.store(Creature).forEach((_tag, id) => {
      seenOnes += 1;
      if (rng.chance(1 / seenOnes)) pick = id;
    });
    const there = pick >= 0 ? world.store(Transform).get(pick) : undefined;
    if (there) {
      const angle = Math.atan2(there.y - spot.y, there.x - spot.x) + rng.range(-0.4, 0.4);
      const go = Math.min(190, far(there, spot));
      x = spot.x + Math.cos(angle) * go;
      y = spot.y + Math.sin(angle) * go;
    }
  } else if (far(spot, burrow) > 420) {
    x = burrow.x + rng.range(-60, 60);
    y = burrow.y + rng.range(-60, 60);
  }
  aim(world, one, x, y);
}

/** Da que está perto; e, se é amigo, só da que não é de ninguém. */
function nearestFruit(world: World, spot: { x: number; y: number }, polite: boolean): number {
  let best = -1;
  let nearest = SMELLS_FRUIT;
  world.store(Item).forEach((item, id) => {
    if (item.kind !== 'fruit' || item.toxic || item.held || item.hidden) return;
    // Da boca de uma criatura também: é o que ele acha mais engraçado.
    if (item.carriedBy >= 0 && polite) return;
    const at = world.store(Transform).get(id);
    if (!at) return;
    const away = far(at, spot);
    if (away >= nearest || fireAt(world, at.x, at.y) > SCARED_OF_FIRE) return;
    if (polite && peopleNear(world, at.x, at.y, 60) > 0) return;
    nearest = away;
    best = id;
  });
  return best;
}

function peopleNear(world: World, x: number, y: number, reach: number): number {
  if (!world.hasResource(CreatureIndexResource)) return 0;
  world.getResource(CreatureIndexResource).query(x, y, reach, crowd);
  return crowd.length;
}

/** A que está sozinha, e a menor. Nunca a mesma duas vezes seguidas. */
function victim(world: World, one: Trasgo, spot: { x: number; y: number }): number {
  let best = -1;
  let score = 0.12;
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    const bio = world.store(Bio).get(id);
    const needs = world.store(Needs).get(id);
    if (!at || !bio || !needs || id === one.last || needs.health < 0.4) return;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    const away = far(at, spot);
    if (away > PICKS_ON || inTheCage(world, id)) return;
    if (fireAt(world, at.x, at.y) > SCARED_OF_FIRE) return;
    const alone = 1 / Math.max(1, peopleNear(world, at.x, at.y, 70));
    const want = (1 - away / PICKS_ON) * (0.35 + alone * 0.65) * (isBaby(bio) ? 0.7 : 1);
    if (want <= score) return;
    score = want;
    best = id;
  });
  return best;
}

/** Um ovo que ninguém está olhando — e nunca o que o jardim não pode perder. */
function looseEgg(world: World, spot: { x: number; y: number }): number {
  if (world.store(Creature).size < NEIGHBOURS + 1) return -1;
  let best = -1;
  let nearest = SMELLS_EGG;
  world.store(Egg).forEach((egg, id) => {
    const at = world.store(Transform).get(id);
    if (!at || egg.duration - egg.time < 25 || egg.warmth > 0.05) return;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    const away = far(at, spot);
    if (away >= nearest || peopleNear(world, at.x, at.y, 55) > 0) return;
    if (fireAt(world, at.x, at.y) > SCARED_OF_FIRE) return;
    nearest = away;
    best = id;
  });
  return best;
}

function hungriest(world: World, spot: { x: number; y: number }): number {
  let best = -1;
  let worst = 0.42;
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    const hunger = world.store(Needs).get(id)?.hunger ?? 0;
    if (!at || hunger <= worst || far(at, spot) > 360) return;
    worst = hunger;
    best = id;
  });
  return best;
}

type Walk = (x: number, y: number) => number;

/** Na ponta do pé, até pôr a mão. */
function sneak(world: World, one: Trasgo, spot: { x: number; y: number }, walk: Walk): void {
  const at = world.store(Transform).get(one.target);
  const item = world.store(Item).get(one.target);
  const egg = world.store(Egg).get(one.target);
  // Os números são reaproveitados: o que era fruta pode ser outra coisa agora.
  const still = item ? item.kind === 'fruit' && !item.held : !!egg;
  if (!at || !still || one.clock > 45 || one.stuck > 3) return to(one, 'idle');
  aim(world, one, at.x, at.y);
  if (walk(at.x, at.y) > GRAB) return;
  const { target } = one;
  if (egg) {
    one.load = target;
    did(one, VICE.nest);
    to(one, 'haul', target);
    makeNoise(world, 'snicker', spot.x, spot.y);
    return chronicleTheft(world, one, target);
  }
  const owner = item!.carriedBy;
  item!.carriedBy = -1;
  item!.held = true;
  item!.stack = HEAD;
  item!.vx = 0;
  item!.vy = 0;
  one.load = target;
  const watched = peopleNear(world, spot.x, spot.y, 90) > 0;
  if (owner >= 0 || watched) {
    did(one, VICE.steal);
    one.thefts += 1;
    robbed(world, one, spot, owner);
  }
  to(one, 'haul', target);
}

function chronicleTheft(world: World, one: Trasgo, egg: number): void {
  chronicle(world, `ovo-levado-${egg}`, `${one.name} está levando o ovo de ${nameOf(world, egg)}`);
  moment(world, {
    kind: 'danger',
    title: `${one.name} pegou um ovo`,
    text: `É o de ${nameOf(world, egg)}. Tire da mão dele, ou ela vai nascer na toca.`,
    who: egg,
  });
}

/** Quem ficou sem, e quem viu. */
function robbed(world: World, one: Trasgo, spot: { x: number; y: number }, owner: number): void {
  makeNoise(world, 'snicker', spot.x, spot.y, 0.6);
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    if (!at || far(at, spot) > 90) return;
    const mine = id === owner;
    world
      .store(Memory)
      .get(id)
      ?.record(THEM, -0.7, mine ? 0.35 : 0.08);
    const emotions = world.store(Emotions).get(id);
    if (emotions) emotions.anger = clamp01(emotions.anger + (mine ? 0.5 : 0.12));
  });
  if (owner < 0) return;
  world
    .store(Memory)
    .get(owner)
    ?.addEpisode({
      text: `${one.name} tirou a comida da minha mão`,
      valence: -0.7,
      intensity: 0.6,
      emotion: 'raiva',
      tick: world.tick,
      ...{ x: spot.x, y: spot.y, actor: one.name },
    });
}

/** Chegou em casa com o que trouxe. */
function deliver(world: World, burrow: Burrow, one: Trasgo, spot: { x: number; y: number }): void {
  const { load } = one;
  one.load = -1;
  if (world.store(Egg).has(load)) {
    burrow.guest = load;
    one.bored = 0;
    chronicle(world, `ovo-na-toca-${load}`, `O ovo de ${nameOf(world, load)} ficou na toca`);
    return to(one, 'laugh');
  }
  const item = world.store(Item).get(load);
  if (item) {
    // Come metade do que traz. O resto é despensa, e a despensa é que faz filhote.
    world.destroyEntity(load);
    burrow.larder += 1;
    one.hunger = clamp01(one.hunger - 0.5);
    makeNoise(world, 'gulp', spot.x, spot.y, 0.5);
  }
  to(one, 'eat');
}

/** O amigo pega uma fruta que é de ninguém e leva a quem está com fome. */
function bring(world: World, one: Trasgo, spot: { x: number; y: number }, walk: Walk): void {
  if (one.load < 0) {
    const at = world.store(Transform).get(one.target);
    const item = world.store(Item).get(one.target);
    if (!at || item?.kind !== 'fruit' || item.held || one.clock > 40) return to(one, 'idle');
    aim(world, one, at.x, at.y);
    if (walk(at.x, at.y) > GRAB) return;
    Object.assign(item, { held: true, stack: HEAD, vx: 0, vy: 0, carriedBy: -1 });
    one.load = one.target;
    return;
  }
  const friend = world.store(Creature).has(one.last)
    ? world.store(Transform).get(one.last)
    : undefined;
  if (!friend || one.clock > 90) {
    letGo(world, one);
    return to(one, 'idle');
  }
  aim(world, one, friend.x, friend.y);
  if (walk(friend.x, friend.y) > REACH + 6) return;
  letGo(world, one);
  one.gifts += 1;
  one.bored = 0;
  makeNoise(world, 'giggle', spot.x, spot.y, 0.5);
  const memory = world.store(Memory).get(one.last);
  memory?.record(THEM, 0.9, 0.4);
  memory?.addEpisode({
    text: `${one.name} me trouxe uma fruta`,
    valence: 0.8,
    intensity: 0.7,
    emotion: 'surpresa',
    tick: world.tick,
    ...{ x: spot.x, y: spot.y, actor: one.name },
  });
  chronicle(
    world,
    'trasgo-presente',
    `${one.name} levou uma fruta para ${nameOf(world, one.last)}: o primeiro presente de um trasgo`,
    true,
  );
  to(one, 'laugh');
}

/** O tapa dele. */
function strike(
  world: World,
  one: Trasgo,
  id: number,
  spot: { x: number; y: number },
  rng: Rng,
): void {
  const prey = one.target;
  const at = world.store(Transform).get(prey);
  const needs = world.store(Needs).get(prey);
  const emotions = world.store(Emotions).get(prey);
  const mind = world.store(Mind).get(prey);
  if (!world.store(Creature).has(prey) || !at || !needs || !emotions || !mind) return;
  if (far(at, spot) > REACH * 1.9) return;
  const traits = world.store(Personality).get(prey);
  did(one, VICE.hit);
  one.last = prey;
  one.blows += 1;
  one.bored = Math.max(0, one.bored - 0.7);
  makeNoise(world, 'slap', at.x, at.y, 0.7);
  makeNoise(world, 'yelp', at.x, at.y, 0.6);
  // Machuca, e não mata: ele quer rir, não quer ficar sem ninguém.
  const force = 0.06 + one.genes[5]! * 0.07;
  needs.health = Math.max(Math.min(needs.health, 0.3), needs.health - force);
  emotions.pain = clamp01(emotions.pain + 0.3);
  emotions.happiness = clamp01(emotions.happiness - 0.15);
  emotions.trauma = clamp01(emotions.trauma + 0.02);
  dropCarried(world, prey);
  shove(world, at, spot);
  const memory = world.store(Memory).get(prey);
  memory?.record(THEM, -1, 0.3);
  memory?.record(subjects.place(at.x, at.y), -0.6, 0.2);
  // A briga ensina os dois. Quem tem coragem devolve, e ele guarda isso.
  const nerve = (traits?.bravery ?? 0.5) * 0.7 + (traits?.aggression ?? 0.3) * 0.5;
  const back = nerve > 0.62 && !isBaby(world.store(Bio).get(prey)!);
  memory?.addEpisode({
    text: back ? `${one.name} me bateu, e eu bati de volta` : `${one.name} me bateu`,
    valence: back ? -0.2 : -0.8,
    intensity: 0.75,
    emotion: back ? 'raiva' : 'medo',
    tick: world.tick,
    ...{ x: at.x, y: at.y, actor: one.name },
  });
  if (rng.chance(0.24)) infect(world, prey, GERM.fever);
  witness(world, spot, prey);
  if (!back && defended(world, one, spot, prey)) return;
  if (back) {
    emotions.anger = clamp01(emotions.anger + 0.4);
    one.health = clamp01(one.health - 0.12);
    one.habits[VICE.hit] = clamp01(one.habits[VICE.hit]! * 0.86);
    makeNoise(world, 'slap', spot.x, spot.y, 0.5);
    makeNoise(world, 'grunt', spot.x, spot.y);
    chronicle(world, `revidou-${prey}`, `${nameOf(world, prey)} bateu de volta em ${one.name}`);
    to(one, 'cower');
    return;
  }
  emotions.fear = Math.max(emotions.fear, 0.8);
  runFrom(world, prey, mind, at, spot, 140);
  chronicle(world, `trasgo-bateu-${id}`, `${one.name} bateu em ${nameOf(world, prey)}`);
}

/**
 * A AMIGA QUE NÃO CORRE.
 *
 * Quem gosta da vítima e está perto se põe na frente. Não é a mais forte: é a que gosta.
 */
function defended(
  world: World,
  one: Trasgo,
  spot: { x: number; y: number },
  prey: number,
): boolean {
  let hero = -1;
  let best = 0.55;
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    const bio = world.store(Bio).get(id);
    const mind = world.store(Mind).get(id);
    if (id === prey || !at || !bio || !mind || isBaby(bio) || mind.intent === 'sleep') return;
    const away = far(at, spot);
    if (away > 130 || (world.store(Needs).get(id)?.health ?? 0) < 0.35) return;
    if (inTheCage(world, id) || (world.hasComponent(Carried) && world.store(Carried).has(id)))
      return;
    const loves = likes(world, id, prey);
    if (loves < 0.3) return;
    const nerve = world.store(Personality).get(id)?.bravery ?? 0.5;
    const score = loves * 0.6 + nerve * 0.6 - away / 400;
    if (score <= best) return;
    best = score;
    hero = id;
  });
  if (hero < 0) return false;
  const behavior = world.store(Behavior).get(hero);
  const mind = world.store(Mind).get(hero)!;
  const at = world.store(Transform).get(prey)!;
  if (behavior) Object.assign(behavior, { pose: POSE.brave, elapsed: 0, duration: 2.4 });
  Object.assign(mind, { intent: 'socialize', targetEntity: -1, commitment: 1.6, pause: 0 });
  mind.targetX = at.x;
  mind.targetY = at.y;
  const [brave, saved] = [nameOf(world, hero), nameOf(world, prey)];
  world.store(Memory).get(prey)?.record(subjects.creature(hero), 1, 0.5);
  world
    .store(Memory)
    .get(prey)
    ?.addEpisode({
      text: `${one.name} me bateu, e ${brave} se pôs na frente`,
      valence: 0.5,
      intensity: 0.9,
      emotion: 'alívio',
      tick: world.tick,
      ...{ x: at.x, y: at.y, actor: brave },
    });
  world
    .store(Memory)
    .get(hero)
    ?.addEpisode({
      text: `Botei ${one.name} para correr de perto de ${saved}`,
      valence: 0.6,
      intensity: 0.7,
      emotion: 'orgulho',
      tick: world.tick,
      ...{ x: at.x, y: at.y, actor: saved },
    });
  one.habits[VICE.hit] = clamp01(one.habits[VICE.hit]! * 0.92);
  makeNoise(world, 'huff', spot.x, spot.y);
  makeNoise(world, 'grunt', spot.x, spot.y);
  chronicle(world, `defendeu-${hero}`, `${brave} defendeu ${saved} de ${one.name}`);
  to(one, 'cower');
  return true;
}

function shove(world: World, at: { x: number; y: number }, from: { x: number; y: number }): void {
  const angle = Math.atan2(at.y - from.y, at.x - from.x);
  const x = clamp(at.x + Math.cos(angle) * 10, 4, world.config.width - 4);
  const y = clamp(at.y + Math.sin(angle) * 10, 4, world.config.height - 4);
  if (solids.blocked(world.getResource(TerrainResource), x, y)) return;
  at.x = x;
  at.y = y;
}

function witness(world: World, spot: { x: number; y: number }, victimId: number): void {
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    if (id === victimId || !at || far(at, spot) > SEEN) return;
    world.store(Memory).get(id)?.record(THEM, -0.8, 0.12);
  });
}

// --- O QUE ELAS FAZEM QUANDO O VEEM -------------------------------------------------

const brave: number[] = [];

/** A opinião é de cada uma, e vem do que cada uma viveu. */
function seen(
  world: World,
  one: Trasgo,
  id: number,
  spot: { x: number; y: number },
  rng: Rng,
  dt: number,
): void {
  brave.length = 0;
  const quiet = one.doing === 'sleep' || one.doing === 'held' || one.doing === 'dizzy';
  world.store(Creature).forEach((_tag, who) => {
    const at = world.store(Transform).get(who);
    const emotions = world.store(Emotions).get(who);
    const mind = world.store(Mind).get(who);
    const memory = world.store(Memory).get(who);
    if (!at || !emotions || !mind || !memory || mind.intent === 'sleep') return;
    if (world.hasComponent(Carried) && world.store(Carried).has(who)) return;
    const away = far(at, spot);
    if (away > SEEN) return;
    const opinion = memory.valenceOf(THEM);
    const near = 1 - away / SEEN;
    if (memory.familiarityOf(THEM) === 0) {
      memory.record(THEM, -0.1, 0.1);
      memory.addEpisode({
        text: 'Vi um bicho de orelha comprida que não é uma de nós',
        valence: -0.1,
        intensity: 0.45,
        emotion: 'espanto',
        tick: world.tick,
        ...{ x: spot.x, y: spot.y, actor: one.name },
      });
    }
    // Um amigo que passa e não faz nada: é assim, devagar, que a má fama acaba.
    if (one.friend) memory.record(THEM, 0.6, 0.012 * dt);
    if (quiet || opinion > 0.12) return;
    const nerve = world.store(Personality).get(who)?.bravery ?? 0.5;
    const dislike = clamp01(0.25 - opinion);
    if (emotions.fear < 0.72) {
      emotions.fear = clamp01(emotions.fear + near * dislike * (1.25 - nerve) * 0.9 * dt);
    }
    mind.attention = Math.max(mind.attention, 0.6);
    if (inTheCage(world, who) || opinion > -0.08) return;
    const behavior = world.store(Behavior).get(who);
    if (behavior && nerve > 0.6 && away < STAND_REACH && one.doing !== 'run') {
      if (behavior.pose === POSE.none && rng.chance((nerve - 0.45) * dt)) {
        behavior.pose = POSE.brave;
        behavior.elapsed = 0;
        behavior.duration = 2.2;
      }
      if (behavior.pose === POSE.brave) {
        brave.push(who);
        return;
      }
    }
    if (away < 74 && emotions.fear > 0.3 && (mind.intent !== 'flee' || mind.commitment < 0.4)) {
      runFrom(world, who, mind, at, spot, 120);
    }
  });
  // Duas que não correm já são gente demais para ele.
  if (brave.length < 2 || one.doing === 'cower' || one.doing === 'run') return;
  letGo(world, one);
  one.habits[VICE.hit] = clamp01(one.habits[VICE.hit]! * 0.9);
  makeNoise(world, 'grunt', spot.x, spot.y);
  to(one, 'cower');
  const names = brave.slice(0, 3).map((who) => nameOf(world, who));
  chronicle(
    world,
    `botaram-para-correr-${id}`,
    `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]} botaram ${one.name} para correr`,
  );
  for (const who of brave) {
    const emotions = world.store(Emotions).get(who)!;
    emotions.fear = clamp01(emotions.fear - 0.4);
    emotions.happiness = clamp01(emotions.happiness + 0.2);
    for (const other of brave) {
      if (other !== who) world.store(Memory).get(who)?.record(subjects.creature(other), 1, 0.25);
    }
  }
}

// --- A SUA MÃO ----------------------------------------------------------------------

/** O tapa ou o agrado cai sobre o que ele ACABOU de fazer. Fora disso, é só tapa ou agrado. */
function lesson(one: Trasgo, good: boolean): string | null {
  if (one.deed < 0 || one.since > FRESH) return null;
  const wits = one.genes[6]!;
  const was = one.habits[one.deed]!;
  one.habits[one.deed] = good
    ? clamp01(was + 0.2 * (1 - was))
    : clamp01(was * (0.72 - wits * 0.3) - 0.03);
  const name = VICE_NAME[one.deed]!;
  one.since = 99;
  return name;
}

export interface SlapReply {
  /** A mania que o tapa corrigiu, ou nada. */
  lesson: string | null;
}

export function slapTrasgo(world: World, id: number, x: number, y: number): SlapReply | null {
  const one = world.store(Trasgo).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot) return null;
  makeNoise(world, 'slap', spot.x, spot.y);
  makeNoise(world, 'grunt', spot.x, spot.y);
  const taught = lesson(one, false);
  const nerve = one.genes[4]!;
  // Um tapa por um motivo custa pouco. Um tapa por nada, ele não perdoa.
  one.trust = clamp01(one.trust - (taught ? 0.03 : 0.14));
  one.fear = clamp01(one.fear + (taught ? 0.14 : 0.26) * (1.3 - nerve));
  one.health = Math.max(Math.min(one.health, 0.1), one.health - 0.05);
  letGo(world, one);
  estranged(one);
  bolted(world, one, spot, { x: x - (spot.x === x ? 1 : 0), y });
  return { lesson: taught };
}

export type TrasgoReply = 'liked' | 'wary' | 'refused' | 'friend' | 'full';

/** Um agrado. De quem o assusta ele não aceita. */
export function petTrasgo(world: World, id: number): TrasgoReply {
  const one = world.store(Trasgo).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot || one.doing === 'held') return 'refused';
  if (one.fear > one.trust + 0.25) {
    bolted(world, one, spot, { x: spot.x + 1, y: spot.y });
    return 'refused';
  }
  lesson(one, true);
  one.trust = clamp01(one.trust + 0.05);
  one.fear = clamp01(one.fear - 0.05);
  one.bored = clamp01(one.bored - 0.12);
  if (one.doing !== 'haul' && one.doing !== 'gift') to(one, 'laugh');
  return befriend(world, one, id) ? 'friend' : one.trust > 0.3 ? 'liked' : 'wary';
}

/** Comida na mão: o caminho mais curto até qualquer bicho. */
export function feedTrasgo(world: World, id: number): TrasgoReply {
  const one = world.store(Trasgo).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot || one.doing === 'held') return 'refused';
  if (one.hunger < 0.12) return 'full';
  lesson(one, true);
  one.trust = clamp01(one.trust + 0.06 + one.hunger * 0.12);
  one.fear = clamp01(one.fear - 0.1);
  one.hunger = clamp01(one.hunger - 0.45);
  makeNoise(world, 'gulp', spot.x, spot.y, 0.6);
  letGo(world, one);
  to(one, 'eat');
  return befriend(world, one, id) ? 'friend' : 'liked';
}

function befriend(world: World, one: Trasgo, id: number): boolean {
  if (one.friend || one.trust < FRIENDLY) return false;
  one.friend = true;
  one.habits[VICE.hit] = Math.min(one.habits[VICE.hit]!, 0.08);
  one.habits[VICE.nest] = Math.min(one.habits[VICE.nest]!, 0.04);
  moment(world, {
    kind: 'discovery',
    title: `${one.name} virou seu amigo`,
    text: 'Um trasgo manso: não bate, não leva ovo, e às vezes traz fruta. As outras ainda vão demorar a acreditar.',
    who: -1,
  });
  chronicle(world, `amigo-trasgo-${id}`, `${one.name}, um trasgo, virou seu amigo`, true);
  return true;
}

function estranged(one: Trasgo): void {
  if (!one.friend || one.trust > ESTRANGED) return;
  one.friend = false;
  one.habits[VICE.hit] = 0.5;
}

/** Quanto ele aguenta na sua mão antes de morder. */
const patience = (one: Trasgo): number => (one.friend ? Infinity : 2.5 + one.trust * 8);

export function grabTrasgo(world: World, id: number): boolean {
  const one = world.hasComponent(Trasgo) ? world.store(Trasgo).get(id) : undefined;
  if (!one) return false;
  letGo(world, one);
  to(one, 'held');
  makeNoise(world, 'grunt', ...pointOf(world, id));
  return true;
}

const pointOf = (world: World, id: number): [number, number] => {
  const spot = world.store(Transform).get(id);
  return [spot?.x ?? 0, spot?.y ?? 0];
};

/** Segue a sua mão. Devolve `false` quando ele se cansou e mordeu. */
export function moveTrasgo(world: World, id: number, x: number, y: number): boolean {
  const one = world.store(Trasgo).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot || one.doing !== 'held') return false;
  spot.prevX = spot.x = clamp(x, 8, world.config.width - 8);
  spot.prevY = spot.y = clamp(y, 8, world.config.height - 8);
  if (one.clock < patience(one)) return true;
  makeNoise(world, 'bite', spot.x, spot.y);
  dropTrasgo(world, id);
  return false;
}

export function dropTrasgo(world: World, id: number): void {
  const one = world.store(Trasgo).get(id);
  if (!one || one.doing !== 'held') return;
  one.trust = clamp01(one.trust - (one.friend ? 0 : 0.04));
  one.fear = clamp01(one.fear + (one.friend ? 0 : 0.08));
  to(one, one.friend ? 'laugh' : 'dizzy');
}

/** O jardim guardado não guarda ninguém no ar. */
export function letGoOfTrasgos(world: World): void {
  if (!world.hasComponent(Trasgo)) return;
  world.store(Trasgo).forEach((one) => {
    if (one.doing === 'held') to(one, 'dizzy');
  });
}

/** O rugido também é com ele. */
export function startleTrasgos(world: World, x: number, y: number, reach: number): void {
  if (!world.hasComponent(Trasgo)) return;
  world.store(Trasgo).forEach((one, id) => {
    const spot = world.store(Transform).get(id);
    if (!spot || far(spot, { x, y }) > reach || one.doing === 'held') return;
    one.fear = clamp01(one.fear + 0.2 * (1.2 - one.genes[4]!));
    lesson(one, false);
    bolted(world, one, spot, { x, y });
  });
}

// --- O FIM, E O QUE FICA --------------------------------------------------------------

function die(world: World, burrow: Burrow, id: number): void {
  const one = world.store(Trasgo).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot) return;
  letGo(world, one);
  makeNoise(world, 'pluck', spot.x, spot.y);
  burrow.parent = [...one.genes];
  burrow.generation = one.generation + 1;
  if (world.store(Trasgo).size <= 1) burrow.coming = HATCHES;
  chronicle(
    world,
    `trasgo-fim-${burrow.ever}`,
    one.friend
      ? `${one.name}, o trasgo que era seu amigo, virou um monte de folhas`
      : `${one.name}, o trasgo, virou um monte de folhas. Na toca ficou um ovo`,
  );
  world.destroyEntity(id);
}

/** Quem nasce na toca cresce achando que trasgo é gente. */
function raised(world: World, burrow: Burrow): void {
  const { guest } = burrow;
  if (guest < 0 || world.store(Egg).has(guest)) {
    const at = guest >= 0 ? world.store(Transform).get(guest) : undefined;
    // Você foi buscar.
    if (at && far(at, burrow) > DEN * 2) burrow.guest = -1;
    return;
  }
  burrow.guest = -1;
  if (!world.store(Creature).has(guest)) return;
  const name = nameOf(world, guest);
  const memory = world.store(Memory).get(guest);
  memory?.record(THEM, 1, 0.8);
  memory?.addEpisode({
    text: 'Nasci na toca dos trasgos. O primeiro rosto que vi tinha orelha comprida',
    valence: 0.7,
    intensity: 0.95,
    emotion: 'espanto',
    tick: world.tick,
    ...{ x: burrow.x, y: burrow.y },
  });
  moment(world, {
    kind: 'birth',
    title: `${name} nasceu na toca`,
    text: 'Criada entre trasgos, ela não tem medo deles. É a única.',
    who: guest,
  });
  chronicle(
    world,
    'nasceu-na-toca',
    `${name} nasceu na toca dos trasgos, e não tem medo deles`,
    true,
  );
}

// --- PARA QUEM MOSTRA -------------------------------------------------------------------

export interface TrasgoView {
  id: number;
  name: string;
  genes: readonly number[];
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  doing: TrasgoDoing;
  clock: number;
  friend: boolean;
  loaded: boolean;
  /** 0..1 da vida: filhote é menor. */
  grown: number;
}

export function readTrasgos(world: World): TrasgoView[] {
  const views: TrasgoView[] = [];
  if (!world.hasComponent(Trasgo)) return views;
  world.store(Trasgo).forEach((one, id) => {
    const at = world.store(Transform).get(id);
    if (!at) return;
    views.push({
      ...{ id, name: one.name, genes: one.genes, doing: one.doing, clock: one.clock },
      ...{ x: at.x, y: at.y, prevX: at.prevX, prevY: at.prevY, friend: one.friend },
      loaded: one.load >= 0 && world.store(Item).has(one.load),
      grown: clamp01(0.62 + (one.age / 140) * 0.38),
    });
  });
  return views;
}

export const burrowOf = (world: World): { x: number; y: number; egg: boolean } | null => {
  if (!world.hasResource(BurrowResource)) return null;
  const { x, y, dug, ever, coming } = world.getResource(BurrowResource);
  return dug && (ever > 0 || coming >= 0) ? { x, y, egg: coming >= 0 && ever > 0 } : null;
};

export interface TrasgoCard {
  id: number;
  name: string;
  genes: readonly number[];
  generation: number;
  /** 0..1. */
  age: number;
  hunger: number;
  health: number;
  trust: number;
  fear: number;
  friend: boolean;
  habits: readonly number[];
  /** O que está fazendo, dito. */
  text: string;
  /** A travessura que ainda dá tempo de corrigir. */
  fresh: string | null;
  thefts: number;
  blows: number;
  gifts: number;
}

const DOING_TEXT: Readonly<Record<TrasgoDoing, string>> = {
  idle: 'coça a orelha',
  roam: 'anda à toa, procurando encrenca',
  home: 'volta para a toca',
  sleep: 'ronca na toca',
  sneak: 'vai na ponta do pé',
  haul: 'leva para a toca o que não é dele',
  eat: 'come de boca aberta',
  chase: 'corre atrás de alguém',
  strike: 'levanta a mão',
  laugh: 'ri sozinho',
  cower: 'se encolhe',
  run: 'foge',
  held: 'esperneia na sua mão',
  dizzy: 'está tonto',
  follow: 'segue a sua mão',
  gift: 'leva uma fruta para alguém',
};

export function readTrasgo(world: World, id: number): TrasgoCard | null {
  const one = world.hasComponent(Trasgo) ? world.store(Trasgo).get(id) : undefined;
  if (!one) return null;
  return {
    ...{ id, name: one.name, genes: one.genes, generation: one.generation },
    ...{ hunger: one.hunger, health: one.health, trust: one.trust, fear: one.fear },
    ...{ friend: one.friend, thefts: one.thefts, blows: one.blows, gifts: one.gifts },
    age: one.age / one.lifespan,
    habits: [...one.habits],
    text: DOING_TEXT[one.doing],
    fresh: one.deed >= 0 && one.since <= FRESH ? VICE_NAME[one.deed]! : null,
  };
}
