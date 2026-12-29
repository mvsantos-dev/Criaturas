import { POSE, TAU, clamp, clamp01, subjects } from '@core';
import { Transform, type System, type World } from '@engine';
import { Behavior, Creature, Emotions, Memory, Mind, Needs } from '@creatures';
import {
  BOULDER_RADIUS,
  Item,
  Plunge,
  TerrainResource,
  flattenProps,
  isWaterAt,
  loose,
  makeNoise,
  maxItems,
  spawnBoulder,
  spawnTrinket,
} from '@world';
import { solids } from './solids';

/**
 * PEDRAS QUE CAEM DO CÉU.
 *
 * Uma pedra grande já existia no jardim, e já era a única coisa que ninguém
 * atravessa. O que faltava era você poder PÔR uma. Três gestos, e é a mesma pedra
 * nos três: um toque larga uma, arrastar ergue um muro, e tocar uma criatura fecha
 * uma roda em volta dela.
 *
 * Não existe "prender" em lugar nenhum deste arquivo. Existe pedra. Estar presa é
 * uma coisa que ELA descobre (ver `captivity`).
 */

/** Todas as do jardim, as da natureza inclusive. Um labirinto cabe; um calçamento, não. */
export const MAX_STONES = 110;
/** Menos que isto entre duas, e a segunda não acrescenta parede nenhuma. */
const TOO_CLOSE = 15;
/** De uma pedra à outra num muro: as duas se encostam, e ninguém passa. */
export const WALL_STEP = 23;
/** O raio da roda. Sobra dentro dela um chão do tamanho de um quarto pequeno. */
const RING = 44;
const RING_STONES = 12;
/** De que altura caem. */
const DROP_FROM = 170;
const GRAVITY = 620;
/** Entre a queda de uma e a da seguinte, na roda. */
const ONE_BY_ONE = 0.07;
/** Quem estiver a esta distância do centro leva a pedra em cima. */
const CRUSH = 14;

export type StoneReply = 'placed' | 'water' | 'taken' | 'full';

const count = (world: World): number => {
  let stones = 0;
  world.store(Item).forEach((item) => {
    if (item.kind === 'boulder') stones += 1;
  });
  return stones;
};

