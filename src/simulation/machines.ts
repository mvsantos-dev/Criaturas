import { MACHINE, clamp, machineInfo, type MachineId } from '@core';
import { Transform, defineComponent, type World } from '@engine';
import { SceneryResource, TerrainResource, isWaterAt, makeNoise, spawnFruit } from '@world';
import { isOpen, misty } from './regions';

/**
 * AS MÁQUINAS, no mundo.
 *
 * Aqui mora o que uma máquina É e o que acontece quando alguém aperta o botão — e só.
 * Quem decide apertar é a criatura (`systems/machineSystem`) ou você.
 *
 * De propósito, NÃO são itens: item é o que se cata, se esconde, se empilha e se leva
 * para casa, e ninguém deveria tentar guardar uma fogueira embaixo da moita.
 */
export interface Machine {
  kind: number;
  /** Segundos que ainda vai funcionar. */
  running: number;
  /** Segundos até poder de novo. Só a de fruta cansa. */
  rest: number;
  uses: number;
  /** Quem está em cima, ou -1. No balanço só cabe uma. */
  rider: number;
  /** Na sua mão. */
  held: boolean;
}
export const Machine = defineComponent<Machine>('Machine');

/** Uma criatura indo até uma máquina, ou usando. */
export interface Visit {
  machine: number;
  age: number;
  /** Segundos usando; negativo enquanto não chegou. */
  using: number;
}
export const Visit = defineComponent<Visit>('Visit');

/** O que ela faz com aquela máquina, daqui em diante, é com ela (e com `machineSystem`). */
export function startVisit(world: World, id: number, machine: number): boolean {
  if (!world.hasComponent(Visit) || !world.store(Machine).has(machine)) return false;
  world.store(Visit).set(id, { machine, age: 0, using: -1 });
  return true;
}

/** Por quanto tempo ela funciona a cada vez. */
const RUNS: Readonly<Record<number, number>> = {
  [MACHINE.music]: 18,
  [MACHINE.swing]: 1,
  [MACHINE.fountain]: 7,
  [MACHINE.fruiter]: 1.6,
  [MACHINE.door]: 1,
};
/** Estas não param nunca. */
const ALWAYS: ReadonlySet<number> = new Set([MACHINE.fire, MACHINE.incubator, MACHINE.door]);
const FRUIT_REST = 38;
const TOO_CLOSE = 30;
const BEHIND_THE_DESK = 56;
const IN_A_TREE = 15;

export const FIRE_REACH = 85;
export const NEST_REACH = 62;
export const MUSIC_REACH = 135;

export const machinesOf = (world: World): number =>
  world.hasComponent(Machine) ? world.store(Machine).size : 0;

export function countMachines(world: World, kind: number): number {
  let have = 0;
  if (world.hasComponent(Machine)) {
    world.store(Machine).forEach((one) => (have += one.kind === kind ? 1 : 0));
  }
  return have;
}

/** A máquina mais perto daquele ponto, a menos de `reach`; ou -1. */
export function machineAt(world: World, x: number, y: number, reach: number, kind = -1): number {
  if (machinesOf(world) === 0) return -1;
  let found = -1;
  let nearest = reach;
  world.store(Machine).forEach((one, id) => {
    if (one.held || (kind >= 0 && one.kind !== kind)) return;
    const spot = world.store(Transform).get(id);
    const away = spot ? Math.hypot(spot.x - x, spot.y - y) : Infinity;
    if (away >= nearest) return;
    nearest = away;
    found = id;
  });
  return found;
}

export type MachineReply = 'placed' | 'water' | 'taken' | 'full' | 'locked' | 'mist';

export function placeMachine(world: World, kind: MachineId, x: number, y: number): MachineReply {
  if (!isOpen(world, kind)) return 'locked';
  if (countMachines(world, kind) >= machineInfo(kind).most) return 'full';
  const why = cannotStand(world, x, y);
  if (why) return why;
  const id = world.createEntity();
  world.store(Transform).set(id, { x, y, prevX: x, prevY: y });
  world.store(Machine).set(id, { kind, running: 0, rest: 0, uses: 0, rider: -1, held: false });
  makeNoise(world, 'thud', x, y, 0.5);
  return 'placed';
}

function cannotStand(world: World, x: number, y: number): MachineReply | null {
  if (misty(world, x, y)) return 'mist';
  if (isWaterAt(world.getResource(TerrainResource), x, y)) return 'water';
  if (machineAt(world, x, y, TOO_CLOSE) >= 0) return 'taken';
  // Nem escondida atrás do computador, nem enfiada numa árvore.
  const pieces = world.hasResource(SceneryResource) ? world.getResource(SceneryResource) : [];
  const crowded = pieces.some(
    (piece) =>
      Math.hypot(piece.x - x, piece.y - y) <
      (piece.kind === 'computer' ? BEHIND_THE_DESK : IN_A_TREE),
  );
  return crowded ? 'taken' : null;
}

