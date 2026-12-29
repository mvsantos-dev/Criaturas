import { MACHINE, MEANING, POSE, clamp, clamp01, subjects } from '@core';
import { Transform, defineComponent, type World } from '@engine';
import {
  Behavior,
  Creature,
  Emotions,
  Habits,
  Memory,
  Mind,
  Needs,
  Nest,
  Personality,
} from '@creatures';
import { Ball, Item, SceneryResource, TerrainResource, findNearestWater, makeNoise } from '@world';
import { COWED, dreadOf } from './dread';
import { aweOf } from './faith';
import { Machine, standBy, startVisit } from './machines';
import { PlayerResource } from './player';
import { dropCarried } from './routines';
import { shakeFruitFrom } from './toolActions';
import { turnRock } from './worldActions';
import { tongueOf } from './systems/tongueSystem';

/**
 * ORDENS DO JOGADOR.
 *
 * Aqui existe uma tensão que vale nomear, porque ela é o coração do projeto: a
 * regra principal diz que a criatura **nunca pode parecer um NPC esperando
 * ordens**. Selecionar um grupo e mandá-lo andar até um ponto é, literalmente,
 * dar ordens.
 *
 * A saída não é enfraquecer o comando — é dar a ele um custo. A criatura
 * **decide se obedece**:
 *
 * - quem confia em você vai, e ainda vai contente;
 * - quem tem medo de você não vai — recua e mostra que não vai;
 * - quem está morrendo de fome, de sede ou de dor não vai, porque tem
 *   problema próprio, exatamente como já acontece com as rotinas.
 *
 * Com isso o jogo ganha o controle que se pediu e não perde o que ele é: a
 * desobediência deixa de ser um defeito e vira INFORMAÇÃO — é o jeito mais
 * direto de descobrir que aquela ali ainda não confia em você.
 */

export const ORDER = {
  none: 0,
  /** Vá até este ponto. */
  move: 1,
  /** Coma aquilo. */
  eat: 2,
  /** Beba ali. */
  drink: 3,
  /** Vá até o computador e fique aprendendo. */
  learn: 4,
  /** Vá dormir. */
  sleep: 5,
  /** Vá brincar. */
  play: 6,
  /** Vá para casa. */
  home: 7,
  /** Venha até a minha mão. */
  come: 8,
  /** Fique quieta aí. */
  stay: 9,
  /** Traga aquilo para mim. */
  bring: 10,
  /** Vá falar com aquela ali. */
  meet: 11,
  /** Sacuda aquela árvore até cair alguma coisa. */
  shake: 12,
  /** Corra para lá. */
  run: 13,
  /** Olhe para aquilo. */
  look: 14,
  /** Vá até a pedra e vire. */
  shove: 15,
  /** Vá até aquela máquina e mexa nela. */
  use: 16,
} as const;

export type OrderKind = (typeof ORDER)[keyof typeof ORDER];

/** O que ela está fazendo a seu pedido, para o painel contar. */
export const ORDER_TEXT: Readonly<Record<OrderKind, string>> = {
  [ORDER.none]: '',
  [ORDER.move]: 'indo aonde você mandou',
  [ORDER.eat]: 'indo comer, como você mandou',
  [ORDER.drink]: 'indo beber, como você mandou',
  [ORDER.learn]: 'estudando porque você mandou',
  [ORDER.sleep]: 'indo dormir, como você mandou',
  [ORDER.play]: 'brincando porque você mandou',
  [ORDER.home]: 'indo para casa, como você mandou',
  [ORDER.come]: 'vindo até a sua mão',
  [ORDER.stay]: 'esperando você deixar ela sair',
  [ORDER.bring]: 'buscando uma coisa para você',
  [ORDER.meet]: 'indo falar com quem você apontou',
  [ORDER.shake]: 'sacudindo a árvore que você apontou',
  [ORDER.run]: 'correndo, como você mandou',
  [ORDER.look]: 'olhando o que você mostrou',
  [ORDER.shove]: 'virando a pedra que você apontou',
  [ORDER.use]: 'indo mexer na máquina que você apontou',
};

