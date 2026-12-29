import { MEANING, POSE, TAU, clamp, clamp01, subjects } from '@core';
import { Transform, type World } from '@engine';
import {
  Behavior,
  Bio,
  Carried,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import { TerrainResource, makeNoise } from '@world';
import { isBaby } from './age';
import { inTheCage } from './captivity';
import { chronicle } from './chronicle';
import { COWED, dreadCard, dreadOf, onlookers, terrify } from './dread';
import { runFrom } from './faith';
import { dropCarried } from './routines';
import { solids } from './solids';
import { utter } from './systems/tongueSystem';
import { judge, type Lesson } from './training';

/**
 * A MÃO PESADA E A MÃO LEVE.
 *
 * *Creatures*, em 1996, tinha uma ideia que quase ninguém repetiu: a sua mão fazia
 * cócegas ou dava um tapa, e as duas coisas eram FRASES. "Isso." "Isso não." A
 * criatura não apanha de uma vara abstrata; ela apanha por causa do que estava
 * fazendo, e é disso que ela passa a gostar menos.
 *
 * Aqui as duas falam da mesma coisa que o carinho e a bronca já falavam
 * (`training`) — só que mais alto. E o tapa tem o preço que um tapa tem: ensina
 * depressa, e ensina também que você bate.
 */

/** Tapas seguidos até ela desabar. */
const COLLAPSE = 4;
const SHOVED = 9;
/** Um tapa machuca; quem mata é a vida. */
const FLOOR = 0.06;

export interface SlapReply {
  /** O que ela entendeu que era errado, se entendeu alguma coisa. */
  lesson: Lesson | null;
  how: 'cries' | 'furious' | 'begs' | 'faints';
}

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

function strike(behavior: Behavior, pose: number, seconds: number): void {
  behavior.pose = pose;
  behavior.elapsed = 0;
  behavior.duration = seconds;
  behavior.cooldown = 1;
}

export function slap(world: World, id: number, dirX = 0, dirY = 1): SlapReply | null {
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  const needs = world.store(Needs).get(id);
  const spot = world.store(Transform).get(id);
  const behavior = world.store(Behavior).get(id);
  const memory = world.store(Memory).get(id);
  if (!emotions || !mind || !needs || !spot || !behavior || !memory) return null;
  const traits = world.store(Personality).get(id);
  const brave = traits?.bravery ?? 0.5;
  // A lição vem ANTES da dor: depois do tapa ela já não está fazendo nada.
  const lesson = judge(world, id, -1, 1.5);

  const card = dreadCard(world, id);
  card.spree += 1;
  card.calm = 0;
  const more = Math.min(1, (card.spree - 1) / COLLAPSE);
  emotions.pain = clamp01(emotions.pain + 0.24 + more * 0.12);
  emotions.fear = clamp01(emotions.fear + 0.16 + (1 - brave) * 0.2 + more * 0.1);
  emotions.stress = clamp01(emotions.stress + 0.14);
  emotions.anger = clamp01(emotions.anger + (traits?.aggression ?? 0.4) * 0.45);
  emotions.trust = clamp01(emotions.trust - 0.06);
  emotions.trauma = clamp01(emotions.trauma + 0.03 + more * 0.04);
  emotions.happiness = clamp01(emotions.happiness - 0.14);
  emotions.sleepiness = clamp01(emotions.sleepiness - 0.3);
  needs.health = Math.max(Math.min(needs.health, FLOOR), needs.health - 0.022);
  terrify(world, id, 0.11 + more * 0.05);
  memory.record(subjects.player(), -0.6, 0.16);
  if (card.spree === 1 || card.spree === COLLAPSE) {
    memory.addEpisode({
      text:
        card.spree >= COLLAPSE
          ? 'Você me bateu até eu cair'
          : lesson
            ? `Você me bateu porque eu fui ${lesson.text}`
            : 'Você me bateu, e eu não sei por quê',
      valence: -0.8,
      intensity: card.spree >= COLLAPSE ? 1 : 0.6,
      emotion: 'dor',
      tick: world.tick,
      x: spot.x,
      y: spot.y,
      actor: 'você',
    });
  }

  // O corpo vai para o lado da pancada, se houver chão ali.
  const length = Math.hypot(dirX, dirY) || 1;
  const x = clamp(spot.x + (dirX / length) * SHOVED, 4, world.config.width - 4);
  const y = clamp(spot.y + (dirY / length) * SHOVED, 4, world.config.height - 4);
  solids.rebuild(world);
  if (!solids.blocked(world.getResource(TerrainResource), x, y)) {
    spot.x = x;
    spot.y = y;
  }
  dropCarried(world, id);
  mind.surprise = Math.max(mind.surprise, 1.2);
  mind.commitment = 0;
  mind.pause = 0;
  makeNoise(world, 'slap', spot.x, spot.y, 0.7 + more * 0.3);
  onlookers(world, spot.x, spot.y, id, 1);
  chronicle(world, 'primeiro-tapa', `Você bateu em ${nameOf(world, id)}`, true);

  if (card.spree >= COLLAPSE) {
    strike(behavior, POSE.faint, 5);
    card.spree = 0;
    makeNoise(world, 'faint', spot.x, spot.y);
    return { lesson, how: 'faints' };
  }
  strike(behavior, POSE.slapped, 1.5);
  makeNoise(world, 'yelp', spot.x, spot.y, 0.8);
  if (dreadOf(world, id) > 0.62) {
    utter(world, id, [MEANING.no], { tone: 'plea' });
    return { lesson, how: 'begs' };
  }
  return { lesson, how: brave > 0.62 && emotions.anger > 0.35 ? 'furious' : 'cries' };
}

/**
 * CÓCEGAS. Um toque leve, e ela se dobra de rir.
 *
 * Diz "isso" mais baixo que um afago comprido, e na hora: serve para ensinar no meio
 * da cena. Seis seguidas, e a sétima já não tem graça nenhuma.
 */
export function tickle(world: World, id: number): Lesson | 'laughs' | 'refused' | 'enough' | null {
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  const needs = world.store(Needs).get(id);
  const spot = world.store(Transform).get(id);
  const behavior = world.store(Behavior).get(id);
  if (!emotions || !mind || !needs || !spot || !behavior) return null;
  if (emotions.fear > 0.5 || dreadOf(world, id) > COWED || emotions.pain > 0.4) {
    strike(behavior, POSE.cower, 1.2);
    return 'refused';
  }
  const card = dreadCard(world, id);
  card.tickles += 1;
  card.calm = 0;
  if (card.tickles > 6) {
    emotions.stress = clamp01(emotions.stress + 0.1);
    emotions.anger = clamp01(emotions.anger + 0.12);
    return 'enough';
  }
  const lesson = judge(world, id, 1, 0.8);
  emotions.happiness = clamp01(emotions.happiness + 0.07);
  emotions.stress = clamp01(emotions.stress - 0.12);
  emotions.loneliness = clamp01(emotions.loneliness - 0.1);
  needs.play = clamp01(needs.play - 0.05);
  mind.affection = Math.max(mind.affection, 0.8);
  mind.attention = Math.max(mind.attention, 1.5);
  world.store(Memory).get(id)?.record(subjects.player(), 0.8, 0.08);
  strike(behavior, POSE.laugh, 1.3);
  makeNoise(world, 'giggle', spot.x, spot.y);
  return lesson ?? 'laughs';
}

/** Até onde o rugido chega, e quem desmaia. */
const ROAR_REACH = 190;
const FAINTS_ABOVE = 0.82;
const STANDS = 0.78;

/**
 * O RUGIDO.
 *
 * O susto tem uma ordem: primeiro o corpo TRAVA, e só depois corre. É meio segundo
 * sem ninguém se mexer no jardim inteiro, e é ele que faz a correria seguinte parecer
 * medo em vez de um botão. As mais frágeis nem chegam a correr.
 *
 * E uma ou outra não corre. Fica, de peito aberto, olhando para você. Convém lembrar
 * o nome dela.
 */
export function roar(world: World, x: number, y: number): { shaken: number; stood: number } {
  const transforms = world.store(Transform);
  const { rng } = world;
  let shaken = 0;
  let stood = -1;
  world.store(Creature).forEach((_tag, id) => {
    const spot = transforms.get(id);
    const emotions = world.store(Emotions).get(id);
    const mind = world.store(Mind).get(id);
    const behavior = world.store(Behavior).get(id);
    if (!spot || !emotions || !mind || !behavior) return;
    const away = Math.hypot(spot.x - x, spot.y - y);
    if (away > ROAR_REACH) return;
    const near = 1 - away / ROAR_REACH;
    const brave = world.store(Personality).get(id)?.bravery ?? 0.5;
    const small = isBaby(world.store(Bio).get(id)!) ? 0.2 : 0;
    const card = dreadCard(world, id);
    // O décimo grito é só alto.
    const novelty = Math.max(0.45, 1 / (1 + card.roars * 0.22));
    card.roars += 1;
    const punch = (0.42 + near * 0.6 + small) * (1.3 - brave * 0.7) * novelty;
    shaken += 1;
    emotions.fear = clamp01(emotions.fear + punch);
    emotions.stress = clamp01(emotions.stress + 0.3 * punch);
    emotions.happiness = clamp01(emotions.happiness - 0.2 * punch);
    emotions.trauma = clamp01(emotions.trauma + 0.03 * punch);
    emotions.sleepiness = clamp01(emotions.sleepiness - 0.5);
    terrify(world, id, 0.13 * punch);
    const memory = world.store(Memory).get(id);
    memory?.record(subjects.player(), -0.6, 0.12 * punch);
    if (novelty > 0.9) {
      memory?.addEpisode({
        text: 'Um rugido veio da sua mão, e o chão tremeu',
        valence: -0.8,
        intensity: 0.5 + near * 0.4,
        emotion: 'pavor',
        tick: world.tick,
        x,
        y,
        actor: 'você',
      });
    }
    mind.surprise = Math.max(mind.surprise, 1.5);
    mind.commitment = 0;
    mind.pause = 0;
    if (world.hasComponent(Carried) && world.store(Carried).has(id)) return;
    dropCarried(world, id);

    if (brave > STANDS && emotions.fear < 0.75) {
      strike(behavior, POSE.brave, 2.2);
      mind.attention = 3;
      stood = id;
      return;
    }
    if (punch > FAINTS_ABOVE && rng.chance(0.55)) {
      strike(behavior, POSE.faint, rng.range(3.2, 5.5));
      makeNoise(world, 'faint', spot.x, spot.y, 0.7);
      return;
    }
    // Trava, e o destino da corrida já fica marcado para quando o corpo voltar.
    strike(behavior, POSE.freeze, rng.range(0.35, 0.8) + near * 0.3);
    if (inTheCage(world, id)) return;
    runFrom(world, id, mind, spot, jitter(world, x, y), 170 + near * 60);
    mind.commitment = 3.2;
  });
  makeNoise(world, 'roar', x, y);
  if (shaken > 0) chronicle(world, 'primeiro-rugido', 'Você rugiu, e o jardim inteiro ouviu', true);
  if (stood >= 0) {
    chronicle(
      world,
      `encarou-${stood}`,
      `Você rugiu, e ${nameOf(world, stood)} ficou onde estava, olhando para você`,
    );
  }
  return { shaken, stood };
}

/** Ninguém foge em linha reta e na mesma direção que a vizinha. */
function jitter(world: World, x: number, y: number): { x: number; y: number } {
  const angle = world.rng.range(0, TAU);
  const off = world.rng.range(0, 26);
  return { x: x + Math.cos(angle) * off, y: y + Math.sin(angle) * off };
}
