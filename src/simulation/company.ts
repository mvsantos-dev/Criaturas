import { POSE } from '@core';
import { defineComponent, type World } from '@engine';
import { Behavior, Carried, Emotions, Mind, Needs } from '@creatures';
import { Touch } from './ballPlay';
import { isParting } from './age';
import { inTheCage } from './captivity';
import { HerbTrip } from './herbs';
import { Visit } from './machines';
import { orderOf } from './orders';
import { pleaOf } from './pleas';

/**
 * ENTRE ELAS.
 *
 * Duas criaturas se encontravam, um número subia, e cada uma ia para o seu lado. Aqui
 * moram as cenas que duas fazem JUNTAS — com papéis, com vez, com fim:
 *
 * - o PEGA-PEGA: uma corre, a outra pega, e a vez troca;
 * - o CONSOLO: alguém está mal, e quem gosta dela larga tudo e vai abraçar;
 * - o TAPA DE TÉDIO, que no jogo de 1996 era como uma Norn aborrecida passava o tempo.
 *   Quem leva responde, chora — e às vezes quem deu volta para pedir desculpa.
 *
 * E as duas que vêm dos LAÇOS (`ties`): encarar a rival, e imitar quem se admira.
 *
 * As duas guardam a mesma cena, cada uma do seu lado. Se uma sai — com fome, com medo,
 * no seu colo — acabou para as duas.
 */
export type Scene = 'tag' | 'hug' | 'spat' | 'duel' | 'mimic';

export interface Company {
  scene: Scene;
  with: number;
  /** No pega-pega, está com ela. No consolo, é ela quem consola. No tapa, é ela quem dá. */
  lead: boolean;
  /** Segundos nesta cena, e neste momento dela. */
  age: number;
  clock: number;
  /** Quantas vezes já pegou; ou em que passo a cena está. */
  turn: number;
  /** De que lado ela foge. */
  side: number;
}

export const Company = defineComponent<Company>('Company');

/** O que ela larga sem pena quando aparece coisa melhor. */
export const OPEN: ReadonlySet<string> = new Set([
  'wander',
  'watch',
  'sunbathe',
  'socialize',
  'follow',
  'play',
]);

export const companyOf = (world: World, id: number): Company | undefined =>
  world.hasComponent(Company) ? world.store(Company).get(id) : undefined;

/** Ela está livre, e bem, para uma cena? */
export function free(world: World, id: number): boolean {
  const mind = world.store(Mind).get(id);
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const behavior = world.store(Behavior).get(id);
  if (!mind || !needs || !emotions || !behavior) return false;
  return (
    OPEN.has(mind.intent) &&
    behavior.pose === POSE.none &&
    needs.hunger < 0.6 &&
    needs.thirst < 0.6 &&
    needs.energy > 0.25 &&
    emotions.fear < 0.4 &&
    emotions.pain < 0.3 &&
    !engaged(world, id)
  );
}

/** Tem outra coisa mandando nela. */
export const engaged = (world: World, id: number): boolean =>
  busy(world, id) ||
  (world.hasComponent(Visit) && world.store(Visit).has(id)) ||
  (world.hasComponent(HerbTrip) && world.store(HerbTrip).has(id));

/** O mesmo, sem contar a máquina que ela está usando. */
export function busy(world: World, id: number): boolean {
  return (
    world.store(Company).has(id) ||
    isParting(world, id) ||
    inTheCage(world, id) ||
    orderOf(world, id) !== 0 ||
    pleaOf(world, id) !== 0 ||
    (world.hasComponent(Carried) && world.store(Carried).has(id)) ||
    (world.hasComponent(Touch) && world.store(Touch).has(id))
  );
}

/** Alguma coisa grande demais apareceu no meio da cena. */
export function called(world: World, id: number, scene: Scene): boolean {
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  if (!needs || !emotions || !mind) return true;
  if (needs.hunger > 0.78 || needs.thirst > 0.78 || needs.health < 0.2) return true;
  if (inTheCage(world, id) || orderOf(world, id) !== 0) return true;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return true;
  // No consolo o medo é o assunto, e não o motivo para sair correndo.
  return scene !== 'hug' && (emotions.fear > 0.6 || mind.intent === 'flee');
}

export function begin(world: World, scene: Scene, lead: number, other: number): void {
  const store = world.store(Company);
  const side = world.rng.chance(0.5) ? 1 : -1;
  const both = { scene, age: 0, clock: 0, turn: 0, side };
  store.set(lead, { ...both, with: other, lead: true });
  store.set(other, { ...both, with: lead, lead: false });
}

export function end(world: World, id: number, other: number): void {
  const store = world.store(Company);
  for (const one of [id, other]) {
    if (!store.has(one)) continue;
    store.remove(one);
    const mind = world.store(Mind).get(one);
    if (mind) mind.commitment = 0;
  }
}

export function pose(world: World, id: number, which: number, seconds: number): void {
  const behavior = world.store(Behavior).get(id);
  if (!behavior) return;
  if (behavior.pose !== which) behavior.elapsed = 0;
  behavior.pose = which;
  behavior.duration = seconds;
}

export function go(
  world: World,
  id: number,
  x: number,
  y: number,
  intent: Mind['intent'] = 'play',
): void {
  const mind = world.store(Mind).get(id);
  if (!mind) return;
  mind.intent = intent;
  mind.targetEntity = -1;
  mind.targetX = x;
  mind.targetY = y;
  mind.commitment = 0.5;
  mind.pause = 0;
}
