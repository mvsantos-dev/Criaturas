import { REMEDIES, createRng, remedyInfo, type RemedyId } from '@core';
import { Transform, defineComponent, defineResource, type World } from '@engine';
import { BiomeResource, SceneryResource, TerrainResource, biomeAt, isWaterAt } from '@world';
import { machineAt } from './machines';
import { misty } from './regions';

/**
 * AS ERVAS QUE CURAM.
 *
 * Cada uma cresce no seu canto do mundo, e nenhuma diz para que serve. Quem descobre são
 * elas — provando, doentes, ou olhando quem provou — e é você, que pode colher uma folha
 * e levar no bolso até quem precisa.
 */
export interface Herb {
  /** Qual das cinco (`REMEDY`). */
  kind: number;
  /** Segundos até ter folha outra vez; 0 = carregada. */
  rest: number;
}
export const Herb = defineComponent<Herb>('Herb');

/** Uma criatura indo atrás de uma erva. */
export interface HerbTrip {
  herb: number;
  age: number;
  /** Segundos mastigando; negativo enquanto não chegou. */
  chewing: number;
}
export const HerbTrip = defineComponent<HerbTrip>('HerbTrip');

export interface Pouch {
  /** Folhas no seu bolso, na ordem de `REMEDIES`. */
  leaves: number[];
  /** As ervas deste jardim já foram plantadas? */
  sown: boolean;
}
export const PouchResource = defineResource<Pouch>('Pouch');
/** Uma de cada, para a primeira doença não te pegar de mãos vazias. */
export const createPouch = (): Pouch => ({ leaves: REMEDIES.map(() => 1), sown: false });

export const POUCH_HOLDS = 9;
const EACH = 4;
export const REGROWS = 75;
const EDGE = 60;

/** Uma vez na vida do jardim — e num jardim de antes disto, agora. */
export function sowHerbs(world: World): void {
  const pouch = world.getResource(PouchResource);
  if (pouch.sown || !world.hasResource(BiomeResource)) return;
  pouch.sown = true;
  const biomes = world.getResource(BiomeResource);
  const terrain = world.getResource(TerrainResource);
  const pieces = world.hasResource(SceneryResource) ? world.getResource(SceneryResource) : [];
  // Um gerador à parte: plantar erva não pode mudar a vida de ninguém.
  const rng = createRng((world.rng.seed ^ 0x5eed1eaf) >>> 0);
  const { width, height } = world.config;
  const set: Array<{ x: number; y: number }> = [];
  for (const kind of REMEDIES) {
    const { biome } = remedyInfo(kind);
    let planted = 0;
    for (let tries = 0; tries < 500 && planted < EACH; tries++) {
      const x = rng.range(EDGE, width - EDGE);
      const y = rng.range(EDGE, height - EDGE);
      const clear =
        biomeAt(biomes, x, y) === biome &&
        ![0, 1.6, 3.1, 4.7].some((turn) =>
          isWaterAt(terrain, x + Math.cos(turn) * 16, y + Math.sin(turn) * 16),
        ) &&
        !pieces.some((one) => Math.hypot(one.x - x, one.y - y) < 30) &&
        !set.some((one) => Math.hypot(one.x - x, one.y - y) < 90);
      if (!clear) continue;
      const id = world.createEntity();
      world.store(Transform).set(id, { x, y, prevX: x, prevY: y });
      world.store(Herb).set(id, { kind, rest: 0 });
      set.push({ x, y });
      planted += 1;
    }
  }
}

/** A erva mais perto que tem folha, entre as que servem; ou -1. */
export function herbNear(
  world: World,
  x: number,
  y: number,
  reach: number,
  which: (kind: number) => boolean,
): number {
  let found = -1;
  let nearest = reach;
  world.store(Herb).forEach((herb, id) => {
    if (herb.rest > 0 || !which(herb.kind)) return;
    const spot = world.store(Transform).get(id);
    const away = spot ? Math.hypot(spot.x - x, spot.y - y) : Infinity;
    if (away >= nearest) return;
    nearest = away;
    found = id;
  });
  return found;
}

/** Alguém tirou a folha. */
export function strip(world: World, id: number): boolean {
  const herb = world.store(Herb).get(id);
  if (!herb || herb.rest > 0) return false;
  herb.rest = REGROWS;
  return true;
}

export type PickReply = 'picked' | 'bare' | 'full' | 'mist';

/** A sua mão colhe, e a folha vai para o bolso. */
export function pickHerb(world: World, id: number): PickReply {
  const herb = world.store(Herb).get(id);
  const at = world.store(Transform).get(id);
  if (!herb || !at) return 'bare';
  if (misty(world, at.x, at.y)) return 'mist';
  const { leaves } = world.getResource(PouchResource);
  const slot = REMEDIES.indexOf(herb.kind as RemedyId);
  if ((leaves[slot] ?? 0) >= POUCH_HOLDS) return 'full';
  if (!strip(world, id)) return 'bare';
  leaves[slot] = (leaves[slot] ?? 0) + 1;
  return 'picked';
}

export interface HerbView {
  id: number;
  kind: number;
  x: number;
  y: number;
  ripe: boolean;
}
export function readHerbs(world: World): HerbView[] {
  const views: HerbView[] = [];
  if (!world.hasComponent(Herb)) return views;
  world.store(Herb).forEach((herb, id) => {
    const at = world.store(Transform).get(id);
    if (!at || machineAt(world, at.x, at.y, 12) >= 0) return;
    views.push({ id, kind: herb.kind, x: at.x, y: at.y, ripe: herb.rest <= 0 });
  });
  return views;
}
