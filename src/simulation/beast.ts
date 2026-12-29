import { RARE, MEANING, POSE, TAU, clamp, clamp01, subjects } from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import {
  Behavior,
  Bio,
  Bond,
  Carried,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import { ForcesResource, TerrainResource, isWaterAt, makeNoise } from '@world';
import { isBaby } from './age';
import { rarityOf } from './rarity';
import { inTheCage, isCaptive } from './captivity';
import { chronicle } from './chronicle';
import { dreadCard, terrify } from './dread';
import { fireAt } from './machines';
import { faithOf, runFrom } from './faith';
import { comeThank } from './pleas';
import { dropCarried } from './routines';
import { solids } from './solids';
import { utter } from './systems/tongueSystem';

/**
 * A FERA.
 *
 * O outro lado do mundo de *Creatures* era o Grendel: uma coisa que morava no mesmo
 * jardim e da qual todo mundo tinha medo. Um jardim em que nada persegue ninguém não
 * tem coragem dentro, porque não há com o que ser corajosa.
 *
 * Aqui ela não mora: você a SOLTA. Sai de uma poça escura, ronda, escolhe alguém e vai
 * atrás. Obedece às mesmas regras de todo mundo — pedra e água param os pés dela, e é
 * por isso que uma roda de pedras, que ontem era uma prisão, hoje é uma casa.
 *
 * Ela tem medo de três coisas: do sol na cara, da sua mão, e de muita gente junta que
 * resolveu não correr. As três existem no jogo. Uma só depende delas.
 */
export type BeastMood = 'rising' | 'prowling' | 'chasing' | 'biting' | 'cowed' | 'sinking';

export interface Beast {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  mood: BeastMood;
  /** Segundos neste humor, e de vida. */
  clock: number;
  age: number;
  prey: number;
  /** A última que mordeu: a próxima é outra. */
  last: number;
  bites: number;
  /** 0..1 — quanto já levou. */
  hurt: number;
  /** Para onde vai quando não persegue ninguém, ou de onde corre. */
  toX: number;
  toY: number;
  stuck: number;
  /** Por que lado contorna o que a para. */
  side: number;
}

export interface Lair {
  beast: Beast | null;
  /** Quantas já soltou. */
  loosed: number;
}
export const LairResource = defineResource<Lair>('Lair');
export const createLair = (): Lair => ({ beast: null, loosed: 0 });

/** Ela existe porque alguém a pôs ali; um jardim montado num teste pode não ter toca. */
export const beastOf = (world: World): Beast | null =>
  world.hasResource(LairResource) ? world.getResource(LairResource).beast : null;

const RISES = 1.3;
const SINKS = 1.2;
const STAYS = 85;
const FULL = 4;
const PROWL = 24;
const CHASE = 55;
const RUNS = 74;
/** De quão longe ela escolhe, e desiste. */
const SMELLS = 270;
/** A luz de uma fogueira, onde a presa está, a partir da qual ela não vem. */
const SCARED_OF_FIRE = 0.12;
const LOSES = 330;
const JAWS = 16;
/** Do bote à mordida, e da mordida ao próximo olhar. */
const SNAP = 0.28;
const CHEWS = 2.3;
/** De quão longe elas a veem. */
const SEEN = 215;
const TOO_NEAR = 120;
/** Quantas têm de ficar juntas, e a que distância, para ela é que correr. */
const TOGETHER = 3;
const STAND_REACH = 78;
const SUNBURN = 62;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

export type LooseReply = 'loosed' | 'busy' | 'water';

export function looseBeast(world: World, x: number, y: number): LooseReply {
  if (!world.hasResource(LairResource)) return 'busy';
  const lair = world.getResource(LairResource);
  if (lair.beast) return 'busy';
  if (isWaterAt(world.getResource(TerrainResource), x, y)) return 'water';
  lair.loosed += 1;
  lair.beast = {
    x,
    y,
    prevX: x,
    prevY: y,
    mood: 'rising',
    clock: 0,
    age: 0,
    prey: -1,
    last: -1,
    bites: 0,
    hurt: 0,
    toX: x,
    toY: y,
    stuck: 0,
    side: world.rng.chance(0.5) ? 1 : -1,
  };
  makeNoise(world, 'rise', x, y);
  chronicle(world, 'primeira-fera', 'Você soltou uma fera no jardim', true);
  // Quem viu de onde ela saiu sabe de quem é a culpa.
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    if (!spot || Math.hypot(spot.x - x, spot.y - y) > SEEN) return;
    terrify(world, id, 0.1);
    const memory = world.store(Memory).get(id);
    memory?.record(subjects.player(), -0.6, 0.12);
    memory?.addEpisode({
      text: 'Uma coisa escura saiu do chão, debaixo da sua mão',
      valence: -0.9,
      intensity: 0.8,
      emotion: 'pavor',
      tick: world.tick,
      x,
      y,
      actor: 'você',
    });
  });
  return 'loosed';
}

