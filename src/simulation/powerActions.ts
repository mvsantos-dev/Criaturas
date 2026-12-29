import {
  MEANING,
  POSE,
  POWER,
  POWER_COUNT,
  TAU,
  WORD_COUNT,
  clamp,
  clamp01,
  subjects,
  tileColOf,
  tileRowOf,
  understand,
} from '@core';
import { Transform, type World } from '@engine';
import {
  Behavior,
  Creature,
  Egg,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Words,
} from '@creatures';
import {
  BiomeResource,
  Plant,
  PropsResource,
  SceneryResource,
  TerrainResource,
  glimmer,
  isWaterAt,
  makePiece,
  maxPlants,
  reshape,
  spawnPlant,
  sproutProp,
  strike,
  swayPropsNear,
  pieceAtTile,
  tileOnLand,
  treeVariantFor,
  turnSky,
  type Reshaped,
  type StruckKind,
} from '@world';
import { chronicle } from './chronicle';
import { formsFor } from './dictionary';
import { DEVOUT, Faith, behold, faithOf, witness } from './faith';
import { comeThank } from './pleas';
import { ORDER, issueOrder, reluctance, type OrderReply, type Reluctance } from './orders';
import { warmEgg } from './systems/eggSystem';
import { tongueOf } from './systems/tongueSystem';
import { judge } from './training';

/**
 * O QUE CADA PODER FAZ NO MUNDO, do lado de quem o usa.
 *
 * As forças que DURAM — nuvem, facho, fogo, rajada — são do mundo, e quem as sente
 * é o `wonderSystem`. Aqui ficam as que acontecem de uma vez: brotar, cavar,
 * curar, virar o céu, falar.
 */

// ---------------------------------------------------------------------------
// Vida
// ---------------------------------------------------------------------------

/** Quanto uma passada da mão adianta de uma muda. */
const LIFE_GROWS = 0.07;
/** Entre árvores tem de caber alguém. */
const TREE_ROOM = 58;
const TREES_HERE = 5;

/** Faz brotar em volta. Devolve quantas coisas nasceram. */
export function bringLife(world: World, x: number, y: number, radius: number): number {
  const { rng, config } = world;
  const terrain = world.getResource(TerrainResource);
  const biomes = world.hasResource(BiomeResource) ? world.getResource(BiomeResource) : null;
  const props = world.getResource(PropsResource);
  const scenery = world.getResource(SceneryResource);
  let born = 0;
  const spot = (): [number, number] => {
    const angle = rng.range(0, TAU);
    const far = Math.sqrt(rng.next()) * radius;
    return [
      clamp(x + Math.cos(angle) * far, 6, config.width - 6),
      clamp(y + Math.sin(angle) * far, 6, config.height - 6),
    ];
  };
  for (let i = 0; i < 3; i++) {
    const [px, py] = spot();
    if (!isWaterAt(terrain, px, py) && sproutProp(props, biomes, px, py, rng)) born += 1;
  }
  if (rng.chance(0.3) && world.store(Plant).size < maxPlants(config)) {
    const [px, py] = spot();
    if (!isWaterAt(terrain, px, py)) {
      spawnPlant(world, px, py);
      born += 1;
    }
  }
  let nearby = 0;
  let crowded = false;
  for (const piece of scenery) {
    const away = Math.hypot(piece.x - x, piece.y - y);
    if (away < TREE_ROOM) crowded = true;
    if (away < TREE_ROOM * 2.4 && piece.kind === 'tree') nearby += 1;
    if (away < radius + 14 && piece.growth < 1) {
      piece.growth = Math.min(1, piece.growth + LIFE_GROWS);
      born += 1;
    }
  }
  if (!crowded && nearby < TREES_HERE && rng.chance(0.16) && sproutTree(world, x, y)) born += 1;
  swayPropsNear(props, x, y, radius);
  if (born > 0) {
    behold(world, POWER.life, x, y, (id) => 0.45 + hungerOf(world, id) * 0.5);
  }
  return born;
}

