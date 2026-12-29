import { clamp, clamp01, TAU } from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import { Plant } from './components';
import { DayNightResource } from './dayNight';
import {
  Item,
  TOXIC_FRUIT_VARIANT,
  VARIANT,
  dropFruitNear,
  loose,
  maxItems,
  spawnFruit,
  spawnTrinket,
} from './items';
import { maxPlants, spawnPlant } from './plant';
import { PropsResource, swayPropsNear } from './props';
import { SceneryResource, type SceneryPiece } from './scenery';
import { TerrainResource } from './terrainResource';
import { isWaterAt } from './terrain';
import { WeatherResource } from './weather';

/**
 * AS FORÇAS — o que um deus solta no jardim, e o que o jardim faz com isso.
 *
 * Cada uma é uma coisa que EXISTE por um tempo, num lugar: uma nuvem, um facho,
 * uma chama, uma rajada. Não são efeitos do clique — o clique só as põe no mundo,
 * e dali em diante elas se encontram umas com as outras sem ninguém mandar. O
 * vento empurra a nuvem, a nuvem apaga o fogo, o fogo pula de árvore em árvore, e
 * da cinza nasce uma muda.
 *
 * O que elas fazem com as CRIATURAS não mora aqui: o mundo não sabe que existem
 * criaturas. Quem sente a chuva é a simulação (`wonders`).
 */

export interface Cloud {
  x: number;
  y: number;
  /** Segundos de chuva que ainda tem depois de você largar. */
  life: number;
  /** 0..1 — a nuvem se forma e se desfaz, não pisca. */
  body: number;
  /** Você ainda a está segurando. */
  held: boolean;
}
export type Beam = Cloud;

export interface Fire {
  x: number;
  y: number;
  /** A casa da árvore que queima; -1 quando é só capim. */
  col: number;
  row: number;
  life: number;
  /** De quantas árvores este fogo já pulou. */
  jumps: number;
  spread: boolean;
}

export interface Gust {
  x: number;
  y: number;
  dx: number;
  dy: number;
  life: number;
}

export interface Strike {
  x: number;
  y: number;
  /** Segundos desde que caiu. */
  age: number;
}

/** Um brilho que não faz nada: só diz que algo bom aconteceu ali. */
export interface Glimmer {
  x: number;
  y: number;
  age: number;
}

export interface Forces {
  clouds: Cloud[];
  beams: Beam[];
  fires: Fire[];
  gusts: Gust[];
  strikes: Strike[];
  glimmers: Glimmer[];
  /** Para que hora o céu está girando, ou -1. */
  sky: number;
}

export const ForcesResource = defineResource<Forces>('Forces');
export const createForces = (): Forces => ({
  clouds: [],
  beams: [],
  fires: [],
  gusts: [],
  strikes: [],
  glimmers: [],
  sky: -1,
});

/** Até onde cada coisa alcança, em pixels de mundo. */
export const CLOUD_REACH = 70;
export const BEAM_REACH = 56;
export const GUST_REACH = 76;
export const FIRE_REACH = 46;

const CLOUD_LIFE = 14;
const BEAM_LIFE = 7;
const GUST_LIFE = 0.9;
const FIRE_LIFE = 11;
const STRIKE_LIFE = 1.4;
const GLIMMER_LIFE = 1.6;
const MAX_CLOUDS = 5;
const MAX_BEAMS = 4;
const MAX_GUSTS = 10;
const MAX_FIRES = 26;
/** Quanto a nuvem leva para se formar. */
const GATHER = 1.6;
/** Um incêndio de um raio só não pode ser o fim do jardim. */
const MAX_JUMPS = 2;
const JUMP_REACH = 62;
const JUMP_CHANCE = 0.4;
/** Do que sobra de uma árvore queimada nasce uma muda deste tamanho. */
const FROM_THE_ASH = 0.1;
/** A que velocidade o céu gira quando você manda, em dias por segundo. */
const SKY_TURNS = 0.13;
export const NOON = 0.5;
export const MIDNIGHT = 0;

const within = (ax: number, ay: number, bx: number, by: number, reach: number): boolean =>
  Math.hypot(ax - bx, ay - by) <= reach;