export interface Order {
  kind: number;
  x: number;
  y: number;
  /** O objeto a comer ou a trazer, ou a criatura a encontrar; -1 se nada. */
  item: number;
  /** Segundos restantes de obediência. Uma ordem não vale para sempre. */
  patience: number;
  /**
   * O DESVIO: um ponto intermediário, quando o caminho reto não dá.
   *
   * Ninguém aqui calcula rota — a criatura anda reto e escorrega no obstáculo.
   * Fora de uma ordem isso se resolve sozinho (ela desiste do alvo e dá uma
   * volta), mas a ordem reimpõe o mesmo destino a cada tique, e o resultado era
   * uma criatura encostada numa pedra até a paciência acabar: obedecendo com
   * todas as forças, sem sair do lugar. Empacada, ela agora contorna — o que um
   * bicho faria, e o que o jogador espera ver de quem está tentando obedecer.
   */
  detourX: number;
  detourY: number;
  /** Segundos restantes indo pelo desvio. */
  detour: number;
}
export const Order = defineComponent<Order>('Order');

/** Quanto tempo a criatura persegue uma ordem antes de voltar à própria vida. */
const PATIENCE = 22;
/** Quanto tempo ela fica diante da máquina quando você a manda estudar. */
const STUDY_PATIENCE = 70;
/** Chegou: a partir daqui a ordem de andar está cumprida. */
const ARRIVED = 18;
/** Segundos batendo no mesmo obstáculo antes de tentar contornar. */
const STUCK = 1.2;
/** O quanto ela se desloca para o lado ao contornar, e por quanto tempo. */
const DETOUR = 60;
const DETOUR_TIME = 2.5;
/** Acima disto ela tem problema próprio e a ordem não se sustenta. */
const PANIC_HUNGER = 0.8;
const PANIC_THIRST = 0.8;
const PANIC_PAIN = 0.3;
/** Abaixo desta opinião sobre você, ela não obedece. */
const DISTRUST = -0.25;
const TERROR = 0.62;

export type OrderReply = 'accepted' | 'refused' | 'impossible';

/** Por que não. Cada motivo é uma coisa que você pode resolver. */
export type Reluctance =
  'hunger' | 'thirst' | 'pain' | 'fear' | 'distrust' | 'exhausted' | 'asleep' | 'stubborn';

export const RELUCTANCE_TEXT: Readonly<Record<Reluctance, string>> = {
  hunger: 'com fome demais para isso',
  thirst: 'com sede demais para isso',
  pain: 'está com dor',
  fear: 'está com medo',
  distrust: 'não confia em você',
  exhausted: 'não se aguenta em pé',
  asleep: 'está dormindo',
  stubborn: 'hoje não está a fim',
};

/** Abaixo desta vontade, ela faz que não ouviu. */
const UNWILLING = 0.2;
/** E abaixo desta, vai — mas arrastando o pé. */
const HALFHEARTED = 0.42;
/** Energia abaixo da qual só a cama interessa. */
const SPENT = 0.1;
/** O que a fome não impede: mandar comer quem tem fome é ajudar. */
const FEEDS: ReadonlySet<number> = new Set([ORDER.eat, ORDER.shake]);
const machineIs = (world: World, kind: number, item: number, which: number): boolean =>
  kind === ORDER.use &&
  world.hasComponent(Machine) &&
  world.store(Machine).get(item)?.kind === which;
const feeds = (world: World, kind: number, item: number): boolean =>
  FEEDS.has(kind) || machineIs(world, kind, item, MACHINE.fruiter);
const quenches = (world: World, kind: number, item: number): boolean =>
  kind === ORDER.drink || machineIs(world, kind, item, MACHINE.fountain);
const RESTS: ReadonlySet<number> = new Set([ORDER.sleep, ORDER.home, ORDER.stay]);

/**
 * O QUANTO ELA TOPA, de 0 a 1.
 *
 * Amor e espanto somam, e é por isso que há dois jeitos de ser obedecido. A
 * índole puxa para um lado ou para o outro. E o CAPRICHO do dia dela entra na
 * conta: a mesma criatura que não quis agora pode querer daqui a um minuto.
 */
