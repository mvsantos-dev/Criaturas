import {
  MEANING,
  POSE,
  POWER,
  POWER_COUNT,
  TOOL_COUNT,
  clamp,
  clamp01,
  subjects,
  type PowerId,
} from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import {
  Attributes,
  Behavior,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import {
  BEAM_REACH,
  CLOUD_REACH,
  FIRE_REACH,
  ForcesResource,
  GUST_REACH,
  TerrainResource,
  isWaterAt,
  type Forces,
} from '@world';
import { chillOf } from './climate';
import { chronicle } from './chronicle';
import { tongueOf } from './systems/tongueSystem';

/**
 * O QUE ELAS PENSAM DE VOCÊ — a parte que não é amor.
 *
 * Amor já existia: é a lembrança boa que elas têm da sua mão. Isto é outra coisa.
 * Quem vê a água cair de um céu limpo porque alguém quis não passa a gostar desse
 * alguém — passa a OLHAR PARA CIMA. As duas coisas andam soltas, e é a mistura que
 * faz o temperamento de um povo: dá para ser amado sem ser temido, e dá para ser
 * obedecido por gente que treme.
 *
 * E o espanto gasta. A primeira chuva derruba queixos; a décima é água. Não há
 * mana aqui: o que se esgota é a novidade, e a única maneira de voltar a ser
 * milagre é deixar o tempo passar.
 */
export interface Faith {
  /** 0..1 — o quanto ela se espanta com você. */
  awe: number;
  /** Quantas vezes viu cada poder. */
  seen: number[];
  /** Segundos até a mesma coisa contar como outra vez. */
  quiet: number[];
  /** Segundos até a bênção pegar de novo. */
  blessed: number;
}
export const Faith = defineComponent<Faith>('Faith');

export function faithOf(world: World, id: number): Faith {
  const store = world.store(Faith);
  let faith = store.get(id);
  if (!faith) {
    faith = {
      awe: 0,
      seen: new Array<number>(POWER_COUNT).fill(0),
      quiet: new Array<number>(POWER_COUNT).fill(0),
      blessed: 0,
    };
    store.set(id, faith);
  }
  return faith;
}

/** O espanto, sem criar nada: quem nunca viu um milagre não tem ficha. */
export const aweOf = (world: World, id: number): number =>
  world.hasComponent(Faith) ? (world.store(Faith).get(id)?.awe ?? 0) : 0;

/** De quão longe se repara num milagre. */
const WITNESS_REACH = 230;
/**
 * Quanto espanta uma coisa nunca vista. Cinco milagres DIFERENTES fazem uma devota;
 * o mesmo cinco vezes, não: quem só sabe fazer chover é o tempo, não é alguém.
 */
const WONDER = 0.16;
/** Quão depressa a novidade gasta. */
const WEARS = 0.75;
/** A mesma chuva não é duas chuvas. */
const SAME_MIRACLE = 40;
/** Em quantos segundos, sem ver nada, o espanto cai a um terço. */
const FORGETS = 1100;

/** Como cada uma se lembra: o que viu, e a primeira vez que o jardim viu. */
const TOLD: Record<PowerId, { me: string; garden: string }> = {
  [POWER.rain]: {
    me: 'Você fez chover de um céu limpo',
    garden: 'viu você chamar a chuva pela primeira vez',
  },
  [POWER.sun]: {
    me: 'Você abriu o céu e veio um calor bom',
    garden: 'viu a luz descer onde você apontou',
  },
  [POWER.bolt]: {
    me: 'Você jogou o fogo do céu',
    garden: 'viu o céu cair no chão, e soube que foi você',
  },
  [POWER.wind]: { me: 'O vento veio da sua mão', garden: 'sentiu o vento sair da sua mão' },
  [POWER.life]: {
    me: 'Nasceu mato onde a sua mão passou',
    garden: 'viu flor nascer debaixo da sua mão',
  },
  [POWER.water]: { me: 'Você abriu um lago no chão', garden: 'viu a terra se abrir em água' },
  [POWER.land]: { me: 'Você fez chão em cima da água', garden: 'viu o lago virar chão' },
  [POWER.bless]: {
    me: 'Você me tocou e parou de doer',
    garden: 'foi curada pela sua mão',
  },
  [POWER.sky]: { me: 'Você virou o céu do avesso', garden: 'viu o dia virar noite de repente' },
  [POWER.voice]: { me: 'Uma voz falou comigo lá de cima', garden: 'ouviu a sua voz' },
};

const SAYS: Partial<Record<PowerId, readonly number[]>> = {
  [POWER.rain]: [MEANING.player, MEANING.rain],
  [POWER.bolt]: [MEANING.player, MEANING.thunder],
  [POWER.sun]: [MEANING.player, MEANING.good],
  [POWER.life]: [MEANING.look, MEANING.food],
  [POWER.water]: [MEANING.look, MEANING.water],
  [POWER.bless]: [MEANING.player, MEANING.good],
};

/**
 * ELA VIU. Devolve o quanto aquilo ainda era novo para ela (0 = já nem reparou).
 *
 * `delight` é o quanto foi bom para ELA, de -1 a 1 — a mesma chuva é uma bênção
 * para quem tem sede e um desaforo para quem está com frio.
 */
export function witness(world: World, id: number, power: PowerId, delight: number): number {
  const mind = world.store(Mind).get(id);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  if (!mind || !emotions || !memory) return 0;
  const faith = faithOf(world, id);
  const which = power - TOOL_COUNT;
  if ((faith.quiet[which] ?? 0) > 0) return 0;
  // Quem dorme não vê milagre nenhum. O trovão, esse acorda.
  if (mind.intent === 'sleep' && power !== POWER.bolt && power !== POWER.bless) return 0;
  faith.quiet[which] = SAME_MIRACLE;
  const novelty = 1 / (1 + (faith.seen[which] ?? 0) * WEARS);
  faith.seen[which] = (faith.seen[which] ?? 0) + 1;

  const before = faith.awe;
  faith.awe = clamp01(faith.awe + WONDER * novelty * (1 - faith.awe * 0.5));
  emotions.curiosity = clamp01(emotions.curiosity + 0.3 * novelty);
  memory.record(subjects.player(), delight, 0.08 + 0.22 * novelty);
  mind.attention = Math.max(mind.attention, 1.5 + 2 * novelty);

  if (novelty > 0.5) {
    // Para tudo e olha para cima.
    mind.surprise = Math.max(mind.surprise, 1.4 * novelty);
    if (delight > -0.2) {
      const behavior = world.store(Behavior).get(id);
      if (behavior && behavior.pose === POSE.none) {
        behavior.pose = POSE.lookUp;
        behavior.elapsed = 0;
        behavior.duration = 2.4;
      }
      mind.pause = Math.max(mind.pause ?? 0, 1.6);
    }
    const spot = world.store(Transform).get(id);
    memory.addEpisode({
      text: TOLD[power].me,
      valence: delight,
      intensity: 0.45 + 0.5 * novelty,
      emotion: delight < -0.2 ? 'pavor' : 'espanto',
      tick: world.tick,
      x: spot?.x ?? 0,
      y: spot?.y ?? 0,
      actor: 'você',
    });
    chronicle(world, `milagre-${power}`, `${nameOf(world, id)} ${TOLD[power].garden}`, true);
    // E conta para as outras, com as palavras que tem.
    const says = SAYS[power];
    if (says && world.rng.chance(0.55)) {
      const tongue = tongueOf(world, id);
      tongue.reply = says[0]!;
      if (says[1] !== undefined) tongue.also = says[1];
      tongue.next = world.rng.range(0.8, 2.6);
    }
  }
  if (before < DEVOUT && faith.awe >= DEVOUT) {
    chronicle(
      world,
      'devota',
      `${nameOf(world, id)} parou de olhar para o chão quando você passa: agora olha para cima`,
      true,
    );
  }
  return novelty;
}

/** A partir daqui ela é devota: obedece de olhos fechados e deixa coisas para você. */
export const DEVOUT = 0.6;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

/** Todo mundo que está perto viu. Quem foi TOCADO pela coisa sente diferente. */
export function behold(
  world: World,
  power: PowerId,
  x: number,
  y: number,
  delight: number | ((id: number, distance: number) => number),
  reach = WITNESS_REACH,
): number {
  if (!world.hasComponent(Creature)) return 0;
  const transforms = world.store(Transform);
  let count = 0;
  world.store(Creature).forEach((_tag, id) => {
    const spot = transforms.get(id);
    if (!spot) return;
    const distance = Math.hypot(spot.x - x, spot.y - y);
    if (distance > reach) return;
    const felt = typeof delight === 'number' ? delight : delight(id, distance);
    if (witness(world, id, power, felt) > 0) count += 1;
  });
  return count;
}

// ---------------------------------------------------------------------------
// O que cada força faz num corpo
// ---------------------------------------------------------------------------

const WASHES = 0.09;
const QUENCHES = 0.045;
const WARMS = 0.02;
/** A rajada leva um corpo médio a tantos pixels por segundo. */
const PUSH = 95;
const SCORCH = 18;
/** O raio pega em cheio quem está a esta distância. */
const DIRECT_HIT = 20;
const THUNDER_REACH = 260;

export const wonderSystem: System = {
  name: 'wonder',
  update(world, dt) {
    if (!world.hasResource(ForcesResource)) return;
    forget(world, dt);
    const forces = world.getResource(ForcesResource);
    const stirring =
      forces.clouds.length +
      forces.beams.length +
      forces.gusts.length +
      forces.fires.length +
      forces.strikes.length;
    if (stirring === 0) return;
    const transforms = world.store(Transform);
    world.store(Creature).forEach((_tag, id) => {
      const spot = transforms.get(id);
      if (spot) feel(world, id, spot, forces, dt);
    });
  },
};

function forget(world: World, dt: number): void {
  world.store(Faith).forEach((faith) => {
    faith.awe = Math.max(0, faith.awe - (faith.awe * dt) / FORGETS);
    faith.blessed = Math.max(0, faith.blessed - dt);
    for (let i = 0; i < faith.quiet.length; i++) {
      if (faith.quiet[i]! > 0) faith.quiet[i] = Math.max(0, faith.quiet[i]! - dt);
    }
  });
}

function feel(world: World, id: number, spot: Transform, forces: Forces, dt: number): void {
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  if (!needs || !emotions || !mind) return;
  const traits = world.store(Personality).get(id);
  const brave = traits?.bravery ?? 0.5;
  const playful = traits?.playfulness ?? 0.5;
  const away = (x: number, y: number): number => Math.hypot(spot.x - x, spot.y - y);

  for (const cloud of forces.clouds) {
    const distance = away(cloud.x, cloud.y);
    if (cloud.body < 0.5 || distance > WITNESS_REACH) continue;
    const chill = chillOf(world, id);
    const wanted = needs.thirst * 0.9 + needs.dirt * 0.4 + playful * 0.4 - 0.25;
    witness(world, id, POWER.rain, clamp(chill < -0.1 ? -0.4 : wanted, -0.5, 1));
    if (distance > CLOUD_REACH) continue;
    needs.dirt = clamp01(needs.dirt - WASHES * dt);
    needs.thirst = clamp01(needs.thirst - QUENCHES * dt);
    if (chill < -0.1) emotions.happiness = clamp01(emotions.happiness - 0.02 * dt);
    else emotions.happiness = clamp01(emotions.happiness + playful * 0.02 * dt);
    if (chill > 0.1) emotions.stress = clamp01(emotions.stress - 0.05 * dt);
  }

  for (const beam of forces.beams) {
    const distance = away(beam.x, beam.y);
    if (beam.body < 0.4 || distance > WITNESS_REACH) continue;
    const chill = chillOf(world, id);
    witness(world, id, POWER.sun, chill > 0.15 ? -0.35 : chill < -0.1 ? 0.95 : 0.5);
    if (distance > BEAM_REACH) continue;
    if (chill > 0.15) {
      needs.thirst = clamp01(needs.thirst + 0.02 * dt);
      continue;
    }
    needs.energy = clamp01(needs.energy + WARMS * 0.6 * dt);
    needs.health = clamp01(needs.health + WARMS * 0.5 * dt);
    emotions.happiness = clamp01(emotions.happiness + WARMS * dt);
    emotions.stress = clamp01(emotions.stress - 0.04 * dt);
    emotions.sleepiness = clamp01(emotions.sleepiness - 0.03 * dt);
  }

  for (const gust of forces.gusts) {
    const distance = away(gust.x, gust.y);
    if (distance > GUST_REACH) continue;
    witness(world, id, POWER.wind, playful * 0.8 - 0.25 - (1 - brave) * 0.2);
    // Os pequenos voam mais.
    const size = world.store(Attributes).get(id)?.size ?? 10;
    const push = (PUSH * 10 * (1 - (distance / GUST_REACH) * 0.6) * dt) / Math.max(6, size);
    const x = clamp(spot.x + gust.dx * push, 4, world.config.width - 4);
    const y = clamp(spot.y + gust.dy * push, 4, world.config.height - 4);
    if (!isWaterAt(world.getResource(TerrainResource), x, y)) {
      spot.x = x;
      spot.y = y;
    }
    needs.play = clamp01(needs.play - playful * 0.3 * dt);
    emotions.happiness = clamp01(emotions.happiness + (playful - 0.45) * 0.25 * dt);
    if (brave < 0.4) emotions.fear = clamp01(emotions.fear + 0.25 * dt);
  }

  let worst: { x: number; y: number } | null = null;
  let worstAway = FIRE_REACH;
  for (const fire of forces.fires) {
    const distance = away(fire.x, fire.y);
    if (distance > worstAway) continue;
    worst = fire;
    worstAway = distance;
  }
  if (worst) {
    emotions.fear = clamp01(emotions.fear + (1.35 - brave) * 0.5 * dt);
    if (worstAway < SCORCH) {
      emotions.pain = clamp01(emotions.pain + 0.35 * dt);
      needs.health = clamp01(needs.health - 0.05 * dt);
    }
    runFrom(world, id, mind, spot, worst);
  }

  for (const bolt of forces.strikes) {
    // Só no instante em que cai; depois disso é clarão na retina.
    if (bolt.age > 0) continue;
    const distance = away(bolt.x, bolt.y);
    if (distance > THUNDER_REACH) continue;
    const near = 1 - distance / THUNDER_REACH;
    if (distance < DIRECT_HIT) struck(world, id);
    else {
      witness(world, id, POWER.bolt, -0.15 - near * 0.45);
      emotions.fear = clamp01(emotions.fear + near * (1.3 - brave) * 0.6);
      emotions.stress = clamp01(emotions.stress + near * 0.25);
      mind.surprise = Math.max(mind.surprise, 1.2 + near);
    }
    if (near > 0.45) runFrom(world, id, mind, spot, bolt);
  }
}

/** Larga tudo e corre para longe daquilo. */
export function runFrom(
  world: World,
  id: number,
  mind: Mind,
  spot: { x: number; y: number },
  danger: { x: number; y: number },
  far = 130,
): void {
  const dx = spot.x - danger.x;
  const dy = spot.y - danger.y;
  const length = Math.hypot(dx, dy) || 1;
  mind.intent = 'flee';
  mind.targetX = clamp(spot.x + (dx / length) * far, 6, world.config.width - 6);
  mind.targetY = clamp(spot.y + (dy / length) * far, 6, world.config.height - 6);
  mind.targetEntity = -1;
  mind.commitment = 1.4;
  mind.pause = 0;
  world.store(Memory).get(id)?.record(subjects.place(danger.x, danger.y), -0.6, 0.12);
}

/** Um raio em cima dela. Não mata: nada aqui mata de uma vez. Mas ela não esquece. */
function struck(world: World, id: number): void {
  const needs = world.store(Needs).get(id)!;
  const emotions = world.store(Emotions).get(id)!;
  const memory = world.store(Memory).get(id);
  const behavior = world.store(Behavior).get(id);
  const spot = world.store(Transform).get(id);
  needs.health = clamp01(Math.max(Math.min(needs.health, 0.08), needs.health - 0.25));
  emotions.pain = clamp01(emotions.pain + 0.75);
  emotions.fear = 1;
  emotions.trauma = clamp01(emotions.trauma + 0.35);
  emotions.trust = clamp01(emotions.trust - 0.35);
  faithOf(world, id).awe = clamp01(faithOf(world, id).awe + 0.3);
  memory?.record(subjects.player(), -1, 0.8);
  memory?.addEpisode({
    text: 'O céu caiu em cima de mim, e foi você',
    valence: -1,
    intensity: 1,
    emotion: 'pavor',
    tick: world.tick,
    x: spot?.x ?? 0,
    y: spot?.y ?? 0,
    actor: 'você',
  });
  if (behavior) {
    behavior.pose = POSE.hurt;
    behavior.elapsed = 0;
    behavior.duration = 3.5;
  }
  chronicle(world, `raio-${id}`, `Um raio seu acertou ${nameOf(world, id)}, que sobreviveu`);
}