function to(beast: Beast, mood: BeastMood): void {
  beast.mood = mood;
  beast.clock = 0;
  beast.stuck = 0;
}

/** Alguma coisa a machucou, vinda dali. Devolve se foi a gota d'água. */
function wound(world: World, beast: Beast, amount: number, x: number, y: number): boolean {
  if (beast.mood === 'sinking') return false;
  beast.hurt = clamp01(beast.hurt + amount);
  const dx = beast.x - x;
  const dy = beast.y - y;
  const length = Math.hypot(dx, dy) || 1;
  beast.toX = clamp(beast.x + (dx / length) * 160, 8, world.config.width - 8);
  beast.toY = clamp(beast.y + (dy / length) * 160, 8, world.config.height - 8);
  beast.prey = -1;
  if (beast.hurt >= 1) {
    to(beast, 'sinking');
    makeNoise(world, 'burn', beast.x, beast.y);
    return true;
  }
  if (beast.mood !== 'cowed') to(beast, 'cowed');
  return false;
}

/** A sua mão nela. Três tapas e ela volta para o chão. */
export function slapBeast(world: World, x: number, y: number): 'hurt' | 'gone' | null {
  const beast = beastOf(world);
  if (!beast || beast.mood === 'sinking') return null;
  makeNoise(world, 'slap', beast.x, beast.y);
  makeNoise(world, 'growl', beast.x, beast.y, 0.6);
  if (!wound(world, beast, 0.34, x, y)) return 'hurt';
  saved(world, beast, 'Você bateu na fera até ela sumir');
  return 'gone';
}

/** Mandar embora não é vencer. Ninguém agradece. */
export function dismissBeast(world: World): boolean {
  const beast = beastOf(world);
  if (!beast || beast.mood === 'sinking') return false;
  to(beast, 'sinking');
  makeNoise(world, 'growl', beast.x, beast.y, 0.4);
  return true;
}

/** Foi você quem acabou com ela. Quem estava correndo viu. */
function saved(world: World, beast: Beast, text: string): void {
  let bitten = -1;
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    const emotions = world.store(Emotions).get(id);
    if (!spot || !emotions) return;
    if (Math.hypot(spot.x - beast.x, spot.y - beast.y) > SEEN * 1.3) return;
    emotions.fear = clamp01(emotions.fear - 0.35);
    emotions.trust = clamp01(emotions.trust + 0.1);
    const dread = dreadCard(world, id);
    dread.level = clamp01(dread.level - 0.22);
    const faith = faithOf(world, id);
    faith.awe = clamp01(faith.awe + 0.16);
    const memory = world.store(Memory).get(id);
    memory?.record(subjects.player(), 0.9, 0.25);
    memory?.addEpisode({
      text,
      valence: 0.9,
      intensity: 0.9,
      emotion: 'alívio',
      tick: world.tick,
      x: beast.x,
      y: beast.y,
      actor: 'você',
    });
    if (id === beast.last) bitten = id;
    const behavior = world.store(Behavior).get(id);
    if (behavior && behavior.pose === POSE.none && world.rng.chance(0.6)) {
      behavior.pose = POSE.cheer;
      behavior.elapsed = 0;
      behavior.duration = 1.6;
    }
  });
  if (bitten >= 0) comeThank(world, bitten);
  chronicle(world, 'fera-vencida', 'Você espantou a fera, e o jardim viu', true);
}

