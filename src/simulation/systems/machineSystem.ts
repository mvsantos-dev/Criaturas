import { MACHINE, POSE, clamp01, machineInfo, subjects, type MachineId } from '@core';
import { Transform, type System, type World } from '@engine';
import { Creature, Emotions, Memory, Mind, Needs, Personality, Behavior } from '@creatures';
import { DayNightResource, TerrainResource, isWaterAt, makeNoise } from '@world';
import { chillOf } from '../climate';
import { OPEN, busy, engaged, go, pose } from '../company';
import { discover } from '../discoveries';
import { dreadCard, dreadOf } from '../dread';
import {
  MUSIC_REACH,
  Machine,
  Visit,
  machinesOf,
  otherDoor,
  pressMachine,
  standBy,
  startVisit,
} from '../machines';

/**
 * ELAS E AS MÁQUINAS.
 *
 * Ninguém manda. Quem está entediada olha em volta e vê um balanço; quem está com sede
 * longe do lago se lembra do bebedouro; quem está com frio vai para perto do fogo. O
 * que decide é a mesma coisa de sempre: o que falta nela, o quanto ela já gostou
 * daquilo, e a distância.
 *
 * E a vitrola é diferente das outras: uma aperta, e quem estiver por perto vem dançar.
 */
const LOOKS_EVERY = 30;
const REACH = 330;
/** Quanto dura um pedaço de música, em segundos. */
const PHRASE = 3;
const WORTH = 0.3;
/** O corpo para um pouco antes do ponto: chegar é estar ao alcance do braço. */
const ARRIVED = 15;
const GIVES_UP = 26;
/** Quanto tempo ela fica em cada uma. */
const STAYS: Readonly<Record<number, number>> = {
  [MACHINE.music]: 16,
  [MACHINE.swing]: 9,
  [MACHINE.fountain]: 6,
  [MACHINE.fire]: 12,
  [MACHINE.fruiter]: 1.4,
  [MACHINE.incubator]: 3,
  [MACHINE.door]: 0.7,
};
const DANCE: readonly number[] = [POSE.cheer, POSE.shake, POSE.roll, POSE.stretch];

const SEEKING: Readonly<Record<string, number>> = {
  seekWater: MACHINE.fountain,
  seekFood: MACHINE.fruiter,
};

const visitors: number[] = [];

export const machineSystem: System = {
  name: 'machine',
  update(world, dt) {
    if (machinesOf(world) === 0) return;
    const machines = world.store(Machine);
    machines.forEach((one, id) => {
      const was = one.running;
      one.running = Math.max(0, one.running - dt);
      // O disco toca enquanto a vitrola gira, e não só quando alguém dá corda.
      if (
        one.kind === MACHINE.music &&
        Math.ceil(was / PHRASE) !== Math.ceil(one.running / PHRASE)
      ) {
        const spot = world.store(Transform).get(id);
        if (spot && one.running > PHRASE) makeNoise(world, 'music', spot.x, spot.y, 0.9);
      }
      one.rest = Math.max(0, one.rest - dt);
      if (one.rider >= 0 && world.store(Visit).get(one.rider)?.machine !== id) one.rider = -1;
      if (one.kind === MACHINE.music && one.running > 0) invite(world, id);
    });

    visitors.length = 0;
    world.store(Creature).forEach((_tag, id) => {
      if ((world.tick + id * 11) % LOOKS_EVERY === 0) visitors.push(id);
    });
    for (const id of visitors) consider(world, id);

    const visits = world.store(Visit);
    if (visits.size === 0) return;
    visitors.length = 0;
    visits.forEach((_one, id) => visitors.push(id));
    for (const id of visitors) attend(world, id, dt);
  },
};

function free(world: World, id: number): boolean {
  const mind = world.store(Mind).get(id);
  const emotions = world.store(Emotions).get(id);
  const behavior = world.store(Behavior).get(id);
  if (!mind || !emotions || !behavior) return false;
  return (
    (OPEN.has(mind.intent) || SEEKING[mind.intent] !== undefined) &&
    behavior.pose === POSE.none &&
    emotions.fear < 0.45 &&
    emotions.pain < 0.3 &&
    !engaged(world, id)
  );
}

/** Alguma máquina ali perto resolve o que falta nela? */
function consider(world: World, id: number): void {
  if (!free(world, id)) return;
  const here = world.store(Transform).get(id)!;
  let best = -1;
  let score = WORTH;
  world.store(Machine).forEach((one, machine) => {
    const spot = world.store(Transform).get(machine);
    if (!spot || one.held) return;
    const away = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (away > REACH) return;
    const want = wants(world, id, one, machine) - (away / REACH) * 0.25;
    if (want > score) {
      score = want;
      best = machine;
    }
  });
  if (best >= 0) startVisit(world, id, best);
}