/** Chama uma nuvem (ou um facho), ou leva a que já está na sua mão. */
export function conjure(world: World, kind: 'cloud' | 'beam', x: number, y: number): Cloud {
  const forces = world.getResource(ForcesResource);
  const list = kind === 'cloud' ? forces.clouds : forces.beams;
  const spotX = clamp(x, 0, world.config.width);
  const spotY = clamp(y, 0, world.config.height);
  const mine = list.find((one) => one.held);
  if (mine) {
    mine.x = spotX;
    mine.y = spotY;
    return mine;
  }
  // Voltar a uma nuvem que ainda está lá é pegá-la de novo, não fazer outra.
  const near = list.find((one) => within(one.x, one.y, spotX, spotY, 34));
  if (near) {
    near.held = true;
    near.life = kind === 'cloud' ? CLOUD_LIFE : BEAM_LIFE;
    return near;
  }
  if (list.length >= (kind === 'cloud' ? MAX_CLOUDS : MAX_BEAMS)) list.shift();
  const born: Cloud = {
    x: spotX,
    y: spotY,
    life: kind === 'cloud' ? CLOUD_LIFE : BEAM_LIFE,
    body: 0,
    held: true,
  };
  list.push(born);
  return born;
}

/** Abriu a mão: a nuvem fica, e chove até acabar. */
export function letGo(world: World): void {
  const forces = world.getResource(ForcesResource);
  for (const one of forces.clouds) one.held = false;
  for (const one of forces.beams) one.held = false;
}

export function blow(world: World, x: number, y: number, dx: number, dy: number): Gust | null {
  const forces = world.getResource(ForcesResource);
  const length = Math.hypot(dx, dy);
  if (length < 0.001) return null;
  if (forces.gusts.length >= MAX_GUSTS) forces.gusts.shift();
  const gust = { x, y, dx: dx / length, dy: dy / length, life: GUST_LIFE };
  forces.gusts.push(gust);
  swayPropsNear(world.getResource(PropsResource), x, y, GUST_REACH);
  return gust;
}

/** Onde o raio caiu, e no quê. */
export type StruckKind = 'tree' | 'rock' | 'water' | 'ground';

export function strike(world: World, x: number, y: number): StruckKind {
  const forces = world.getResource(ForcesResource);
  forces.strikes.push({ x, y, age: 0 });
  swayPropsNear(world.getResource(PropsResource), x, y, 60);
  if (isWaterAt(world.getResource(TerrainResource), x, y)) return 'water';

  // Raio procura o que está em pé.
  const piece = tallestNear(world.getResource(SceneryResource), x, y, 30);
  if (piece?.kind === 'tree' || piece?.kind === 'bush') {
    ignite(world, piece, 0);
    return 'tree';
  }
  if (piece?.kind === 'rock') {
    // A pedra racha, e às vezes havia alguma coisa bonita dentro.
    if (loose(world) < maxItems(world.config)) {
      const chip = spawnTrinket(
        world,
        'stone',
        piece.x + world.rng.range(-10, 10),
        piece.y + world.rng.range(14, 22),
      );
      const item = world.store(Item).get(chip);
      if (item && world.rng.chance(0.5)) item.variant = VARIANT.shinyStone;
    }
    return 'rock';
  }
  if (forces.fires.length < MAX_FIRES) {
    // No capim o fogo é breve.
    forces.fires.push({ x, y, col: -1, row: -1, life: 4.5, jumps: MAX_JUMPS, spread: true });
  }
  return 'ground';
}

function tallestNear(
  scenery: readonly SceneryPiece[],
  x: number,
  y: number,
  reach: number,
): SceneryPiece | null {
  let best: SceneryPiece | null = null;
  let bestScore = Infinity;
  for (const piece of scenery) {
    const away = Math.hypot(piece.x - x, piece.y - y);
    if (away > reach) continue;
    // Entre a árvore a vinte passos e a pedra a dez, o raio escolhe a árvore.
    const score = away - (piece.kind === 'tree' ? 14 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = piece;
    }
  }
  return best;
}

export function ignite(world: World, piece: SceneryPiece, jumps: number): boolean {
  const { fires } = world.getResource(ForcesResource);
  if (piece.kind !== 'tree' && piece.kind !== 'bush') return false;
  if (piece.growth < 0.3 || fires.length >= MAX_FIRES) return false;
  if (fires.some((fire) => fire.col === piece.col && fire.row === piece.row)) return false;
  fires.push({
    x: piece.x,
    y: piece.y,
    col: piece.col,
    row: piece.row,
    life: FIRE_LIFE * world.rng.range(0.8, 1.2),
    jumps,
    spread: false,
  });
  return true;
}

export function glimmer(world: World, x: number, y: number): void {
  const { glimmers } = world.getResource(ForcesResource);
  if (glimmers.length < 24) glimmers.push({ x, y, age: 0 });
}