export function grabMachine(world: World, id: number): boolean {
  const one = world.hasComponent(Machine) ? world.store(Machine).get(id) : undefined;
  if (one) one.held = true;
  return !!one;
}

export function moveMachine(world: World, id: number, x: number, y: number): void {
  const spot = world.store(Transform).get(id);
  if (!spot) return;
  const { width, height } = world.config;
  spot.prevX = spot.x = clamp(x, 8, width - 8);
  spot.prevY = spot.y = clamp(y, 8, height - 8);
}

/** Pousa. Se ali não dá, volta para de onde saiu. */
export function dropMachine(
  world: World,
  id: number,
  from: { x: number; y: number },
): MachineReply {
  const one = world.store(Machine).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot) return 'taken';
  const why = cannotStand(world, spot.x, spot.y);
  if (why) moveMachine(world, id, from.x, from.y);
  one.held = false;
  makeNoise(world, 'thud', spot.x, spot.y, 0.5);
  return why ?? 'placed';
}

/** De volta para a caixa. */
export function putAway(world: World, id: number): boolean {
  if (!world.hasComponent(Machine) || !world.store(Machine).has(id)) return false;
  world.destroyEntity(id);
  return true;
}

export const isRunning = (one: Machine): boolean => ALWAYS.has(one.kind) || one.running > 0;

const SOUND = {
  [MACHINE.music]: 'music',
  [MACHINE.swing]: 'creak',
  [MACHINE.fountain]: 'fizz',
  [MACHINE.fruiter]: 'vend',
  [MACHINE.door]: 'warp',
} as const;

export type Press = 'runs' | 'already' | 'empty' | 'still';

/** Alguém apertou: uma criatura, ou você. */
export function pressMachine(world: World, id: number): Press {
  const one = world.store(Machine).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot) return 'still';
  if (one.kind === MACHINE.fire || one.kind === MACHINE.incubator) return 'still';
  if (one.kind === MACHINE.fruiter && one.rest > 0) {
    makeNoise(world, 'key', spot.x, spot.y, 0.5);
    return 'empty';
  }
  if (one.running > 0 && one.kind !== MACHINE.swing) return 'already';
  one.running = RUNS[one.kind] ?? 1;
  one.uses += 1;
  const sound = SOUND[one.kind as keyof typeof SOUND];
  if (sound) makeNoise(world, sound, spot.x, spot.y);
  if (one.kind === MACHINE.fruiter) {
    one.rest = FRUIT_REST;
    spawnFruit(world, spot.x + 15, spot.y + 15, { toxic: false });
  }
  return 'runs';
}

/** O outro portal, ou -1. */
export function otherDoor(world: World, id: number): number {
  let other = -1;
  world.store(Machine).forEach((one, two) => {
    if (two !== id && one.kind === MACHINE.door && !one.held) other = two;
  });
  return other;
}

/** O quanto o fogo esquenta ali: 1 encostada, 0 longe. */
export function fireAt(world: World, x: number, y: number): number {
  if (machinesOf(world) === 0) return 0;
  let heat = 0;
  world.store(Machine).forEach((one, id) => {
    if (one.kind !== MACHINE.fire || one.held) return;
    const spot = world.store(Transform).get(id);
    if (spot) heat = Math.max(heat, 1 - Math.hypot(spot.x - x, spot.y - y) / FIRE_REACH);
  });
  return heat;
}

/** Para onde ela vai quando vai usar: a frente da máquina, ou em cima dela. */
export function standBy(world: World, id: number): { x: number; y: number } | null {
  const one = world.store(Machine).get(id);
  const spot = world.store(Transform).get(id);
  if (!one || !spot || one.held) return null;
  const off = one.kind === MACHINE.swing ? 3 : one.kind === MACHINE.door ? 4 : 13;
  return { x: spot.x + off, y: spot.y + off };
}

export interface MachineCard {
  id: number;
  kind: number;
  x: number;
  y: number;
  running: boolean;
  held: boolean;
  rider: number;
}

/** O que o desenho precisa saber de cada uma. */
export function readMachines(world: World): MachineCard[] {
  if (machinesOf(world) === 0) return [];
  const cards: MachineCard[] = [];
  world.store(Machine).forEach((one, id) => {
    const spot = world.store(Transform).get(id);
    if (!spot) return;
    const { kind, held, rider } = one;
    cards.push({ id, kind, x: spot.x, y: spot.y, running: isRunning(one), held, rider });
  });
  return cards;
}

/** Quem estava com uma na mão quando o jardim fechou não está mais. */
export function letGoOfMachines(world: World): void {
  if (world.hasComponent(Machine)) world.store(Machine).forEach((one) => (one.held = false));
}