function wants(world: World, id: number, one: Machine, machine: number): number {
  const needs = world.store(Needs).get(id)!;
  const emotions = world.store(Emotions).get(id)!;
  const traits = world.store(Personality).get(id);
  const intent = world.store(Mind).get(id)!.intent;
  const seeking = SEEKING[intent];
  // Quem já saiu atrás de água não para para dançar.
  if (seeking !== undefined && seeking !== one.kind) return 0;
  const taste =
    world
      .store(Memory)
      .get(id)
      ?.valenceOf(subjects.thing(machineThing(one.kind))) ?? 0;
  const habit = 0.8 + taste * 0.4;
  switch (one.kind) {
    case MACHINE.swing:
      return one.rider >= 0 ? 0 : needs.play * (0.55 + (traits?.playfulness ?? 0.5) * 0.6) * habit;
    case MACHINE.music:
      return one.running > 0
        ? 0
        : (needs.play * 0.5 + emotions.loneliness * 0.5 + (traits?.sociability ?? 0.5) * 0.15) *
            habit;
    case MACHINE.fountain:
      return needs.thirst > 0.35 ? needs.thirst * 1.35 * habit : 0;
    case MACHINE.fruiter:
      return one.rest <= 0 && needs.hunger > 0.4 ? needs.hunger * 1.15 * habit : 0;
    case MACHINE.fire: {
      const night = world.hasResource(DayNightResource)
        ? world.getResource(DayNightResource).darkness
        : 0;
      return Math.max(0, -chillOf(world, id)) * 2.4 + night * emotions.fear * 0.8;
    }
    case MACHINE.door:
      // Uma curiosidade, e não um meio de transporte.
      return otherDoor(world, machine) >= 0 && (world.tick >> 6) % 9 === id % 9
        ? (traits?.curiosity ?? 0.5) * 0.75 * habit
        : 0;
    default:
      return 0;
  }
}

/** O número da máquina na memória dela, longe dos números dos objetos. */
export const machineThing = (kind: number): number => 200 + kind;

function leave(world: World, id: number): void {
  const visit = world.store(Visit).get(id);
  const one = visit && world.store(Machine).get(visit.machine);
  if (one?.rider === id) one.rider = -1;
  world.store(Visit).remove(id);
  const mind = world.store(Mind).get(id);
  if (mind) mind.commitment = 0;
  const behavior = world.store(Behavior).get(id);
  if (behavior && DANCE.includes(behavior.pose)) behavior.pose = POSE.none;
}

/** Tocou música: quem está livre e perto vem. */
function invite(world: World, machine: number): void {
  if (world.tick % 12 !== 0) return;
  const spot = world.store(Transform).get(machine);
  const one = world.store(Machine).get(machine)!;
  if (!spot || one.running < 4) return;
  world.store(Creature).forEach((_tag, id) => {
    const at = world.store(Transform).get(id);
    if (!at || Math.hypot(at.x - spot.x, at.y - spot.y) > MUSIC_REACH) return;
    if (SEEKING[world.store(Mind).get(id)?.intent ?? ''] === undefined && free(world, id)) {
      startVisit(world, id, machine);
    }
  });
}

function interrupted(world: World, id: number, kind: number): boolean {
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  if (!needs || !emotions || !world.store(Creature).has(id)) return true;
  if (busy(world, id)) return true;
  if (needs.hunger > 0.8 && kind !== MACHINE.fruiter) return true;
  if (needs.thirst > 0.8 && kind !== MACHINE.fountain) return true;
  return emotions.fear > 0.6 && kind !== MACHINE.fire;
}

function attend(world: World, id: number, dt: number): void {
  const visit = world.store(Visit).get(id)!;
  const one = world.store(Machine).get(visit.machine);
  const place = one && standBy(world, visit.machine);
  if (!one || !place || interrupted(world, id, one.kind)) return leave(world, id);
  const here = world.store(Transform).get(id)!;
  visit.age += dt;

  if (visit.using < 0) {
    if (visit.age > GIVES_UP) return leave(world, id);
    // Alguém subiu antes: ela espera a vez olhando, ou desiste.
    if (one.kind === MACHINE.swing && one.rider >= 0 && one.rider !== id) return leave(world, id);
    // Quem vem dançar faz roda; não sobe na vitrola.
    const ring = one.kind === MACHINE.music && one.running > 0 ? circle(id) : { x: 0, y: 0 };
    const x = place.x + ring.x;
    const y = place.y + ring.y;
    go(world, id, x, y);
    const near = Math.hypot(here.x - x, here.y - y);
    if (near > ARRIVED && !(near < 26 && (world.store(Mind).get(id)?.blocked ?? 0) > 0.5)) return;
    visit.using = 0;
    arrive(world, id, visit.machine, one);
    if (!world.store(Visit).has(id)) return;
  }
  visit.using += dt;
  go(world, id, here.x, here.y);
  enjoy(world, id, visit, one, dt);
  const over =
    visit.using > (STAYS[one.kind] ?? 4) || (one.kind === MACHINE.music && one.running <= 0);
  if (over) leave(world, id);
}

const circle = (id: number): { x: number; y: number } => {
  const angle = (id * 2.399) % (Math.PI * 2);
  const far = 24 + (id % 3) * 11;
  return { x: Math.cos(angle) * far, y: Math.sin(angle) * far };
};

