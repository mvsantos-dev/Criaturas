import { POSE, chemOf, clamp01, remedyInfo, subjects, type RemedyId } from '@core';
import { Transform, type System, type World } from '@engine';
import { Creature, Emotions, Memory, Mind, Needs, Personality } from '@creatures';
import { makeNoise } from '@world';
import { helps } from '../blood';
import { bloodOf, dose, illnessOf } from '../bloodCard';
import { engaged, go, pose } from '../company';
import { Herb, HerbTrip, PouchResource, herbNear, sowHerbs, strip } from '../herbs';

/**
 * QUEM SE CURA SOZINHA.
 *
 * Um chimpanzé com dor de barriga procura uma folha amarga que ele não come em dia
 * nenhum. Ninguém nasceu sabendo: alguém provou, passou, e os outros viram. Aqui é a
 * mesma coisa, com as mesmas três portas — provar, lembrar, olhar — e nenhuma delas é o
 * instinto. Um jardim em que a única que sabia da hortelã morreu tem de descobrir de novo.
 */
const LOOKS_EVERY = 40;
/** O que ela lembra de longe, e o que só acha se topar. */
const REMEMBERS = 460;
const STUMBLES = 190;
const ARRIVED = 15;
const TOO_LONG = 24;
const CHEWS = 1.8;
const DOSE = 0.75;
const WATCHING = 120;

export const subjectOf = (kind: number): string => subjects.thing(200 + kind);

const going: number[] = [];

export const herbSystem: System = {
  name: 'herbs',
  update(world, dt) {
    if (!world.hasResource(PouchResource) || !world.hasComponent(Herb)) return;
    sowHerbs(world);
    world.store(Herb).forEach((herb) => {
      if (herb.rest > 0) herb.rest = Math.max(0, herb.rest - dt);
    });

    going.length = 0;
    world.store(Creature).forEach((_tag, id) => {
      if (world.store(HerbTrip).has(id)) going.push(id);
      else if ((world.tick + id * 11) % LOOKS_EVERY === 0) look(world, id);
    });
    for (const id of going) walk(world, id, dt);
    // Quem morreu no caminho não chega.
    world.store(HerbTrip).forEach((_trip, id) => {
      if (!world.store(Creature).has(id)) world.store(HerbTrip).remove(id);
    });
  },
};

/** Doente, com dor, e sem coisa pior acontecendo: o que há por aqui? */
function look(world: World, id: number): void {
  const at = world.store(Transform).get(id);
  const memory = world.store(Memory).get(id);
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  if (!at || !memory || !needs || !emotions || !mind) return;
  const ill = illnessOf(world, id);
  if (!ill && emotions.pain < 0.35) return;
  if (needs.hunger > 0.85 || needs.thirst > 0.85 || mind.intent === 'flee') return;
  if (engaged(world, id)) return;
  // Já tem remédio no corpo: agora é esperar.
  const { level } = bloodOf(world, id);
  const taken = (kind: number): boolean => level[chemOf(kind)]! > 0.3;
  const known = (kind: number): number => memory.valenceOf(subjectOf(kind));

  let herb = herbNear(
    world,
    at.x,
    at.y,
    REMEMBERS,
    (kind) => known(kind) > 0.15 && !taken(kind) && helps(world, id, kind as RemedyId),
  );
  if (herb < 0) {
    // Não conhece nada que sirva. A curiosa prova o que aparecer; as outras, só no aperto.
    const nerve = (world.store(Personality).get(id)?.curiosity ?? 0.5) + (ill?.strength ?? 0.3);
    if (nerve < 0.75) return;
    herb = herbNear(
      world,
      at.x,
      at.y,
      STUMBLES,
      (kind) => !taken(kind) && Math.abs(known(kind)) < 0.15,
    );
  }
  if (herb >= 0) world.store(HerbTrip).set(id, { herb, age: 0, chewing: -1 });
}