export const beastSystem: System = {
  name: 'beast',
  update(world, dt) {
    if (!world.hasResource(LairResource)) return;
    const lair = world.getResource(LairResource);
    const beast = lair.beast;
    if (!beast) return;
    beast.prevX = beast.x;
    beast.prevY = beast.y;
    beast.clock += dt;
    beast.age += dt;
    if (beast.mood === 'rising') {
      if (beast.clock > RISES) {
        to(beast, 'prowling');
        makeNoise(world, 'growl', beast.x, beast.y);
      }
      return;
    }
    if (beast.mood === 'sinking') {
      if (beast.clock > SINKS) lair.beast = null;
      return;
    }
    solids.rebuild(world);
    burnt(world, beast, dt);
    if (beast.age > STAYS || beast.bites >= FULL) {
      to(beast, 'sinking');
      return;
    }
    live(world, beast, dt);
    fright(world, beast, dt);
  },
};

/** O que o céu faz com ela. */
function burnt(world: World, beast: Beast, dt: number): void {
  if (!world.hasResource(ForcesResource)) return;
  const forces = world.getResource(ForcesResource);
  for (const beam of forces.beams) {
    if (beam.body < 0.4) continue;
    if (Math.hypot(beam.x - beast.x, beam.y - beast.y) > SUNBURN) continue;
    if (beast.mood !== 'cowed') makeNoise(world, 'burn', beast.x, beast.y, 0.7);
    if (wound(world, beast, 0.42 * dt, beam.x, beam.y)) {
      saved(world, beast, 'O seu sol queimou a fera, e ela sumiu');
      return;
    }
  }
  for (const bolt of forces.strikes) {
    if (bolt.age > 0 || Math.hypot(bolt.x - beast.x, bolt.y - beast.y) > 46) continue;
    if (wound(world, beast, 1, bolt.x, bolt.y)) saved(world, beast, 'O seu raio partiu a fera');
    return;
  }
  for (const fire of forces.fires) {
    if (Math.hypot(fire.x - beast.x, fire.y - beast.y) > 48) continue;
    wound(world, beast, 0.1 * dt, fire.x, fire.y);
  }
}

function live(world: World, beast: Beast, dt: number): void {
  const { rng } = world;
  switch (beast.mood) {
    case 'prowling': {
      if (beast.clock > 0.6) {
        const prey = choose(world, beast);
        if (prey >= 0) {
          beast.prey = prey;
          to(beast, 'chasing');
          makeNoise(world, 'growl', beast.x, beast.y);
          return;
        }
      }
      if (Math.hypot(beast.toX - beast.x, beast.toY - beast.y) < 12 || beast.stuck > 1) {
        const angle = rng.range(0, TAU);
        beast.toX = clamp(beast.x + Math.cos(angle) * 130, 8, world.config.width - 8);
        beast.toY = clamp(beast.y + Math.sin(angle) * 130, 8, world.config.height - 8);
        beast.stuck = 0;
      }
      go(world, beast, beast.toX, beast.toY, PROWL, dt);
      return;
    }
    case 'chasing': {
      const spot = world.store(Creature).has(beast.prey)
        ? world.store(Transform).get(beast.prey)
        : undefined;
      // No seu colo ninguém a alcança.
      const lifted = world.hasComponent(Carried) && world.store(Carried).has(beast.prey);
      const away = spot ? Math.hypot(spot.x - beast.x, spot.y - beast.y) : Infinity;
      // E do fogo ela tem medo desde antes de haver jardim.
      const lit = spot ? fireAt(world, spot.x, spot.y) > SCARED_OF_FIRE : false;
      if (!spot || lifted || lit || away > LOSES || beast.clock > 16) {
        beast.last = beast.prey;
        beast.prey = -1;
        to(beast, 'prowling');
        return;
      }
      if (away < JAWS) {
        to(beast, 'biting');
        return;
      }
      go(world, beast, spot.x, spot.y, CHASE, dt);
      if (Math.floor(beast.clock / 3.2) !== Math.floor((beast.clock - dt) / 3.2)) {
        makeNoise(world, 'growl', beast.x, beast.y, 0.6);
      }
      return;
    }
    case 'biting':
      if (beast.clock >= SNAP && beast.clock - dt < SNAP) bite(world, beast);
      if (beast.clock > CHEWS) to(beast, 'prowling');
      return;
    case 'cowed':
      go(world, beast, beast.toX, beast.toY, RUNS, dt);
      if (beast.clock > 3.4) to(beast, 'prowling');
      return;
    default:
      return;
  }
}