export function willingness(world: World, id: number, kind: number): number {
  const memory = world.store(Memory).get(id);
  if (!memory) return 0;
  const traits = world.hasComponent(Personality) ? world.store(Personality).get(id) : undefined;
  const whim = world.hasComponent(Habits) ? (world.store(Habits).get(id)?.whim ?? 0.5) : 0.5;
  let will = 0.42 + memory.valenceOf(subjects.player()) * 0.55 + aweOf(world, id) * 0.5;
  // Quem tem pavor de você não discute. É feio, e funciona.
  will += dreadOf(world, id) * 0.75;
  will += ((traits?.kindness ?? 0.5) - 0.5) * 0.25 - ((traits?.aggression ?? 0.5) - 0.5) * 0.4;
  will += (whim - 0.5) * 0.3;
  // Pedir a alguém o que ela já gosta de fazer é outra conversa.
  if (kind === ORDER.play) will += ((traits?.playfulness ?? 0.5) - 0.35) * 0.5;
  if (kind === ORDER.learn) will += ((traits?.curiosity ?? 0.5) - 0.5) * 0.5;
  if (kind === ORDER.meet) will += ((traits?.sociability ?? 0.5) - 0.5) * 0.4;
  if (kind === ORDER.sleep) will += (world.store(Emotions).get(id)?.sleepiness ?? 0) * 0.4;
  return clamp01(will);
}

/** O que a impede de fazer isto agora; `null` se nada. */
export function reluctance(world: World, id: number, kind: number, item = -1): Reluctance | null {
  const mind = world.store(Mind).get(id);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const needs = world.store(Needs).get(id);
  if (!mind || !emotions || !memory || !needs) return 'stubborn';

  // Problema próprio primeiro. Ninguém atravessa o jardim a mando de alguém
  // enquanto está morrendo de sede.
  if (needs.hunger > PANIC_HUNGER && !feeds(world, kind, item)) return 'hunger';
  if (needs.thirst > PANIC_THIRST && !quenches(world, kind, item)) return 'thirst';
  if (emotions.pain > PANIC_PAIN && !RESTS.has(kind)) return 'pain';
  // E medo de você é motivo de sobra para não obedecer — a não ser que o medo
  // seja maior que ela: há quem obedeça tremendo.
  const cowed = dreadOf(world, id) >= COWED;
  if (!cowed && memory.valenceOf(subjects.player()) < DISTRUST && aweOf(world, id) < CRUSHED) {
    return 'distrust';
  }
  if (emotions.fear > (cowed ? 0.97 : TERROR)) return 'fear';
  if (needs.energy < SPENT && !RESTS.has(kind)) return 'exhausted';
  if (mind.intent === 'sleep' && needs.energy < 0.45 && !RESTS.has(kind)) return 'asleep';
  return willingness(world, id, kind) < UNWILLING ? 'stubborn' : null;
}

/** Espanto a partir do qual nem a mágoa segura: ela vai porque tem de ir. */
const CRUSHED = 0.75;

/**
 * Manda a criatura fazer algo. Ela responde na hora se aceita.
 *
 * A resposta volta para quem chamou porque o jogo precisa MOSTRAR a recusa:
 * uma ordem que some sem nada acontecer parece bug; uma ordem recusada com o
 * motivo escrito parece uma criatura com opinião. O motivo é `reluctance`.
 */