function walk(world: World, id: number, dt: number): void {
  const store = world.store(HerbTrip);
  const trip = store.get(id)!;
  const herb = world.store(Herb).get(trip.herb);
  const there = world.store(Transform).get(trip.herb);
  const at = world.store(Transform).get(id);
  const mind = world.store(Mind).get(id);
  trip.age += dt;
  if (!herb || !there || !at || !mind || mind.intent === 'flee' || trip.age > TOO_LONG) {
    store.remove(id);
    return;
  }
  if (trip.chewing >= 0) {
    trip.chewing += dt;
    go(world, id, at.x, at.y, 'search');
    pose(world, id, POSE.eat, 0.6);
    if (trip.chewing >= CHEWS) {
      store.remove(id);
      ate(world, id, herb.kind as RemedyId, at);
    }
    return;
  }
  if (herb.rest > 0) {
    store.remove(id);
    return;
  }
  if (Math.hypot(there.x - at.x, there.y - at.y) > ARRIVED) {
    go(world, id, there.x, there.y, 'search');
    return;
  }
  strip(world, trip.herb);
  trip.chewing = 0;
}

/** Comeu a folha: o corpo recebe, e a cabeça tira a sua conclusão. */
function ate(world: World, id: number, kind: RemedyId, at: { x: number; y: number }): void {
  const good = helps(world, id, kind);
  dose(world, id, chemOf(kind), DOSE);
  makeNoise(world, 'gulp', at.x, at.y, 0.7);
  const { name } = remedyInfo(kind);
  const memory = world.store(Memory).get(id);
  const knew = (memory?.valenceOf(subjectOf(kind)) ?? 0) > 0.15;
  memory?.record(subjectOf(kind), good ? 0.8 : -0.25, good ? 0.6 : 0.3);
  if (memory && !knew) {
    memory.addEpisode({
      text: good ? `Descobri que ${name} me faz bem` : `Provei ${name}, e não adiantou`,
      valence: good ? 0.7 : -0.2,
      intensity: good ? 0.8 : 0.35,
      emotion: good ? 'alívio' : 'dúvida',
      tick: world.tick,
      x: at.x,
      y: at.y,
      actor: null,
    });
  }
  if (!good) return;
  world.store(Creature).forEach((_tag, other) => {
    if (other === id) return;
    const spot = world.store(Transform).get(other);
    if (!spot || Math.hypot(spot.x - at.x, spot.y - at.y) > WATCHING) return;
    world.store(Memory).get(other)?.record(subjectOf(kind), 0.6, 0.3);
  });
}

// --- VOCÊ DÁ -----------------------------------------------------------------------

export type GiveReply = 'took' | 'needless' | 'refused' | 'empty';

/** A folha do seu bolso, na boca dela. */
export function giveRemedy(world: World, id: number, kind: RemedyId, slot: number): GiveReply {
  const { leaves } = world.getResource(PouchResource);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const mind = world.store(Mind).get(id);
  const at = world.store(Transform).get(id);
  if (!emotions || !memory || !mind || !at) return 'refused';
  if ((leaves[slot] ?? 0) <= 0) return 'empty';
  const bond = memory.valenceOf(subjects.player());
  if (bond < -0.35 && emotions.fear > 0.3) return 'refused';
  leaves[slot]! -= 1;
  const good = helps(world, id, kind);
  dose(world, id, chemOf(kind), DOSE + 0.1);
  makeNoise(world, 'gulp', at.x, at.y);
  pose(world, id, POSE.eat, 1.2);
  mind.commitment = Math.max(mind.commitment, 1);
  if (!good) return 'needless';
  bloodOf(world, id).given = kind;
  memory.record(subjectOf(kind), 0.8, 0.5);
  memory.record(subjects.player(), 0.8, 0.3);
  emotions.trust = clamp01(emotions.trust + 0.08);
  mind.affection = Math.max(mind.affection, 1.6);
  return 'took';
}