/** Chegou, e aperta. É aqui que ela descobre o que aquilo faz. */
function arrive(world: World, id: number, machine: number, one: Machine): void {
  const memory = world.store(Memory).get(id);
  const spot = world.store(Transform).get(machine)!;
  const thing = subjects.thing(machineThing(one.kind));
  const first = memory?.valenceOf(thing) === 0;
  if (one.kind === MACHINE.swing) one.rider = id;
  if (one.kind === MACHINE.door) return through(world, id, machine);
  pose(world, id, POSE.push, 0.7);
  const press = pressMachine(world, machine);
  if (press === 'empty') {
    memory?.record(thing, -0.2, 0.05);
    pose(world, id, POSE.sigh, 1.4);
    return leave(world, id);
  }
  memory?.record(thing, 0.8, 0.25);
  discover(world, `machine:${one.kind}`, id);
  if (first) {
    memory?.addEpisode({
      text: LEARNED[one.kind] ?? 'Mexi numa máquina',
      valence: 0.7,
      intensity: 0.7,
      emotion: 'curiosidade',
      tick: world.tick,
      x: spot.x,
      y: spot.y,
      actor: machineInfo(one.kind as MachineId).name,
    });
  }
}

const LEARNED: Readonly<Record<number, string>> = {
  [MACHINE.music]: 'Dancei com a vitrola',
  [MACHINE.swing]: 'Descobri o balanço, e não queria descer',
  [MACHINE.fountain]: 'Apertei um botão e saiu água',
  [MACHINE.fire]: 'Me esquentei na fogueira',
  [MACHINE.fruiter]: 'Apertei um botão e caiu uma fruta',
  [MACHINE.door]: 'Entrei no portal e saí longe',
};

function through(world: World, id: number, machine: number): void {
  const other = otherDoor(world, machine);
  const way = other >= 0 ? standBy(world, other) : null;
  const here = world.store(Transform).get(id)!;
  pressMachine(world, machine);
  if (!way) {
    pose(world, id, POSE.ponder, 1.6);
    return leave(world, id);
  }
  // Sai pela frente do outro, e nunca dentro do lago.
  const terrain = world.getResource(TerrainResource);
  const out = [14, 22, 6, 0].find((off) => !isWaterAt(terrain, way.x + off, way.y + off)) ?? 0;
  here.prevX = here.x = way.x + out;
  here.prevY = here.y = way.y + out;
  makeNoise(world, 'warp', here.x, here.y);
  discover(world, `machine:${MACHINE.door}`, id);
  const memory = world.store(Memory).get(id);
  memory?.record(subjects.thing(machineThing(MACHINE.door)), 0.4, 0.2);
  const text = LEARNED[MACHINE.door]!;
  if (!memory?.episodes.some((one) => one.text === text)) {
    memory?.addEpisode({
      text,
      valence: 0.5,
      intensity: 0.75,
      emotion: 'espanto',
      tick: world.tick,
      x: here.x,
      y: here.y,
      actor: 'portal',
    });
  }
  leave(world, id);
  pose(world, id, POSE.perk, 1.5);
}

/** O que aquilo faz por ela, enquanto ela está ali. */
function enjoy(world: World, id: number, visit: Visit, one: Machine, dt: number): void {
  const needs = world.store(Needs).get(id)!;
  const emotions = world.store(Emotions).get(id)!;
  const please = (joy: number): void => {
    emotions.happiness = clamp01(emotions.happiness + joy * dt);
  };
  const act = (which: number, seconds: number): void => {
    if (world.store(Behavior).get(id)?.pose === POSE.none) pose(world, id, which, seconds);
  };
  switch (one.kind) {
    case MACHINE.swing:
      if (one.running <= 0) pressMachine(world, visit.machine);
      act(POSE.cheer, 1.6);
      needs.play = clamp01(needs.play - 0.09 * dt);
      please(0.04);
      break;
    case MACHINE.music:
      act(DANCE[(id + Math.floor(visit.using / 2.2)) % DANCE.length]!, 1.6);
      needs.play = clamp01(needs.play - 0.035 * dt);
      emotions.loneliness = clamp01(emotions.loneliness - 0.05 * dt);
      // Música espanta assombro: até quem morre de medo de você esquece um pouco.
      if (dreadOf(world, id) > 0) dreadCard(world, id).level *= 1 - 0.02 * dt;
      please(0.03);
      break;
    case MACHINE.fountain:
      if (one.running <= 0) pressMachine(world, visit.machine);
      act(POSE.eat, 0.8);
      needs.thirst = clamp01(needs.thirst - 0.16 * dt);
      if (needs.thirst < 0.04) visit.using = Infinity;
      break;
    case MACHINE.fire:
      act(visit.using > 2 ? POSE.sit : POSE.stretch, 2);
      emotions.fear = clamp01(emotions.fear - 0.05 * dt);
      please(0.015);
      break;
    default:
      break;
  }
}