/** A pedra grande mais perto daquele ponto, a menos de `reach`; ou -1. */
export function stoneAt(world: World, x: number, y: number, reach: number): number {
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

/** Faz cair uma pedra ali. */
export function dropStone(world: World, x: number, y: number, wait = 0): StoneReply {
  const { width, height } = world.config;
  const px = clamp(x, 8, width - 8);
  const py = clamp(y, 8, height - 8);
  if (isWaterAt(world.getResource(TerrainResource), px, py)) return 'water';
  if (stoneAt(world, px, py, TOO_CLOSE) >= 0) return 'taken';
  if (count(world) >= MAX_STONES) return 'full';
  const id = spawnBoulder(world, px, py);
  world.store(Plunge).set(id, { z: DROP_FROM, prevZ: DROP_FROM, vz: 0, wait });
  if (wait === 0) makeNoise(world, 'whoosh', px, py, 0.6);
  return 'placed';
}

/**
 * FECHA UMA RODA EM VOLTA DE ALGUÉM.
 *
 * As que já existem contam: uma roda meio pronta só é completada, e a margem do lago
 * serve de parede sem você gastar pedra nenhuma nela. Devolve quantas caíram.
 */
export function cage(world: World, id: number): number {
  const spot = world.store(Transform).get(id);
  if (!spot) return 0;
  // A primeira cai na frente dela: é a que ela vê vindo.
  const first = world.rng.range(0, TAU);
  let raised = 0;
  for (let i = 0; i < RING_STONES; i++) {
    const angle = first + (i / RING_STONES) * TAU;
    const reply = dropStone(
      world,
      spot.x + Math.cos(angle) * RING,
      spot.y + Math.sin(angle) * RING,
      0.01 + raised * ONE_BY_ONE,
    );
    if (reply === 'full') break;
    if (reply === 'placed') raised += 1;
  }
  if (raised > 0) makeNoise(world, 'whoosh', spot.x, spot.y, 1);
  return raised;
}

/** Desmancha uma pedra. Às vezes sobra uma pedrinha, que alguém vai guardar. */
export function crumble(world: World, id: number): boolean {
  const spot = world.store(Transform).get(id);
  if (!spot || world.store(Item).get(id)?.kind !== 'boulder') return false;
  const { x, y } = spot;
  world.destroyEntity(id);
  makeNoise(world, 'crumble', x, y);
  if (world.rng.chance(0.3) && loose(world) < maxItems(world.config)) {
    spawnTrinket(world, 'stone', x, y);
  }
  return true;
}

/** Quem está debaixo dela quando ela chega. Dói, e joga para o lado. */
function crush(world: World, x: number, y: number): void {
  const terrain = world.getResource(TerrainResource);
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    if (!spot) return;
    let dx = spot.x - x;
    let dy = spot.y - y;
    const away = Math.hypot(dx, dy);
    if (away > CRUSH) return;
    if (away < 0.5) {
      const angle = world.rng.range(0, TAU);
      dx = Math.cos(angle);
      dy = Math.sin(angle);
    }
    const length = Math.hypot(dx, dy) || 1;
    // Para o lado que estiver livre: jogar alguém no lago, ou para dentro de outra
    // pedra, seria punir duas vezes o mesmo azar.
    solids.rebuild(world);
    for (const turn of [0, 0.8, -0.8, 1.7, -1.7, Math.PI]) {
      const angle = Math.atan2(dy / length, dx / length) + turn;
      const px = clamp(x + Math.cos(angle) * (BOULDER_RADIUS + 6), 4, world.config.width - 4);
      const py = clamp(y + Math.sin(angle) * (BOULDER_RADIUS + 6), 4, world.config.height - 4);
      if (solids.blocked(terrain, px, py)) continue;
      spot.x = px;
      spot.y = py;
      break;
    }

    const emotions = world.store(Emotions).get(id);
    const needs = world.store(Needs).get(id);
    const mind = world.store(Mind).get(id);
    if (emotions) {
      emotions.pain = clamp01(emotions.pain + 0.55);
      emotions.fear = clamp01(emotions.fear + 0.5);
      emotions.trauma = clamp01(emotions.trauma + 0.12);
      emotions.trust = clamp01(emotions.trust - 0.12);
    }
    // Machuca; não mata. O que mata no jardim é o tempo e a falta das coisas.
    if (needs) needs.health = Math.max(Math.min(needs.health, 0.1), needs.health - 0.16);
    if (mind) {
      mind.surprise = 2;
      mind.commitment = 0;
    }
    const memory = world.store(Memory).get(id);
    memory?.record(subjects.player(), -0.9, 0.5);
    memory?.addEpisode({
      text: 'Uma pedra caiu do céu em cima de mim',
      valence: -1,
      intensity: 0.9,
      emotion: 'dor',
      tick: world.tick,
      x,
      y,
      actor: 'você',
    });
    const behavior = world.store(Behavior).get(id);
    if (behavior) {
      behavior.pose = POSE.hurt;
      behavior.elapsed = 0;
      behavior.duration = 2.4;
    }
    makeNoise(world, 'yelp', spot.x, spot.y, 0.9);
  });
}

const landed: Array<{ id: number; x: number; y: number }> = [];

export const stoneSystem: System = {
  name: 'stone',
  update(world, dt) {
    if (!world.hasComponent(Plunge)) return;
    const falling = world.store(Plunge);
    if (falling.size === 0) return;
    const transforms = world.store(Transform);
    landed.length = 0;
    falling.forEach((plunge, id) => {
      plunge.prevZ = plunge.z;
      if (plunge.wait > 0) {
        plunge.wait -= dt;
        return;
      }
      plunge.vz += GRAVITY * dt;
      plunge.z = Math.max(0, plunge.z - plunge.vz * dt);
      if (plunge.z > 0) return;
      const spot = transforms.get(id);
      landed.push({ id, x: spot?.x ?? 0, y: spot?.y ?? 0 });
    });
    for (const one of landed) {
      falling.remove(one.id);
      flattenProps(world, one.x, one.y, 15, 34);
      makeNoise(world, 'thud', one.x, one.y);
      crush(world, one.x, one.y);
    }
  },
};
