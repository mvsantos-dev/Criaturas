import { MEANING, POSE, clamp, clamp01, subjects } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import {
  Attributes,
  Behavior,
  Bond,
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
import { Touch } from './ballPlay';
import { isParting } from './age';
import { inTheCage } from './captivity';
import { chronicle } from './chronicle';
import { dreadCard } from './dread';
import { HerbTrip } from './herbs';
import { Visit } from './machines';
import { orderOf } from './orders';
import { ballNear, pleaOf } from './pleas';
import { solids } from './solids';
import { utter } from './systems/tongueSystem';

/**
 * ENTRE ELAS.
 *
 * Duas criaturas se encontravam, um número subia, e cada uma ia para o seu lado. Aqui
 * moram as três cenas que duas fazem JUNTAS — com papéis, com vez, com fim:
 *
 * - o PEGA-PEGA: uma corre, a outra pega, e a vez troca;
 * - o CONSOLO: alguém está mal, e quem gosta dela larga tudo e vai abraçar;
 * - o TAPA DE TÉDIO, que no jogo de 1996 era como uma Norn aborrecida passava o tempo.
 *   Quem leva responde, chora — e às vezes quem deu volta para pedir desculpa.
 *
 * As duas guardam a mesma cena, cada uma do seu lado. Se uma sai — com fome, com medo,
 * no seu colo — acabou para as duas.
 */
export type Scene = 'tag' | 'hug' | 'spat';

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

/** De quanto em quanto tempo ela repara em quem está por perto, em tiques. */
const LOOKS_EVERY = 24;
const NEAR = 130;
const HUG_NEAR = 190;
const TAG_TURNS = 5;
const TAG_LASTS = 40;
/** A que distância quem foge para e ri; e a que distância a brincadeira se perde. */
const TAUNT = 62;
const LOST = 190;
const HUG_LASTS = 4.2;
/** O tempo de vantagem de quem acabou de ser solta. */
const HEAD_START = 0.9;

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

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
function called(world: World, id: number, scene: Scene): boolean {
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

function begin(world: World, scene: Scene, lead: number, other: number): void {
  const store = world.store(Company);
  const side = world.rng.chance(0.5) ? 1 : -1;
  const both = { scene, age: 0, clock: 0, turn: 0, side };
  store.set(lead, { ...both, with: other, lead: true });
  store.set(other, { ...both, with: lead, lead: false });
}

function end(world: World, id: number, other: number): void {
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

const starting: number[] = [];

export const companySystem: System = {
  name: 'company',
  update(world, dt) {
    if (!world.hasComponent(Company)) return;
    const store = world.store(Company);

    // Quem repara em quem. Cada uma no seu tique, para o jardim não olhar em coro.
    starting.length = 0;
    world.store(Creature).forEach((_tag, id) => {
      if ((world.tick + id * 7) % LOOKS_EVERY === 0) starting.push(id);
    });
    for (const id of starting) if (free(world, id)) notice(world, id);

    if (store.size === 0) return;
    starting.length = 0;
    store.forEach((_one, id) => starting.push(id));
    for (const id of starting) {
      const mine = store.get(id);
      if (!mine) continue;
      const theirs = store.get(mine.with);
      if (!theirs || theirs.with !== id || !world.store(Creature).has(mine.with)) {
        end(world, id, mine.with);
        continue;
      }
      if (called(world, id, mine.scene)) {
        end(world, id, mine.with);
        continue;
      }
      mine.age += dt;
      mine.clock += dt;
      // Quem conduz a cena a conduz para as duas.
      if (!mine.lead) continue;
      if (mine.scene === 'tag') tag(world, id, mine, theirs);
      else if (mine.scene === 'hug') hug(world, id, mine, dt);
      else spat(world, id, mine, theirs);
    }
  },
};

/** O que ela faz com quem está ali perto, se fizer alguma coisa. */
function notice(world: World, id: number): void {
  const here = world.store(Transform).get(id)!;
  const needs = world.store(Needs).get(id)!;
  const memory = world.store(Memory).get(id);
  const traits = world.store(Personality).get(id);
  if (!memory || !traits) return;
  const { rng } = world;

  let mate = -1;
  let mateScore = 0;
  let sad = -1;
  let sadScore = 0.3;
  let target = -1;
  let closest = 46;
  world.store(Creature).forEach((_tag, other) => {
    if (other === id) return;
    const at = world.store(Transform).get(other);
    if (!at) return;
    const away = Math.hypot(at.x - here.x, at.y - here.y);
    if (away > HUG_NEAR) return;
    const liked = memory.valenceOf(subjects.creature(other));
    const hurting = sorrowOf(world, other);
    if (liked > 0.2 && hurting > 0.35 && !engaged(world, other)) {
      const score = hurting * 0.6 + liked * 0.5 + traits.kindness * 0.4 - away / 600;
      if (score > sadScore) {
        sadScore = score;
        sad = other;
      }
    }
    if (away > NEAR || !free(world, other)) return;
    const theirPlay = world.store(Needs).get(other)!.play;
    if (theirPlay > 0.22 && liked > -0.12) {
      const score = theirPlay + liked - away / NEAR;
      if (mate < 0 || score > mateScore) {
        mateScore = score;
        mate = other;
      }
    }
    if (away < closest && liked < 0.3) {
      closest = away;
      target = other;
    }
  });

  if (sad >= 0 && rng.chance(0.25 + traits.kindness * 0.6)) {
    begin(world, 'hug', id, sad);
    return;
  }
  // O tapa de tédio: a de pavio curto, sem nada para fazer, com alguém ao alcance.
  if (target >= 0 && needs.play > 0.5 && traits.aggression > 0.55) {
    if (rng.chance(0.09 * needs.play * traits.aggression * (1.3 - traits.kindness))) {
      begin(world, 'spat', id, target);
      return;
    }
  }
  // Com uma bola por perto, a brincadeira é a bola.
  if (mate < 0 || needs.play < 0.42 || ballNear(world, here.x, here.y, 220)) return;
  if (rng.chance(0.03 + traits.playfulness * 0.09)) {
    begin(world, 'tag', id, mate);
    utter(world, id, [MEANING.play], { to: mate });
  }
}

/** O quanto ela está mal, a ponto de alguém perceber de longe. */
function sorrowOf(world: World, id: number): number {
  const emotions = world.store(Emotions).get(id);
  const behavior = world.store(Behavior).get(id);
  const mind = world.store(Mind).get(id);
  if (!emotions || !behavior || !mind || mind.intent === 'sleep' || mind.intent === 'flee')
    return 0;
  const shows =
    behavior.pose === POSE.weep ||
    behavior.pose === POSE.huddle ||
    behavior.pose === POSE.cower ||
    behavior.pose === POSE.hurt ||
    behavior.pose === POSE.slapped;
  const inside = Math.max(emotions.fear, emotions.pain, (0.3 - emotions.happiness) * 2);
  return clamp01(inside * 0.8 + (shows ? 0.4 : 0));
}

// ---------------------------------------------------------------------------
// Pega-pega
// ---------------------------------------------------------------------------

function tag(world: World, id: number, mine: Company, theirs: Company): void {
  const other = mine.with;
  const here = world.store(Transform).get(id)!;
  const there = world.store(Transform).get(other)!;
  if (mine.age > TAG_LASTS || mine.turn >= TAG_TURNS) {
    finishTag(world, id, other, mine.turn);
    return;
  }
  // Quem acabou de pegar espera a outra ganhar distância. É a regra, e todas a sabem.
  if (mine.clock < HEAD_START) {
    pose(world, id, POSE.cheer, HEAD_START);
    run(world, other, theirs, there, here);
    return;
  }
  go(world, id, there.x, there.y);
  const reach = (world.store(Attributes).get(id)?.size ?? 16) + 9;
  const away = Math.hypot(there.x - here.x, there.y - here.y);
  if (away > LOST) {
    finishTag(world, id, other, mine.turn);
    return;
  }
  // Pega-pega não é fuga. Longe demais, ela para e ri, chamando — e cansada, também. É
  // por isso que se pega alguém.
  const winded = mine.clock > 3.2 + (other % 4) * 0.7;
  if (winded || away > TAUNT) {
    pose(world, other, POSE.laugh, 0.4);
    go(world, other, here.x, here.y);
  } else run(world, other, theirs, there, here);
  if (away > reach) return;

  // Pegou.
  mine.turn += 1;
  mine.lead = false;
  theirs.lead = true;
  theirs.turn = mine.turn;
  theirs.age = mine.age;
  mine.clock = 0;
  theirs.clock = 0;
  mine.side = -mine.side;
  makeNoise(world, 'giggle', there.x, there.y, 0.7);
  for (const one of [id, other]) {
    const needs = world.store(Needs).get(one)!;
    const emotions = world.store(Emotions).get(one)!;
    needs.play = clamp01(needs.play - 0.07);
    needs.energy = clamp01(needs.energy - 0.008);
    emotions.happiness = clamp01(emotions.happiness + 0.05);
    emotions.loneliness = clamp01(emotions.loneliness - 0.12);
  }
}

/** Foge em curva, para onde há chão. */
function run(
  world: World,
  id: number,
  mine: Company,
  here: { x: number; y: number },
  from: { x: number; y: number },
): void {
  const behavior = world.store(Behavior).get(id);
  if (behavior?.pose === POSE.laugh) behavior.pose = POSE.none;
  const { width, height } = world.config;
  const terrain = world.getResource(TerrainResource);
  solids.rebuild(world);
  // Só por onde a outra também passa: atrás de um lago não há brincadeira.
  const open = (ax: number, ay: number, bx: number, by: number): boolean => {
    for (let k = 1; k <= 4; k++) {
      const t = k / 4;
      if (solids.blocked(terrain, ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
    }
    return true;
  };
  const away = Math.atan2(here.y - from.y, here.x - from.x);
  for (const turn of [0.55, 0.1, -0.5, 1.2, -1.2, 1.9, -1.9, 2.6]) {
    const angle = away + turn * mine.side;
    const x = here.x + Math.cos(angle) * 48;
    const y = here.y + Math.sin(angle) * 48;
    if (x < 30 || y < 30 || x > width - 30 || y > height - 30) continue;
    if (!open(here.x, here.y, x, y) || !open(from.x, from.y, x, y)) continue;
    go(world, id, x, y);
    return;
  }
  go(world, id, clamp(width / 2, 30, width), clamp(height / 2, 30, height));
}

function finishTag(world: World, id: number, other: number, turns: number): void {
  end(world, id, other);
  if (turns === 0) return;
  const here = world.store(Transform).get(id)!;
  makeNoise(world, 'cheer', here.x, here.y, 0.6);
  for (const [a, b] of [
    [id, other],
    [other, id],
  ] as const) {
    pose(world, a, POSE.cheer, 1.2);
    world.store(Memory).get(a)?.record(subjects.creature(b), 0.8, 0.22);
    world
      .store(Memory)
      .get(a)
      ?.addEpisode({
        text: `Brinquei de pega-pega com ${nameOf(world, b)}`,
        valence: 0.8,
        intensity: 0.55,
        emotion: 'alegria',
        tick: world.tick,
        x: here.x,
        y: here.y,
        actor: nameOf(world, b),
      });
  }
  chronicle(
    world,
    'primeiro-pega-pega',
    `${nameOf(world, id)} e ${nameOf(world, other)} inventaram o pega-pega`,
    true,
  );
}

// ---------------------------------------------------------------------------
// Consolo
// ---------------------------------------------------------------------------

function hug(world: World, id: number, mine: Company, dt: number): void {
  const other = mine.with;
  const here = world.store(Transform).get(id)!;
  const there = world.store(Transform).get(other)!;
  const away = Math.hypot(there.x - here.x, there.y - here.y);
  if (mine.turn === 0) {
    if (mine.age > 14) {
      end(world, id, other);
      return;
    }
    go(world, id, there.x, there.y, 'socialize');
    // Quem está mal não vai a lugar nenhum: fica encolhida, esperando passar.
    if (away < 70) {
      go(world, other, here.x, here.y, 'socialize');
      const behavior = world.store(Behavior).get(other)!;
      if (behavior.pose === POSE.none) pose(world, other, POSE.huddle, 1);
    }
    const reach = (world.store(Attributes).get(id)?.size ?? 16) * 2 + 4;
    if (away > reach) return;
    mine.turn = 1;
    mine.clock = 0;
    makeNoise(world, 'hug', there.x, there.y);
    return;
  }

  go(world, id, there.x, there.y, 'socialize');
  go(world, other, here.x, here.y, 'socialize');
  pose(world, id, POSE.hug, 1);
  pose(world, other, mine.clock < 1.2 ? POSE.huddle : POSE.hug, 1);
  const feel = world.store(Emotions).get(other)!;
  feel.fear = clamp01(feel.fear - 0.16 * dt);
  feel.stress = clamp01(feel.stress - 0.16 * dt);
  feel.pain = clamp01(feel.pain - 0.05 * dt);
  feel.loneliness = clamp01(feel.loneliness - 0.25 * dt);
  feel.happiness = clamp01(feel.happiness + 0.07 * dt);
  if (mine.clock < HUG_LASTS) return;

  end(world, id, other);
  // Colo não apaga o que a sua mão fez. Mas ajuda.
  const dread = dreadCard(world, other);
  dread.level = Math.max(0, dread.level - 0.05);
  const mineFeel = world.store(Emotions).get(id)!;
  mineFeel.happiness = clamp01(mineFeel.happiness + 0.06);
  mineFeel.loneliness = clamp01(mineFeel.loneliness - 0.3);
  world.store(Memory).get(other)?.record(subjects.creature(id), 1, 0.35);
  world.store(Memory).get(id)?.record(subjects.creature(other), 0.7, 0.15);
  world
    .store(Memory)
    .get(other)
    ?.addEpisode({
      text: `${nameOf(world, id)} me abraçou quando eu estava mal`,
      valence: 0.9,
      intensity: 0.8,
      emotion: 'alívio',
      tick: world.tick,
      x: there.x,
      y: there.y,
      actor: nameOf(world, id),
    });
  utter(world, other, [MEANING.thanks], { to: id });
  chronicle(
    world,
    'primeiro-consolo',
    `${nameOf(world, id)} largou tudo para abraçar ${nameOf(world, other)}`,
    true,
  );
}

// ---------------------------------------------------------------------------
// O tapa de tédio
// ---------------------------------------------------------------------------

function spat(world: World, id: number, mine: Company, theirs: Company): void {
  const other = mine.with;
  const here = world.store(Transform).get(id)!;
  const there = world.store(Transform).get(other)!;
  const away = Math.hypot(there.x - here.x, there.y - here.y);
  const reach = (world.store(Attributes).get(id)?.size ?? 16) + 12;
  switch (mine.turn) {
    case 0:
      if (mine.age > 5) {
        end(world, id, other);
        return;
      }
      go(world, id, there.x, there.y, 'socialize');
      if (away > reach) return;
      smack(world, id, other, true);
      mine.turn = 1;
      mine.clock = 0;
      theirs.clock = 0;
      return;
    case 1: {
      go(world, id, there.x, there.y, 'socialize');
      go(world, other, here.x, here.y, 'socialize');
      if (mine.clock < 1.1) return;
      // Quem é de briga devolve. Quem não é, chora.
      const traits = world.store(Personality).get(other);
      const back = (traits?.aggression ?? 0.4) * 0.6 + (traits?.bravery ?? 0.4) * 0.5;
      if (world.rng.chance(back - 0.12)) smack(world, other, id, false);
      else pose(world, other, POSE.weep, 2.4);
      mine.turn = 2;
      mine.clock = 0;
      return;
    }
    case 2: {
      go(world, id, there.x, there.y, 'socialize');
      go(world, other, here.x, here.y, 'socialize');
      if (mine.clock < 1.8) return;
      const kind = world.store(Personality).get(id)?.kindness ?? 0.5;
      const friendly = (world.store(Bond).get(id)?.friend ?? -1) === other;
      if (!world.rng.chance(kind * 0.9 + (friendly ? 0.3 : 0) - 0.15)) {
        end(world, id, other);
        return;
      }
      pose(world, id, POSE.beg, 1.8);
      utter(world, id, [MEANING.friend], { to: other });
      mine.turn = 3;
      mine.clock = 0;
      return;
    }
    default: {
      go(world, id, there.x, there.y, 'socialize');
      if (mine.clock < 1.8) return;
      const memory = world.store(Memory).get(other);
      memory?.record(subjects.creature(id), 0.5, 0.3);
      memory?.addEpisode({
        text: `${nameOf(world, id)} me pediu desculpas`,
        valence: 0.4,
        intensity: 0.5,
        emotion: 'alívio',
        tick: world.tick,
        x: there.x,
        y: there.y,
        actor: nameOf(world, id),
      });
      const feel = world.store(Emotions).get(other);
      if (feel) feel.anger = clamp01(feel.anger - 0.25);
      end(world, id, other);
    }
  }
}

function smack(world: World, id: number, other: number, first: boolean): void {
  const there = world.store(Transform).get(other)!;
  const feel = world.store(Emotions).get(other)!;
  const needs = world.store(Needs).get(id)!;
  const mind = world.store(Mind).get(other)!;
  feel.pain = clamp01(feel.pain + 0.1);
  feel.happiness = clamp01(feel.happiness - 0.12);
  feel.anger = clamp01(feel.anger + 0.2);
  feel.stress = clamp01(feel.stress + 0.1);
  mind.surprise = Math.max(mind.surprise, 1);
  // Foi feio, mas passou o tédio. É por isso que ela faz de novo.
  needs.play = clamp01(needs.play - 0.3);
  pose(world, other, POSE.slapped, 1);
  makeNoise(world, 'slap', there.x, there.y, 0.5);
  const memory = world.store(Memory).get(other);
  memory?.record(subjects.creature(id), -0.6, 0.25);
  if (!first) return;
  memory?.addEpisode({
    text: `${nameOf(world, id)} me deu um tapa, só porque estava entediada`,
    valence: -0.5,
    intensity: 0.5,
    emotion: 'mágoa',
    tick: world.tick,
    x: there.x,
    y: there.y,
    actor: nameOf(world, id),
  });
}