const hungerOf = (world: World, id: number): number => world.store(Needs).get(id)?.hunger ?? 0;
const thirstOf = (world: World, id: number): number => world.store(Needs).get(id)?.thirst ?? 0;

function sproutTree(world: World, x: number, y: number): boolean {
  const col = tileColOf(x);
  const row = tileRowOf(y);
  if (!tileOnLand(world.getResource(TerrainResource), col, row)) return false;
  const scenery = world.getResource(SceneryResource);
  if (pieceAtTile(scenery, col, row)) return false;
  const biomes = world.hasResource(BiomeResource) ? world.getResource(BiomeResource) : null;
  scenery.push(
    makePiece(
      'tree',
      col,
      row,
      treeVariantFor(biomes, x, y, world.rng.next()),
      world.rng.range(30, 60),
      0.12,
    ),
  );
  return true;
}

// ---------------------------------------------------------------------------
// Terra e água
// ---------------------------------------------------------------------------

/** Espaço que se respeita em volta de um corpo, de um ovo. */
const FOOTING = 15;

export function shapeLand(
  world: World,
  x: number,
  y: number,
  radius: number,
  into: 'water' | 'land',
): Reshaped {
  const feet: Array<{ x: number; y: number }> = [];
  if (into === 'water') {
    const transforms = world.store(Transform);
    const stand = (id: number): void => {
      const spot = transforms.get(id);
      if (spot && Math.hypot(spot.x - x, spot.y - y) < radius + FOOTING * 2) feet.push(spot);
    };
    world.store(Creature).forEach((_tag, id) => stand(id));
    if (world.hasComponent(Egg)) world.store(Egg).forEach((_egg, id) => stand(id));
  }
  const area = reshape(world, x, y, radius, into, (wx, wy) =>
    feet.some((spot) => Math.hypot(spot.x - wx, spot.y - wy) < FOOTING),
  );
  if (area.changed > 0) {
    if (into === 'water') {
      behold(world, POWER.water, x, y, (id) => 0.2 + thirstOf(world, id) * 0.7);
    } else behold(world, POWER.land, x, y, 0.1);
  }
  return area;
}

// ---------------------------------------------------------------------------
// Raio, céu
// ---------------------------------------------------------------------------

export function castBolt(world: World, x: number, y: number): StruckKind {
  const what = strike(world, x, y);
  // Ovo não aguenta raio, mas este jogo não quebra ovo: ele esquenta.
  if (world.hasComponent(Egg)) {
    const transforms = world.store(Transform);
    world.store(Egg).forEach((_egg, id) => {
      const spot = transforms.get(id);
      if (spot && Math.hypot(spot.x - x, spot.y - y) < 26) warmEgg(world, id, 1);
    });
  }
  return what;
}

export function castSky(world: World, x: number, y: number): 'day' | 'night' {
  const to = turnSky(world);
  behold(world, POWER.sky, x, y, to === 'day' ? 0.2 : 0, Infinity);
  return to;
}

// ---------------------------------------------------------------------------
// Bênção
// ---------------------------------------------------------------------------

/** Quanto tempo até a mesma criatura poder ser curada de novo. */
const BLESSING_RESTS = 45;

export type BlessReply = 'healed' | 'resting' | 'egg' | 'nothing';