/** A mais perto — e, das que estão perto, a mais fácil. */
function choose(world: World, beast: Beast): number {
  let best = -1;
  let score = 0;
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    const needs = world.store(Needs).get(id);
    const bio = world.store(Bio).get(id);
    if (!spot || !needs || !bio) return;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    const away = Math.hypot(spot.x - beast.x, spot.y - beast.y);
    if (away > SMELLS) return;
    // A de sombra passa por ela como se não estivesse ali.
    if (rarityOf(world, id) === RARE.shadow) return;
    if (fireAt(world, spot.x, spot.y) > SCARED_OF_FIRE) return;
    let want = 1 - away / SMELLS;
    if (id === beast.last) want *= 0.25;
    if (isBaby(bio)) want *= 1.15;
    want *= 1 + (1 - needs.health) * 0.4;
    // Ela ronda a cerca, mas sabe que aquilo é pedra.
    if (isCaptive(world, id)) want *= 0.55;
    if (want > score) {
      score = want;
      best = id;
    }
  });
  return best;
}

function go(world: World, beast: Beast, x: number, y: number, speed: number, dt: number): void {
  const terrain = world.getResource(TerrainResource);
  let angle = Math.atan2(y - beast.y, x - beast.x);
  // Barrada, contorna: a mesma teimosia de lado que as criaturas têm.
  if (beast.stuck > 0.2) angle += beast.side * Math.min(1.9, 0.9 + beast.stuck * 0.5);
  const step = speed * dt;
  const nx = clamp(beast.x + Math.cos(angle) * step, 4, world.config.width - 4);
  const ny = clamp(beast.y + Math.sin(angle) * step, 4, world.config.height - 4);
  const free = (px: number, py: number): boolean => !solids.blocked(terrain, px, py);
  if (free(nx, ny) || !free(beast.x, beast.y)) {
    beast.x = nx;
    beast.y = ny;
    beast.stuck = Math.max(0, beast.stuck - dt * 0.7);
    return;
  }
  if (free(nx, beast.y)) beast.x = nx;
  else if (free(beast.x, ny)) beast.y = ny;
  beast.stuck += dt;
  if (beast.stuck > 3.5) {
    beast.side = -beast.side;
    beast.stuck = 0.3;
  }
}

function bite(world: World, beast: Beast): void {
  const id = beast.prey;
  const spot = world.store(Transform).get(id);
  const emotions = world.store(Emotions).get(id);
  const needs = world.store(Needs).get(id);
  const mind = world.store(Mind).get(id);
  makeNoise(world, 'bite', beast.x, beast.y);
  // Uma pedra no caminho, ou a sua mão: a boca fecha no ar.
  if (!spot || !emotions || !needs || !mind) return;
  if (Math.hypot(spot.x - beast.x, spot.y - beast.y) > JAWS * 1.8) return;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
  beast.bites += 1;
  beast.last = id;
  // Uma mordida não mata quem estava inteira. Quem já estava por um fio...
  const spare = needs.health > 0.18 ? 0.05 : 0;
  needs.health = Math.max(spare, needs.health - 0.26);
  emotions.pain = clamp01(emotions.pain + 0.5);
  emotions.fear = 1;
  emotions.trauma = clamp01(emotions.trauma + 0.12);
  emotions.happiness = clamp01(emotions.happiness - 0.3);
  mind.surprise = 2;
  mind.commitment = 0;
  dropCarried(world, id);
  const angle = Math.atan2(spot.y - beast.y, spot.x - beast.x);
  const x = clamp(spot.x + Math.cos(angle) * 14, 4, world.config.width - 4);
  const y = clamp(spot.y + Math.sin(angle) * 14, 4, world.config.height - 4);
  if (!solids.blocked(world.getResource(TerrainResource), x, y)) {
    spot.x = x;
    spot.y = y;
  }
  const memory = world.store(Memory).get(id);
  memory?.record(subjects.place(spot.x, spot.y), -1, 0.6);
  memory?.addEpisode({
    text: 'A fera me mordeu',
    valence: -1,
    intensity: 1,
    emotion: 'pavor',
    tick: world.tick,
    x: spot.x,
    y: spot.y,
    actor: 'a fera',
  });
  makeNoise(world, 'yelp', spot.x, spot.y);
  chronicle(world, `mordida-${id}`, `A fera pegou ${nameOf(world, id)}`);
}

