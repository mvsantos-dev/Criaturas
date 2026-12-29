import { MEANING, POSE, clamp01, subjects } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import { Behavior, Bond, Carried, Creature, Emotions, Memory, Mind, Personality } from '@creatures';
import { inTheCage } from './captivity';
import { runFrom } from './faith';
import { PlayerResource } from './player';
import { utter } from './systems/tongueSystem';

/**
 * O PAVOR DE VOCÊ.
 *
 * O medo é do instante: sobe com o susto e passa com o sossego. Isto é o que fica
 * depois que ele passa, e tem dono. Uma criatura pode estar tranquila no meio do mato
 * e, só de ver a sua mão chegar, esconder o rosto.
 *
 * É o avesso do espanto (`faith`), e os dois somam numa coisa que incomoda: quem tem
 * pavor OBEDECE. Vai aonde você manda, tremendo; deixa coisas no chão para ver se
 * você se acalma. Funciona. E ela nunca mais encosta a cabeça na sua mão por vontade
 * própria, até o pavor gastar — o que leva um dia de jardim sem você bater em ninguém.
 */
export interface Dread {
  /** 0..1. */
  level: number;
  /** Tapas seguidos, e há quantos segundos foi o último. */
  spree: number;
  calm: number;
  /** Quantos rugidos já ouviu: até susto cansa. */
  roars: number;
  /** Cócegas seguidas. Demais, irrita. */
  tickles: number;
  /** Segundos até reagir de novo à sua mão. */
  again: number;
}
export const Dread = defineComponent<Dread>('Dread');

/** A partir daqui ela obedece por medo, e se encolhe quando você passa. */
export const COWED = 0.45;
/** Em quantos segundos de paz o pavor cai a um terço. */
const FADES = 420;
/** Um tapa depois do outro só é seguido se for logo. */
const SPREE = 9;
const FLINCH = 58;
/** Com a pedra ou o rugido na mão, a mão assusta de mais longe. */
const MENACE = 1.8;

export function dreadCard(world: World, id: number): Dread {
  const store = world.store(Dread);
  let dread = store.get(id);
  if (!dread) {
    dread = { level: 0, spree: 0, calm: 0, roars: 0, tickles: 0, again: 0 };
    store.set(id, dread);
  }
  return dread;
}

export const dreadOf = (world: World, id: number): number =>
  world.hasComponent(Dread) ? (world.store(Dread).get(id)?.level ?? 0) : 0;

export function terrify(world: World, id: number, amount: number): void {
  if (!world.hasComponent(Dread)) return;
  const dread = dreadCard(world, id);
  // Os últimos degraus são os mais difíceis: ninguém tem pavor total de um tapa.
  dread.level = clamp01(dread.level + amount * (1 - dread.level * 0.55));
}

/**
 * QUEM VIU.
 *
 * Bater em uma é bater nas que estão olhando, um pouco. A amiga de quem apanhou sente
 * mais, e fica com raiva; e quem não suporta a outra... não fica tão triste assim.
 */
export function onlookers(
  world: World,
  x: number,
  y: number,
  victim: number,
  weight: number,
  reach = 150,
): void {
  const transforms = world.store(Transform);
  world.store(Creature).forEach((_tag, id) => {
    if (id === victim) return;
    const spot = transforms.get(id);
    const emotions = world.store(Emotions).get(id);
    const mind = world.store(Mind).get(id);
    if (!spot || !emotions || !mind || mind.intent === 'sleep') return;
    const away = Math.hypot(spot.x - x, spot.y - y);
    if (away > reach) return;
    const near = 1 - (away / reach) * 0.6;
    const bond = world.hasComponent(Bond) ? world.store(Bond).get(id) : undefined;
    const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
    const close = bond?.friend === victim ? 1.8 : bond?.rival === victim ? 0.35 : 1;
    const felt = weight * near * close;
    emotions.fear = clamp01(emotions.fear + 0.16 * felt * (1.4 - brave));
    if (close > 1) emotions.anger = clamp01(emotions.anger + 0.15 * felt * brave);
    if (close < 1) emotions.happiness = clamp01(emotions.happiness + 0.04);
    terrify(world, id, 0.05 * felt);
    world
      .store(Memory)
      .get(id)
      ?.record(subjects.player(), -0.45, 0.07 * felt);
    mind.attention = Math.max(mind.attention, 2);
    mind.surprise = Math.max(mind.surprise, 0.8 * near);
  });
}

export const dreadSystem: System = {
  name: 'dread',
  update(world, dt) {
    if (!world.hasComponent(Dread)) return;
    const dreads = world.store(Dread);
    if (dreads.size === 0) return;
    const you = world.getResource(PlayerResource);
    dreads.forEach((dread, id) => {
      dread.level = Math.max(0, dread.level - (dread.level * dt) / FADES);
      dread.roars = Math.max(0, dread.roars - dt / 60);
      dread.calm += dt;
      if (dread.calm > SPREE) {
        dread.spree = 0;
        dread.tickles = 0;
      }
      dread.again = Math.max(0, dread.again - dt);
      if (dread.level < COWED || dread.again > 0 || !you.present) return;
      flinch(world, id, dread, you);
    });
  },
};

/** A sua mão chegou perto de quem tem pavor dela. */
function flinch(
  world: World,
  id: number,
  dread: Dread,
  you: { x: number; y: number; menace?: boolean },
): void {
  const here = world.store(Transform).get(id);
  const mind = world.store(Mind).get(id);
  const behavior = world.store(Behavior).get(id);
  const emotions = world.store(Emotions).get(id);
  if (!here || !mind || !behavior || !emotions || mind.intent === 'sleep') return;
  if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
  const away = Math.hypot(you.x - here.x, you.y - here.y);
  if (away > FLINCH * (you.menace ? MENACE : 1)) return;
  if (behavior.pose !== POSE.none && behavior.pose < POSE.kick) behavior.pose = POSE.none;
  if (behavior.pose !== POSE.none) return;
  emotions.fear = clamp01(Math.max(emotions.fear, 0.3) + 0.12 * dread.level);
  const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
  const { rng } = world;
  dread.again = rng.range(2.2, 4);
  // Presa, não há para onde. Solta, às vezes o corpo trava do mesmo jeito.
  const trapped = inTheCage(world, id);
  const stuck = trapped || rng.chance(0.28 + dread.level * 0.3 - brave * 0.2);
  if (!stuck) {
    runFrom(world, id, mind, here, you, 110);
    return;
  }
  const begging = dread.level > 0.62 && rng.chance(0.45);
  behavior.pose = begging ? POSE.beg : POSE.cower;
  behavior.elapsed = 0;
  behavior.duration = rng.range(1.5, 2.6);
  if (begging) utter(world, id, [MEANING.no, MEANING.player], { tone: 'plea' });
}