export function issueOrder(
  world: World,
  id: number,
  kind: OrderKind,
  x: number,
  y: number,
  item = -1,
): OrderReply {
  const mind = world.store(Mind).get(id);
  const emotions = world.store(Emotions).get(id);
  const memory = world.store(Memory).get(id);
  const needs = world.store(Needs).get(id);
  if (!mind || !emotions || !memory || !needs) return 'impossible';

  const why = reluctance(world, id, kind, item);
  if (why) {
    if (why === 'fear' || why === 'distrust') emotions.stress = clamp01(emotions.stress + 0.08);
    // "Não", na língua dela. É assim que se aprende como elas dizem não.
    if (why !== 'asleep') {
      const tongue = tongueOf(world, id);
      tongue.reply = MEANING.no;
      tongue.next = 0.1;
    }
    mind.attention = Math.max(mind.attention, 1.6);
    return 'refused';
  }

  let toX = x;
  let toY = y;
  let target = item;
  if (kind === ORDER.home || kind === ORDER.sleep) {
    const nest = world.hasComponent(Nest) ? world.store(Nest).get(id) : undefined;
    const here = world.store(Transform).get(id)!;
    if (kind === ORDER.home && !nest) return 'impossible';
    toX = nest?.x ?? here.x;
    toY = nest?.y ?? here.y;
  } else if (kind === ORDER.stay) {
    const here = world.store(Transform).get(id)!;
    toX = here.x;
    toY = here.y;
  } else if (kind === ORDER.play) {
    target = playmateFor(world, id);
    if (target < 0) return 'impossible';
  } else if (kind === ORDER.drink && item < 0) {
    const here = world.store(Transform).get(id)!;
    const water = findNearestWater(world.getResource(TerrainResource), x, y, 900);
    if (!water) return 'impossible';
    toX = water.x;
    toY = water.y;
    if (Math.hypot(here.x - toX, here.y - toY) < ARRIVED) mind.actionCooldown = 0;
  } else if (kind === ORDER.eat && item < 0) {
    target = nearestFruit(world, id);
    if (target < 0) return 'impossible';
  }

  // Uma aula é mais longa que um recado. Mandar estudar e a criatura desistir
  // em vinte segundos seria mandar dar uma olhadinha.
  world.store(Order).set(id, {
    kind,
    x: toX,
    y: toY,
    detourX: 0,
    detourY: 0,
    detour: 0,
    item: target,
    patience: PATIENCE_FOR[kind] ?? PATIENCE,
  });
  // Obedecer é um ato de confiança, e ele se paga: fazer o que você pediu e
  // dar certo aproxima os dois.
  memory.record(subjects.player(), 0.25, 0.06);
  mind.commitment = 0;
  mind.attention = Math.max(mind.attention, 1.2);
  // Quem vai de má vontade não sai correndo: olha para você, pensa, e vai.
  const will = willingness(world, id, kind);
  mind.pause = will < HALFHEARTED ? 1.1 : will < 0.7 ? 0.35 : 0;
  return 'accepted';
}

const PATIENCE_FOR: Partial<Record<number, number>> = {
  [ORDER.learn]: STUDY_PATIENCE,
  [ORDER.sleep]: 60,
  [ORDER.play]: 26,
  [ORDER.home]: 45,
  [ORDER.come]: 30,
  [ORDER.stay]: 40,
  [ORDER.bring]: 45,
  [ORDER.eat]: 32,
  [ORDER.drink]: 38,
  [ORDER.run]: 9,
  [ORDER.look]: 7,
};

/** Com quem ela brinca: a bola mais perto; na falta, alguém. */
function playmateFor(world: World, id: number): number {
  const transforms = world.store(Transform);
  const here = transforms.get(id);
  if (!here) return -1;
  let best = -1;
  let nearest = 420;
  const consider = (other: number, handicap: number): void => {
    if (other === id) return;
    const spot = transforms.get(other);
    if (!spot) return;
    const distance = Math.hypot(spot.x - here.x, spot.y - here.y) + handicap;
    if (distance < nearest) {
      nearest = distance;
      best = other;
    }
  };
  if (world.hasComponent(Ball)) world.store(Ball).forEach((_ball, other) => consider(other, 0));
  world.store(Creature).forEach((_tag, other) => consider(other, 60));
  return best;
}