export function bless(world: World, id: number): BlessReply {
  const spot = world.store(Transform).get(id);
  if (!spot) return 'nothing';
  if (world.hasComponent(Egg) && world.store(Egg).has(id)) {
    const egg = world.store(Egg).get(id)!;
    egg.warmth = 1;
    egg.time += egg.duration * 0.12;
    glimmer(world, spot.x, spot.y);
    return 'egg';
  }
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const mind = world.store(Mind).get(id);
  if (!needs || !emotions || !memory || !mind) return 'nothing';
  const faith = faithOf(world, id);
  if (faith.blessed > 0) return 'resting';
  faith.blessed = BLESSING_RESTS;

  const suffering = Math.max(1 - needs.health, emotions.pain, emotions.fear, emotions.scar);
  needs.health = clamp01(needs.health + 0.45);
  needs.energy = clamp01(needs.energy + 0.25);
  emotions.pain = 0;
  emotions.fear = clamp01(emotions.fear - 0.6);
  emotions.stress = clamp01(emotions.stress - 0.5);
  emotions.trauma = clamp01(emotions.trauma - 0.18);
  // A cicatriz não some por milagre: some um pouco.
  emotions.scar = clamp01(emotions.scar - 0.06);
  emotions.happiness = clamp01(emotions.happiness + 0.25);
  mind.affection = 1.4;
  mind.commitment = 0;
  // Quem estava mal sente a diferença; quem estava bem acha gostoso.
  memory.record(subjects.player(), 1, 0.12 + suffering * 0.45);
  witness(world, id, POWER.bless, 1);
  behold(world, POWER.bless, spot.x, spot.y, 0.35, 120);
  glimmer(world, spot.x, spot.y);
  if (suffering > 0.45) comeThank(world, id);
  if (suffering > 0.6) {
    const name = world.store(Identity).get(id)?.name ?? '?';
    chronicle(world, `curou-${id}`, `Você curou ${name} quando ia mal`);
  }
  return 'healed';
}

// ---------------------------------------------------------------------------
// A voz
// ---------------------------------------------------------------------------

/** O que se pode dizer de cima. A ordem é a da palheta. */
export const VOICE_WORDS: readonly number[] = [
  MEANING.look,
  MEANING.food,
  MEANING.water,
  MEANING.sleep,
  MEANING.home,
  MEANING.play,
  MEANING.friend,
  MEANING.danger,
  MEANING.good,
  MEANING.no,
];

export interface Hearing {
  id: number;
  reply: 'puzzled' | OrderReply | 'praised' | 'scolded' | 'warned';
  why: Reluctance | null;
  /** O que ela aprendeu, quando você elogiou ou repreendeu. */
  lesson?: string;
}

/**
 * DIZER UMA PALAVRA EM VOZ ALTA.
 *
 * Só obedece quem ENTENDE, e há dois caminhos: ou ela aprendeu a sua palavra (no
 * computador, ou de outra), ou VOCÊ aprendeu a dela — cada palavra que você
 * decifrou é uma que passa a poder dizer. Para as demais, a voz é um trovão que
 * faz perguntas: ela olha para cima, sem saber o que você quer.
 *
 * "Bom" e "não" não pedem nada: julgam o que ela está fazendo agora.
 */
export function speakFromAbove(
  world: World,
  meaning: number,
  x: number,
  y: number,
  reach: number,
): Hearing[] {
  const transforms = world.store(Transform);
  const mine = formsFor(world, meaning);
  const heard: Hearing[] = [];
  const listeners: number[] = [];
  world.store(Creature).forEach((_tag, id) => {
    const spot = transforms.get(id);
    if (spot && Math.hypot(spot.x - x, spot.y - y) <= reach) listeners.push(id);
  });
  for (const id of listeners) {
    const mind = world.store(Mind).get(id);
    if (!mind) continue;
    witness(world, id, POWER.voice, 0.15);
    mind.attention = Math.max(mind.attention, 2);
    if (!grasps(world, id, meaning, mine)) {
      heard.push({ id, reply: 'puzzled', why: null });
      wonderAt(world, id);
      continue;
    }
    heard.push(answer(world, id, meaning, x, y));
  }
  return heard;
}

/** Ela entende isto vindo de você? */
export function grasps(
  world: World,
  id: number,
  meaning: number,
  mine: readonly string[] = formsFor(world, meaning),
): boolean {
  if (meaning < WORD_COUNT && world.store(Words).get(id)?.knows(meaning)) return true;
  // O tom de "bom" e de "não" se entende em qualquer língua, de quem já se conhece.
  if (
    (meaning === MEANING.good || meaning === MEANING.no || meaning === MEANING.look) &&
    (world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0) > 0.2
  ) {
    return true;
  }
  if (mine.length === 0) return false;
  const tongue = tongueOf(world, id);
  return mine.some((form) => understand(tongue, form) === meaning);
}

