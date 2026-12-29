import { POSE, clamp01, subjects } from '@core';
import { Transform, type System, type World } from '@engine';
import {
  Behavior,
  Bio,
  Bond,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Nest,
} from '@creatures';
import { LAST_WHILE, Parting, isParting } from './age';
import { free, go, pose } from './company';
import { chronicle } from './chronicle';
import { moment } from './moments';
import { personOf } from './registry';

/**
 * A DESPEDIDA.
 *
 * Quem chegava ao fim da vida andava, comia, brincava — e no tique seguinte não estava
 * mais ali. A morte de velhice, que é a única justa do jardim, era a que menos se via.
 *
 * Agora há um último tempo. Ela volta para o canto dela e se deita; quem mais gosta dela
 * vem e fica ao lado; e você é avisado a tempo de ir também. Não dá para impedir. Dá
 * para não deixar que seja sozinha — e isso fica escrito na vida dela.
 */
const BEDSIDE = 17;
const NEAR_ENOUGH = 26;
/** Longe demais para uma velha: fica onde está. */
const HOME_WITHIN = 260;

/** Quem esteve com ela no fim, para a história: `''` se foi sozinha. */
export function besideAtTheEnd(world: World, id: number): string {
  const parting = world.hasComponent(Parting) ? world.store(Parting).get(id) : undefined;
  if (!parting) return '';
  const friend = here(world, id, parting) ? world.store(Identity).get(parting.friend)?.name : null;
  if (friend && parting.you) return `${friend} e você estavam com ela.`;
  if (friend) return `${friend} estava com ela.`;
  return parting.you ? 'Você estava com ela.' : '';
}

function here(world: World, id: number, parting: Parting): boolean {
  const mine = world.store(Transform).get(id);
  const theirs = parting.friend >= 0 ? world.store(Transform).get(parting.friend) : undefined;
  return !!mine && !!theirs && Math.hypot(theirs.x - mine.x, theirs.y - mine.y) < NEAR_ENOUGH * 1.6;
}

const ending: number[] = [];

export const partingSystem: System = {
  name: 'parting',
  update(world, dt) {
    if (!world.hasComponent(Parting)) return;
    const store = world.store(Parting);
    ending.length = 0;
    world.store(Creature).forEach((_tag, id) => {
      const bio = world.store(Bio).get(id);
      if (bio && bio.lifespan - bio.age < LAST_WHILE) ending.push(id);
      // Um milagre a devolveu à vida: levanta e segue.
      else if (store.has(id)) store.remove(id);
    });
    for (const id of ending) {
      const parting = store.get(id) ?? start(world, id);
      if (parting) lie(world, id, parting, dt);
    }
  },
};

function start(world: World, id: number): Parting | null {
  const at = world.store(Transform).get(id);
  if (!at) return null;
  const nest = world.store(Nest).get(id);
  const home =
    nest && nest.attachment > 0.15 && Math.hypot(nest.x - at.x, nest.y - at.y) < HOME_WITHIN;
  const parting: Parting = {
    age: 0,
    x: home ? nest.x : at.x,
    y: home ? nest.y : at.y,
    friend: -1,
    you: false,
  };
  world.store(Parting).set(id, parting);
  const name = world.store(Identity).get(id)?.name ?? 'Ela';
  chronicle(world, 'despedida', `${name} está muito velhinha, e foi se deitar`);
  moment(world, {
    kind: 'parting',
    title: `${name} está se despedindo`,
    text: 'Ela viveu tudo. Fique um pouco com ela.',
    who: id,
  });
  return parting;
}

function lie(world: World, id: number, parting: Parting, dt: number): void {
  parting.age += dt;
  const at = world.store(Transform).get(id)!;
  const mind = world.store(Mind).get(id);
  const emotions = world.store(Emotions).get(id);
  const needs = world.store(Needs).get(id);
  if (!mind || !emotions || !needs) return;
  // Não há mais nada que assuste, nem que falte.
  emotions.fear = Math.max(0, emotions.fear - 0.3 * dt);
  emotions.pain = Math.max(0, emotions.pain - 0.2 * dt);
  needs.hunger = Math.min(needs.hunger, 0.8);
  needs.thirst = Math.min(needs.thirst, 0.8);
  if (mind.affection > 0 && !parting.you) {
    parting.you = true;
    world.store(Memory).get(id)?.addEpisode({
      text: 'Você ficou comigo no fim',
      valence: 1,
      intensity: 1,
      emotion: 'paz',
      tick: world.tick,
      x: at.x,
      y: at.y,
      actor: null,
    });
  }
  const far = Math.hypot(parting.x - at.x, parting.y - at.y);
  // Se o caminho não deixa, aqui mesmo serve.
  if (far > 18 && parting.age < LAST_WHILE * 0.45) go(world, id, parting.x, parting.y, 'shelter');
  else {
    go(world, id, at.x, at.y, 'sleep');
    emotions.happiness = clamp01(emotions.happiness + (parting.friend >= 0 ? 0.03 : 0.01) * dt);
  }
  accompany(world, id, parting, at);
}

/** Quem mais gosta dela vem, e fica. */
function accompany(world: World, id: number, parting: Parting, at: { x: number; y: number }): void {
  if (parting.friend < 0 || !world.store(Creature).has(parting.friend)) {
    parting.friend = -1;
    if (world.tick % 20 === 0) parting.friend = dearest(world, id);
    if (parting.friend < 0) return;
  }
  const friend = parting.friend;
  const mind = world.store(Mind).get(friend);
  const spot = world.store(Transform).get(friend);
  const needs = world.store(Needs).get(friend);
  const behavior = world.store(Behavior).get(friend);
  if (!mind || !spot || !needs || !behavior) return;
  if (needs.hunger > 0.85 || needs.thirst > 0.85 || mind.intent === 'flee') {
    parting.friend = -1;
    return;
  }
  const side = spot.x < at.x ? -1 : 1;
  const distance = Math.hypot(spot.x - at.x, spot.y - at.y);
  if (distance > NEAR_ENOUGH) go(world, friend, at.x + side * BEDSIDE, at.y + 4, 'socialize');
  else {
    go(world, friend, spot.x, spot.y, 'socialize');
    pose(world, friend, POSE.sit, 1);
  }
}

function dearest(world: World, id: number): number {
  const at = world.store(Transform).get(id);
  if (!at) return -1;
  const self = personOf(world, id);
  let best = -1;
  let most = 0.2;
  world.store(Creature).forEach((_tag, other) => {
    if (other === id || !free(world, other) || isParting(world, other)) return;
    const spot = world.store(Transform).get(other);
    if (!spot || Math.hypot(spot.x - at.x, spot.y - at.y) > 520) return;
    const person = personOf(world, other);
    const kin =
      self && person && (person.parentA === self.serial || person.parentB === self.serial);
    const fond =
      (world.store(Memory).get(other)?.valenceOf(subjects.creature(id)) ?? 0) +
      (world.store(Bond).get(other)?.friend === id ? 0.5 : 0) +
      (kin ? 0.35 : 0);
    if (fond > most) {
      most = fond;
      best = other;
    }
  });
  return best;
}