function nearestFruit(world: World, id: number): number {
  const transforms = world.store(Transform);
  const here = transforms.get(id);
  if (!here) return -1;
  let best = -1;
  let nearest = 520;
  world.store(Item).forEach((item, entity) => {
    if (item.kind !== 'fruit' || item.held || item.hidden || item.carriedBy >= 0) return;
    // O que já lhe fez mal ela não come nem mandada.
    if ((world.store(Memory).get(id)?.valenceOf(subjects.food(item.variant)) ?? 0) < -0.2) return;
    const spot = transforms.get(entity);
    if (!spot) return;
    const distance = Math.hypot(spot.x - here.x, spot.y - here.y);
    if (distance < nearest) {
      nearest = distance;
      best = entity;
    }
  });
  return best;
}

/** Cancela a ordem em curso (o jogador desistiu, ou ela terminou). */
export function clearOrder(world: World, id: number): void {
  const order = world.store(Order).get(id);
  if (!order) return;
  if (order.kind === ORDER.bring) dropCarried(world, id);
  world.store(Order).remove(id);
}

/** A ordem que ela está cumprindo, ou `none`. */
export const orderOf = (world: World, id: number): number =>
  world.hasComponent(Order) ? (world.store(Order).get(id)?.kind ?? ORDER.none) : ORDER.none;

/**
 * Conduz quem está sob ordem.
 *
 * Roda antes da decisão, como a camada de rotinas: enquanto a ordem vale, ela
 * impõe intenção e alvo e segura o compromisso alto, e o cérebro de utilidade
 * não interfere. A diferença para uma rotina é de origem, não de mecanismo —
 * uma nasce da própria criatura, a outra da sua mão.
 */
export const orderSystem = {
  name: 'order',
  update(world: World, dt: number): void {
    const orders = world.store(Order);
    if (orders.size === 0) return;

    const minds = world.store(Mind);
    const transforms = world.store(Transform);
    const needsStore = world.store(Needs);
    const emotionsStore = world.store(Emotions);
    const items = world.store(Item);

    const done: number[] = [];

    orders.forEach((order, self) => {
      const mind = minds.get(self);
      const here = transforms.get(self);
      const needs = needsStore.get(self);
      const emotions = emotionsStore.get(self);
      if (!mind || !here || !needs || !emotions) {
        done.push(self);
        return;
      }

      // A paciência acaba, e a urgência cancela: os dois motivos pelos quais
      // uma criatura viva para de fazer o que mandaram.
      order.patience -= dt;
      if (
        order.patience <= 0 ||
        (needs.hunger > PANIC_HUNGER && !feeds(world, order.kind, order.item)) ||
        (needs.thirst > PANIC_THIRST && !quenches(world, order.kind, order.item)) ||
        (emotions.pain > PANIC_PAIN && !RESTS.has(order.kind)) ||
        emotions.fear > TERROR
      ) {
        done.push(self);
        return;
      }

      const handled = conduct(world, self, order, mind, here, needs, emotions, dt);
      if (handled !== null) {
        if (handled) done.push(self);
        return;
      }

      if (order.kind === ORDER.eat) {
        const item = items.get(order.item);
        const spot = transforms.get(order.item);
        // A fruta sumiu (alguém comeu antes): a ordem perde o sentido.
        if (!item || !spot || item.held) {
          done.push(self);
          return;
        }
        mind.intent = 'seekFood';
        mind.targetX = spot.x;
        mind.targetY = spot.y;
        mind.targetEntity = order.item;
        mind.commitment = 2;
        return;
      }

      // Estudar é a única ordem que não termina ao chegar: ela fica ali até a
      // paciência acabar. É o que dá sentido a mandar alguém aprender — se a
      // ordem se cumprisse na chegada, a criatura daria meia-volta antes da
      // primeira palavra aparecer na tela.
      if (order.kind === ORDER.learn) {
        mind.intent = 'study';
        mind.targetX = order.x;
        mind.targetY = order.y;
        mind.targetEntity = -1;
        mind.commitment = 2;
        return;
      }

      if (order.kind === ORDER.drink) {
        mind.intent = 'seekWater';
        mind.targetX = order.x;
        mind.targetY = order.y;
        mind.targetEntity = -1;
        mind.commitment = 2;
        if (Math.hypot(here.x - order.x, here.y - order.y) < ARRIVED) done.push(self);
        return;
      }

      // Andar até o ponto. Chegando, a ordem termina e ela volta a viver.
      //
      // Empacada no caminho, ela contorna: o destino continua o mesmo, o
      // caminho é que muda. O desvio dura poucos segundos e sai perpendicular
      // ao rumo — o bastante para escapar da quina de uma pedra.
      order.detour = Math.max(0, order.detour - dt);
      if (order.detour <= 0 && mind.blocked > STUCK) {
        const dx = order.x - here.x;
        const dy = order.y - here.y;
        const len = Math.hypot(dx, dy) || 1;
        const side = world.rng.chance(0.5) ? 1 : -1;
        order.detourX = clamp(here.x + (-dy / len) * DETOUR * side, 6, world.config.width - 6);
        order.detourY = clamp(here.y + (dx / len) * DETOUR * side, 6, world.config.height - 6);
        order.detour = DETOUR_TIME;
        mind.blocked = 0;
      }
      const goingTo = order.detour > 0 ? { x: order.detourX, y: order.detourY } : order;

      mind.intent = 'wander';
      mind.targetX = goingTo.x;
      mind.targetY = goingTo.y;
      mind.targetEntity = -1;
      mind.commitment = 2;
      if (Math.hypot(here.x - order.x, here.y - order.y) < ARRIVED) {
        // Cumpriu: fica um instante satisfeita de ter feito o que pediram.
        emotions.happiness = clamp01(emotions.happiness + 0.05);
        done.push(self);
      }
    });

    for (const id of done) clearOrder(world, id);
  },
};