function answer(world: World, id: number, meaning: number, x: number, y: number): Hearing {
  const told = (kind: (typeof ORDER)[keyof typeof ORDER], item = -1): Hearing => {
    const why = reluctance(world, id, kind);
    return { id, reply: issueOrder(world, id, kind, x, y, item), why };
  };
  switch (meaning) {
    case MEANING.food:
      return told(ORDER.eat);
    case MEANING.water:
      return told(ORDER.drink);
    case MEANING.sleep:
      return told(ORDER.sleep);
    case MEANING.home:
      return told(ORDER.home);
    case MEANING.play:
      return told(ORDER.play);
    case MEANING.friend: {
      const other = nearestOther(world, id);
      return other < 0 ? { id, reply: 'impossible', why: null } : told(ORDER.meet, other);
    }
    case MEANING.danger: {
      const mind = world.store(Mind).get(id)!;
      const emotions = world.store(Emotions).get(id)!;
      const spot = world.store(Transform).get(id)!;
      const angle = Math.atan2(spot.y - y, spot.x - x);
      emotions.fear = clamp01(emotions.fear + 0.3);
      mind.intent = 'flee';
      mind.targetX = clamp(spot.x + Math.cos(angle) * 140, 6, world.config.width - 6);
      mind.targetY = clamp(spot.y + Math.sin(angle) * 140, 6, world.config.height - 6);
      mind.targetEntity = -1;
      mind.commitment = 1.6;
      world.store(Memory).get(id)?.record(subjects.place(x, y), -0.6, 0.25);
      return { id, reply: 'warned', why: null };
    }
    case MEANING.good: {
      const lesson = judge(world, id, 1);
      const emotions = world.store(Emotions).get(id);
      if (emotions) emotions.happiness = clamp01(emotions.happiness + 0.06);
      return { id, reply: 'praised', why: null, ...(lesson ? { lesson: lesson.text } : {}) };
    }
    case MEANING.no: {
      const lesson = judge(world, id, -1);
      return { id, reply: 'scolded', why: null, ...(lesson ? { lesson: lesson.text } : {}) };
    }
    default:
      return told(ORDER.come);
  }
}

function nearestOther(world: World, id: number): number {
  const transforms = world.store(Transform);
  const here = transforms.get(id)!;
  let best = -1;
  let nearest = Infinity;
  world.store(Creature).forEach((_tag, other) => {
    const spot = transforms.get(other);
    if (other === id || !spot) return;
    const distance = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (distance < nearest) {
      nearest = distance;
      best = other;
    }
  });
  return best;
}

/** Olha para cima com cara de quem não entendeu. */
function wonderAt(world: World, id: number): void {
  const behavior = world.store(Behavior).get(id);
  const mind = world.store(Mind).get(id);
  if (behavior && behavior.pose === POSE.none && mind?.intent !== 'sleep') {
    behavior.pose = POSE.listen;
    behavior.elapsed = 0;
    behavior.duration = 2;
  }
  const emotions = world.store(Emotions).get(id);
  if (emotions) emotions.curiosity = clamp01(emotions.curiosity + 0.15);
}

// ---------------------------------------------------------------------------

/** O resumo da fé do jardim, para o livro e para a mão. */
export function congregation(world: World): { awe: number; devout: number; seen: number[] } {
  const seen = new Array<number>(POWER_COUNT).fill(0);
  let awe = 0;
  let devout = 0;
  let count = 0;
  world.store(Creature).forEach((_tag, id) => {
    count += 1;
    // Ler não pode mexer: quem nunca viu um milagre continua sem ficha.
    const faith = world.hasComponent(Faith) ? world.store(Faith).get(id) : undefined;
    if (!faith) return;
    awe += faith.awe;
    if (faith.awe >= DEVOUT) devout += 1;
    faith.seen.forEach((times, i) => {
      seen[i] = (seen[i] ?? 0) + times;
    });
  });
  return { awe: count > 0 ? awe / count : 0, devout, seen };
}