/** Manda o céu virar: de dia anoitece, de noite amanhece. Devolve para o quê. */
export function turnSky(world: World): 'day' | 'night' {
  const forces = world.getResource(ForcesResource);
  const { darkness } = world.getResource(DayNightResource);
  const day = forces.sky >= 0 ? forces.sky === MIDNIGHT : darkness > 0.5;
  forces.sky = day ? NOON : MIDNIGHT;
  return day ? 'day' : 'night';
}

export const forcesSystem: System = {
  name: 'forces',
  update(world, dt) {
    if (!world.hasResource(ForcesResource)) return;
    const forces = world.getResource(ForcesResource);
    if (forces.clouds.length > 0) rainDown(world, forces, dt);
    if (forces.beams.length > 0) shine(world, forces, dt);
    if (forces.gusts.length > 0) gustAlong(world, forces, dt);
    if (forces.fires.length > 0) burn(world, forces, dt);
    age(forces.strikes, STRIKE_LIFE, dt);
    age(forces.glimmers, GLIMMER_LIFE, dt);
    if (forces.sky >= 0) spinSky(world, forces, dt);
  },
};

function age(list: Array<{ age: number }>, life: number, dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i]!.age += dt;
    if (list[i]!.age > life) list.splice(i, 1);
  }
}

/** Forma-se enquanto dura, desfaz-se no fim. Devolve se ainda existe. */
function breathe(one: Cloud, dt: number): boolean {
  if (!one.held) one.life -= dt;
  one.body = clamp01(one.body + ((one.life > 0 ? 1 : -1) * dt) / GATHER);
  return one.life > 0 || one.body > 0;
}

function rainDown(world: World, forces: Forces, dt: number): void {
  const { rng, config } = world;
  const weather = world.getResource(WeatherResource);
  const terrain = world.getResource(TerrainResource);
  for (let i = forces.clouds.length - 1; i >= 0; i--) {
    const cloud = forces.clouds[i]!;
    if (!breathe(cloud, dt)) {
      forces.clouds.splice(i, 1);
      continue;
    }
    if (cloud.body < 0.5) continue;
    nourish(world, cloud.x, cloud.y, CLOUD_REACH, dt, 5, 2.4);
    for (const fire of forces.fires) {
      if (within(fire.x, fire.y, cloud.x, cloud.y, CLOUD_REACH)) fire.life -= 5 * dt;
    }
    // A chuva semeia: mato novo, uma poça, um cogumelo.
    const spot = (): [number, number] => {
      const angle = rng.range(0, TAU);
      const far = Math.sqrt(rng.next()) * CLOUD_REACH;
      return [
        clamp(cloud.x + Math.cos(angle) * far, 6, config.width - 6),
        clamp(cloud.y + Math.sin(angle) * far, 6, config.height - 6),
      ];
    };
    if (rng.chance(0.4 * dt) && world.store(Plant).size < maxPlants(config)) {
      const [x, y] = spot();
      if (!isWaterAt(terrain, x, y)) spawnPlant(world, x, y);
    }
    if (rng.chance(0.35 * dt) && weather.puddles.length < 40) {
      const [x, y] = spot();
      if (!isWaterAt(terrain, x, y)) weather.puddles.push({ x, y, life: 1 });
    }
    if (rng.chance(0.05 * dt) && loose(world) < maxItems(config)) {
      const [x, y] = spot();
      if (!isWaterAt(terrain, x, y)) {
        spawnFruit(world, x, y, { toxic: true, variant: TOXIC_FRUIT_VARIANT });
      }
    }
  }
}

function shine(world: World, forces: Forces, dt: number): void {
  const weather = world.getResource(WeatherResource);
  for (let i = forces.beams.length - 1; i >= 0; i--) {
    const beam = forces.beams[i]!;
    if (!breathe(beam, dt)) {
      forces.beams.splice(i, 1);
      continue;
    }
    if (beam.body < 0.4) continue;
    // Sol amadurece fruta; chuva engrossa mato. Quem quiser as duas coisas usa
    // os dois.
    nourish(world, beam.x, beam.y, BEAM_REACH, dt, 2, 6);
    for (const puddle of weather.puddles) {
      if (within(puddle.x, puddle.y, beam.x, beam.y, BEAM_REACH)) puddle.life -= 0.25 * dt;
    }
  }
}