const standing: number[] = [];

/** Ver a fera. Quase todas correm; e às vezes algumas não. */
function fright(world: World, beast: Beast, dt: number): void {
  const transforms = world.store(Transform);
  const { rng } = world;
  standing.length = 0;
  world.store(Creature).forEach((_tag, id) => {
    const spot = transforms.get(id);
    const emotions = world.store(Emotions).get(id);
    const mind = world.store(Mind).get(id);
    const behavior = world.store(Behavior).get(id);
    if (!spot || !emotions || !mind || !behavior) return;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    const away = Math.hypot(spot.x - beast.x, spot.y - beast.y);
    if (away > SEEN || (mind.intent === 'sleep' && away > 70)) return;
    const near = 1 - away / SEEN;
    let brave = world.store(Personality).get(id)?.bravery ?? 0.5;
    // Pela amiga se faz o que não se faz por si.
    const bond = world.hasComponent(Bond) ? world.store(Bond).get(id) : undefined;
    if (bond && bond.friend === beast.prey && bond.friend >= 0) brave += bond.friendship * 0.35;
    // E a coragem pega: quem vê alguém parada de peito aberto também para.
    if (away < STAND_REACH && isBrave(behavior)) standing.push(id);
    emotions.fear = clamp01(emotions.fear + (0.25 + near * 0.9) * (1.35 - brave) * dt);
    mind.attention = Math.max(mind.attention, 1);
    if (inTheCage(world, id)) return;
    if (behavior.pose === POSE.faint || behavior.pose === POSE.hurt) return;

    const defends = brave > 0.74 && away < STAND_REACH && beast.mood !== 'cowed';
    if (defends && !isBrave(behavior) && rng.chance((brave - 0.6) * 1.6 * dt)) {
      behavior.pose = POSE.brave;
      behavior.elapsed = 0;
      behavior.duration = 2.6;
      utter(world, id, [MEANING.danger], { tone: 'shout' });
      return;
    }
    if (isBrave(behavior)) return;
    if (behavior.pose !== POSE.none) behavior.pose = POSE.none;
    if (away < TOO_NEAR || beast.prey === id) {
      if (mind.intent !== 'flee' || mind.commitment < 0.5) {
        runFrom(world, id, mind, spot, beast, 150);
      }
    } else if (rng.chance(0.12 * dt)) {
      utter(world, id, [MEANING.danger], { tone: 'shout' });
    }
  });
  if (standing.length < TOGETHER || beast.mood === 'cowed') return;
  // MUITA GENTE JUNTA QUE RESOLVEU NÃO CORRER.
  let x = 0;
  let y = 0;
  for (const id of standing) {
    const spot = transforms.get(id)!;
    x += spot.x / standing.length;
    y += spot.y / standing.length;
  }
  makeNoise(world, 'growl', beast.x, beast.y, 0.7);
  if (!wound(world, beast, 0.36, x, y)) return;
  const names = standing.slice(0, 3).map((id) => nameOf(world, id));
  chronicle(
    world,
    `enfrentaram-${world.getResource(LairResource).loosed}`,
    `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]} enfrentaram a fera, e ela é que correu`,
    true,
  );
  for (const id of standing) {
    const emotions = world.store(Emotions).get(id)!;
    emotions.fear = clamp01(emotions.fear - 0.5);
    emotions.happiness = clamp01(emotions.happiness + 0.4);
    for (const other of standing) {
      if (other !== id) world.store(Memory).get(id)?.record(subjects.creature(other), 1, 0.5);
    }
  }
}

const isBrave = (behavior: Behavior): boolean => behavior.pose === POSE.brave;