/** Encostar em alguém, ou na sua mão. */
const CLOSE = 26;
/** Quanto tempo ela faz força contra a pedra. */
const SHOVE = 1.5;
/** Quanto dura uma visita encomendada. */
const VISIT = 14;

/**
 * As ordens que não são "vá até ali". `true` = cumprida, `false` = ainda não,
 * `null` = não é comigo.
 */
function conduct(
  world: World,
  self: number,
  order: Order,
  mind: Mind,
  here: { x: number; y: number },
  needs: Needs,
  emotions: Emotions,
  dt: number,
): boolean | null {
  const transforms = world.store(Transform);
  const lead = (intent: Mind['intent'], x: number, y: number, entity = -1): void => {
    // Contornando uma pedra, a ordem espera a volta — como as histórias fazem.
    if ((mind.detour ?? 0) > 0) return;
    mind.intent = intent;
    mind.targetX = x;
    mind.targetY = y;
    mind.targetEntity = entity;
    mind.commitment = 2;
  };
  const pleased = (amount: number): true => {
    emotions.happiness = clamp01(emotions.happiness + amount);
    return true;
  };

  switch (order.kind) {
    case ORDER.sleep:
      lead('sleep', order.x, order.y);
      return needs.energy > 0.96 && emotions.sleepiness < 0.1;

    case ORDER.home:
      lead('wander', order.x, order.y);
      return Math.hypot(here.x - order.x, here.y - order.y) < ARRIVED ? pleased(0.05) : false;

    case ORDER.stay:
      lead('watch', order.x, order.y);
      mind.pause = Math.max(mind.pause ?? 0, 0.5);
      return false;

    case ORDER.play: {
      const spot = transforms.get(order.item);
      if (!spot) return true;
      lead('play', spot.x, spot.y, order.item);
      return needs.play < 0.06 && order.patience < 14;
    }

    case ORDER.meet: {
      const spot = transforms.get(order.item);
      if (!spot || !world.store(Creature).has(order.item)) return true;
      lead('socialize', spot.x, spot.y, order.item);
      if (Math.hypot(spot.x - here.x, spot.y - here.y) > CLOSE) return false;
      // Chegou: daí em diante é uma visita, e a paciência vira a duração dela.
      if (order.patience > VISIT) order.patience = VISIT;
      const theirs = world.store(Memory).get(order.item);
      const mine = world.store(Memory).get(self);
      mine?.record(subjects.creature(order.item), 0.5, 0.03 * dt);
      theirs?.record(subjects.creature(self), 0.5, 0.03 * dt);
      return false;
    }

    case ORDER.come: {
      const hand = handSpot(world, order);
      lead('approachPlayer', hand.x, hand.y);
      if (Math.hypot(here.x - hand.x, here.y - hand.y) > CLOSE) return false;
      mind.attention = 3;
      mind.affection = Math.max(mind.affection, 0.5);
      return pleased(0.04);
    }

    case ORDER.run: {
      // Correr a pedido não é fugir: não há medo nenhum nisso.
      lead('wander', order.x, order.y);
      mind.hurry = 0.3;
      needs.energy = clamp01(needs.energy - 0.004 * dt);
      return Math.hypot(here.x - order.x, here.y - order.y) < ARRIVED + 6 ? pleased(0.04) : false;
    }

    case ORDER.look:
      lead('watch', order.x, order.y);
      mind.attention = Math.max(mind.attention, 1.5);
      return false;

    case ORDER.use: {
      const spot = standBy(world, order.item);
      if (!spot) return true;
      lead('search', spot.x, spot.y);
      if (Math.hypot(here.x - spot.x, here.y - spot.y) > CLOSE) return false;
      // Daqui em diante não é mais ordem: é ela com a máquina.
      startVisit(world, self, order.item);
      return pleased(0.05);
    }

    case ORDER.shove: {
      lead('search', order.x, order.y);
      if (Math.hypot(here.x - order.x, here.y - order.y) > CLOSE + 10) return false;
      const behavior = world.store(Behavior).get(self);
      if (behavior && behavior.pose === POSE.none && order.patience > SHOVE) {
        behavior.pose = POSE.push;
        behavior.elapsed = 0;
        behavior.duration = SHOVE;
        order.patience = SHOVE;
        makeNoise(world, 'scrape', order.x, order.y, 0.8);
        return false;
      }
      if (order.patience > 0.2) return false;
      const scenery = world.getResource(SceneryResource);
      const index = scenery.findIndex(
        (piece) => piece.kind === 'rock' && Math.hypot(piece.x - order.x, piece.y - order.y) < 20,
      );
      if (index >= 0) turnRock(world, index);
      return pleased(0.05);
    }

    case ORDER.shake: {
      lead('search', order.x, order.y);
      if (Math.hypot(here.x - order.x, here.y - order.y) > CLOSE + 6) return false;
      const tree = world
        .getResource(SceneryResource)
        .find(
          (piece) => piece.kind === 'tree' && Math.hypot(piece.x - order.x, piece.y - order.y) < 20,
        );
      if (tree) shakeFruitFrom(world, tree);
      return pleased(0.05);
    }

    case ORDER.bring: {
      const item = world.store(Item).get(order.item);
      const spot = transforms.get(order.item);
      if (!item || !spot || item.held || (item.carriedBy >= 0 && item.carriedBy !== self)) {
        return true;
      }
      if (item.carriedBy !== self) {
        lead('search', spot.x, spot.y, order.item);
        if (Math.hypot(here.x - spot.x, here.y - spot.y) > 18) return false;
        item.carriedBy = self;
        item.vx = item.vy = 0;
        item.hidden = false;
        item.stack = 0;
        return false;
      }
      const hand = handSpot(world, order);
      lead('share', hand.x, hand.y);
      if (Math.hypot(here.x - hand.x, here.y - hand.y) > CLOSE) return false;
      item.carriedBy = -1;
      mind.attention = 3;
      world.store(Memory).get(self)?.record(subjects.player(), 0.4, 0.1);
      return pleased(0.08);
    }

    default:
      return null;
  }
}

/** Onde está a sua mão; se ela saiu do jardim, onde você a chamou. */
function handSpot(world: World, order: Order): { x: number; y: number } {
  if (world.hasResource(PlayerResource)) {
    const hand = world.getResource(PlayerResource);
    if (hand.present) {
      order.x = hand.x;
      order.y = hand.y;
    }
  }
  return order;
}