/** Mato que engorda, muda que cresce, fruta que amadurece. */
function nourish(
  world: World,
  x: number,
  y: number,
  reach: number,
  dt: number,
  green: number,
  ripe: number,
): void {
  const transforms = world.store(Transform);
  world.store(Plant).forEach((plant, entity) => {
    const spot = transforms.get(entity);
    if (!spot || !within(spot.x, spot.y, x, y, reach)) return;
    plant.biomass = Math.min(plant.maxBiomass, plant.biomass + plant.growthRate * green * 0.2 * dt);
  });
  for (const piece of world.getResource(SceneryResource)) {
    if (!within(piece.x, piece.y, x, y, reach)) continue;
    if (piece.growth < 1) piece.growth = Math.min(1, piece.growth + (green * dt) / 90);
    else if (piece.kind === 'tree') piece.fruitTimer -= ripe * dt;
  }
}

function gustAlong(world: World, forces: Forces, dt: number): void {
  const transforms = world.store(Transform);
  for (let i = forces.gusts.length - 1; i >= 0; i--) {
    const gust = forces.gusts[i]!;
    gust.life -= dt;
    if (gust.life <= 0) {
      forces.gusts.splice(i, 1);
      continue;
    }
    gust.x += gust.dx * 150 * dt;
    gust.y += gust.dy * 150 * dt;
    world.store(Item).forEach((item, entity) => {
      if (item.held || item.carriedBy >= 0 || item.kind === 'boulder') return;
      const spot = transforms.get(entity);
      if (!spot || !within(spot.x, spot.y, gust.x, gust.y, GUST_REACH)) return;
      const light = item.kind === 'feather' || item.kind === 'ball' ? 1.6 : 1;
      item.vx += gust.dx * 420 * light * dt;
      item.vy += gust.dy * 420 * light * dt;
    });
    for (const cloud of forces.clouds) {
      if (cloud.held || !within(cloud.x, cloud.y, gust.x, gust.y, GUST_REACH + 30)) continue;
      cloud.x = clamp(cloud.x + gust.dx * 90 * dt, 0, world.config.width);
      cloud.y = clamp(cloud.y + gust.dy * 90 * dt, 0, world.config.height);
    }
    // Soprar fogo é alimentá-lo.
    for (const fire of forces.fires) {
      if (within(fire.x, fire.y, gust.x, gust.y, GUST_REACH)) fire.spread = false;
    }
    for (const piece of world.getResource(SceneryResource)) {
      if (piece.kind !== 'tree' || piece.growth < 1) continue;
      if (!within(piece.x, piece.y, gust.x, gust.y, GUST_REACH * 0.7)) continue;
      if (!world.rng.chance(0.5 * dt) || loose(world) >= maxItems(world.config)) continue;
      dropFruitNear(world, piece.x + gust.dx * 14, piece.y + gust.dy * 14 + 8, world.rng);
    }
  }
}

function burn(world: World, forces: Forces, dt: number): void {
  const { rng } = world;
  const scenery = world.getResource(SceneryResource);
  const wet = world.getResource(WeatherResource).intensity;
  for (let i = forces.fires.length - 1; i >= 0; i--) {
    const fire = forces.fires[i]!;
    fire.life -= dt * (1 + wet * 6);
    if (!fire.spread && fire.life < FIRE_LIFE * 0.6) {
      fire.spread = true;
      if (fire.jumps < MAX_JUMPS && wet < 0.3) {
        for (const piece of scenery) {
          if (piece.col === fire.col && piece.row === fire.row) continue;
          if (!within(piece.x, piece.y, fire.x, fire.y, JUMP_REACH)) continue;
          if (rng.chance(JUMP_CHANCE)) ignite(world, piece, fire.jumps + 1);
        }
      }
    }
    if (fire.life > 0) continue;
    forces.fires.splice(i, 1);
    const piece = scenery.find((one) => one.col === fire.col && one.row === fire.row);
    if (!piece || (piece.kind !== 'tree' && piece.kind !== 'bush')) continue;
    // DA CINZA NASCE UMA MUDA. Apagado a tempo, o fogo só chamuscou.
    piece.growth = Math.min(piece.growth, FROM_THE_ASH);
    piece.fruitTimer = rng.range(30, 60);
  }
}

function spinSky(world: World, forces: Forces, dt: number): void {
  const cycle = world.getResource(DayNightResource);
  const ahead = (forces.sky - cycle.time + 1) % 1;
  const turn = SKY_TURNS * dt;
  if (ahead <= turn || ahead > 0.995) {
    cycle.time = forces.sky;
    forces.sky = -1;
  } else cycle.time = (cycle.time + turn) % 1;
}
