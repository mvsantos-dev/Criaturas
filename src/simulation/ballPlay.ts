import { FORCED_POSES, MEANING, POSE, clamp01, subjects } from '@core';
import { Transform, defineComponent, type World } from '@engine';
import {
  Attributes,
  Behavior,
  Bio,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Needs,
  Personality,
} from '@creatures';
import { BY_HAND, Ball, Item, TerrainResource, ballCarry, isWaterAt, makeNoise } from '@world';
import { isBaby } from './age';
import { inTheCage } from './captivity';
import { chronicle } from './chronicle';
import { PlayerResource } from './player';
import { solids } from './solids';
import { utter } from './systems/tongueSystem';

/**
 * JOGAR BOLA.
 *
 * Era um empurrão: ela encostava e a bola saía, no mesmo tique, para o lado em que ela
 * vinha. A animação tocava por cima, sem combinar com nada. Um chute tem três tempos —
 * a perna recua, BATE, e o corpo segue o embalo — e a bola só pode sair no segundo.
 *
 * E tem um para quê. Sozinha, ela leva a bola, ou a levanta e fica cabeceando. Com
 * alguém por perto, ela PASSA: escolhe em quem, mede a força para chegar lá, e fica
 * olhando. Quem recebe para a bola no pé e devolve. O jogo não sabe o que é uma partida;
 * só conta quantos toques foram sem a bola morrer — e elas comemoram.
 *
 * Você também joga. A bola que vem parar embaixo da sua mão foi mandada para você.
 */
export type TouchStyle = 'kick' | 'header' | 'trap';

export interface Touch {
  ball: number;
  style: TouchStyle;
  /** Segundos desde que a perna começou a recuar. */
  clock: number;
  /** Já bateu. */
  done: boolean;
  /** Para quem foi: uma criatura, `BY_HAND` para você, ou -1. */
  mate: number;
  /** Para onde ela olha. */
  toX: number;
  toY: number;
  cheer: boolean;
}

export const Touch = defineComponent<Touch>('Touch');

const POSES: Readonly<Record<TouchStyle, number>> = {
  kick: POSE.kick,
  header: POSE.header,
  trap: POSE.trap,
};
const IN_THE_GAME: readonly number[] = [...Object.values(POSES), POSE.cheer, POSE.laugh];
/** Quando a bola sai, e quando o corpo termina. */
const CONTACT: Readonly<Record<TouchStyle, number>> = { kick: 0.2, header: 0.22, trap: 0.08 };
const LENGTH: Readonly<Record<TouchStyle, number>> = { kick: 0.5, header: 0.6, trap: 0.32 };
/** Quem passou fica olhando a bola ir, em vez de correr atrás dela. */
const WATCHES = 2.4;

/** De que altura até que altura se cabeceia. */
const HEAD_FROM = 9;
const HEAD_TO = 34;
/** Folga do contato: a bola andou enquanto a perna vinha. */
const STRETCH = 24;
/** Uma bola vindo mais rápido que isto pede para ser parada antes. */
const COMES_FAST = 62;

const PASS_FROM = 34;
const PASS_TO = 200;
/** Se ninguém tocar por este tempo, a contagem morreu. */
const GOES_COLD = 7;
const CHEERS_AT: readonly number[] = [3, 6, 10, 15, 21, 30, 50];
/** Quanto a vontade de brincar gasta por toque. */
const SATED = 0.055;
/** A bola perto da beirada do mundo é jogada para dentro. */
const EDGE = 34;

/** Quem está fazendo isto larga para jogar, se a bola vier. */
const OPEN: ReadonlySet<string> = new Set([
  'wander',
  'watch',
  'sunbathe',
  'socialize',
  'follow',
  'play',
  'approachPlayer',
]);

const nameOf = (world: World, id: number): string => world.store(Identity).get(id)?.name ?? '?';

/** Ela alcançou a bola. Como vai tocar depende de como a bola vem. */
export function reachBall(world: World, id: number, ballId: number): void {
  const ball = world.store(Ball).get(ballId);
  const item = world.store(Item).get(ballId);
  const spot = world.store(Transform).get(ballId);
  const here = world.store(Transform).get(id);
  const mind = world.store(Mind).get(id);
  const behavior = world.store(Behavior).get(id);
  const attributes = world.store(Attributes).get(id);
  if (!ball || !item || !spot || !here || !mind || !behavior || !attributes) return;
  if (item.held || item.carriedBy >= 0 || !world.hasComponent(Touch)) return;
  const dx = spot.x - here.x;
  const dy = spot.y - here.y;
  if (Math.hypot(dx, dy) > attributes.size + 12) return;
  // Quem está tremendo, chorando ou pedindo não chuta — só emenda um toque no outro.
  const { pose } = behavior;
  if (FORCED_POSES.includes(pose) && !IN_THE_GAME.includes(pose)) return;
  // Alta demais: ela espera embaixo. Subindo, também — quem acabou de levantar a bola
  // não a cabeceia no caminho de ida.
  if (ball.z > HEAD_TO || (ball.z > HEAD_FROM && ball.vz > 30)) return;

  const speed = Math.hypot(item.vx, item.vy);
  const coming = item.vx * dx + item.vy * dy < 0;
  let style: TouchStyle = 'kick';
  if (ball.z > HEAD_FROM) style = 'header';
  else if (speed > COMES_FAST && coming && ball.last !== id) style = 'trap';

  world.store(Touch).set(id, {
    ball: ballId,
    style,
    clock: 0,
    done: false,
    mate: -1,
    toX: spot.x,
    toY: spot.y,
    cheer: false,
  });
  behavior.pose = POSES[style];
  behavior.elapsed = 0;
  behavior.duration = LENGTH[style];
  mind.commitment = Math.max(mind.commitment, LENGTH[style] + 0.2);
  mind.actionCooldown = style === 'trap' ? LENGTH.trap + 0.05 : LENGTH[style] + 0.2;
}

/**
 * Segue com o toque começado. Devolve se o corpo ainda está nele.
 *
 * Quem apaga a pose é o resto do jogo — um susto, uma fome — e apagada a pose, acabou o
 * chute: a perna não volta sozinha.
 */
export function carryOn(world: World, id: number, dt: number): boolean {
  if (!world.hasComponent(Touch)) return false;
  const touches = world.store(Touch);
  const touch = touches.get(id);
  if (!touch) return false;
  const behavior = world.store(Behavior).get(id);
  const mind = world.store(Mind).get(id);
  const ball = world.store(Ball).get(touch.ball);
  if (!behavior || !mind || !ball) {
    touches.remove(id);
    return false;
  }
  touch.clock += dt;
  const busy = touch.clock < LENGTH[touch.style];

  if (!touch.done) {
    if (behavior.pose !== POSES[touch.style]) {
      touches.remove(id);
      return false;
    }
    if (touch.clock >= CONTACT[touch.style]) {
      touch.done = true;
      if (touch.style === 'trap') stopBall(world, id, touch);
      else strikeBall(world, id, touch);
    }
    return true;
  }
  if (busy) return true;
  if (touch.cheer) {
    touch.cheer = false;
    behavior.pose = POSE.cheer;
    behavior.elapsed = 0;
    behavior.duration = 1.1;
  }
  const watching =
    touch.mate !== -1 &&
    ball.last === id &&
    touch.clock < LENGTH[touch.style] + WATCHES &&
    (mind.intent === 'watch' || mind.intent === 'play');
  if (!watching) touches.remove(id);
  return false;
}

/** Para a bola no pé. */
function stopBall(world: World, id: number, touch: Touch): void {
  const ball = world.store(Ball).get(touch.ball);
  const item = world.store(Item).get(touch.ball);
  const spot = world.store(Transform).get(touch.ball);
  if (!ball || !item || !spot || item.held || !within(world, id, spot)) return;
  item.vx *= 0.08;
  item.vy *= 0.08;
  ball.z = 0;
  ball.vz = 0;
  ball.idle = 0;
  makeNoise(world, 'kick', spot.x, spot.y, 0.25);
}

const within = (world: World, id: number, spot: { x: number; y: number }): boolean => {
  const here = world.store(Transform).get(id);
  const size = world.store(Attributes).get(id)?.size ?? 16;
  return !!here && Math.hypot(spot.x - here.x, spot.y - here.y) <= size + STRETCH;
};

/** O pé (ou a testa) encontra a bola. */
function strikeBall(world: World, id: number, touch: Touch): void {
  const ball = world.store(Ball).get(touch.ball)!;
  const item = world.store(Item).get(touch.ball);
  const spot = world.store(Transform).get(touch.ball);
  const here = world.store(Transform).get(id)!;
  const mind = world.store(Mind).get(id)!;
  const emotions = world.store(Emotions).get(id)!;
  const strength = world.store(Attributes).get(id)?.strength ?? 0.5;
  const bio = world.store(Bio).get(id);
  const { rng } = world;
  if (!item || !spot || item.held || item.carriedBy >= 0) return;
  // Furou. A bola já não estava ali — e filhote fura mesmo com ela parada.
  const baby = !!bio && isBaby(bio);
  if (!within(world, id, spot) || (baby && rng.chance(0.14))) {
    const behavior = world.store(Behavior).get(id)!;
    behavior.pose = POSE.laugh;
    behavior.elapsed = 0;
    behavior.duration = 0.9;
    touch.clock = LENGTH[touch.style];
    return;
  }

  // A CONTA. Dois toques seguidos da mesma, no chão, não são troca nenhuma.
  const header = touch.style === 'header';
  if ((ball.idle ?? 99) > GOES_COLD) ball.rally = 0;
  const passed = ball.last !== undefined && ball.last !== id;
  const rally = (ball.rally = passed || header ? (ball.rally ?? 0) + 1 : 1);
  const from = ball.last ?? -1;
  ball.last = id;
  ball.idle = 0;
  delete ball.toYou;

  const mate = pickMate(world, id, here, spot);
  touch.mate = mate;
  if (mate === -1) alone(world, id, touch, header, strength);
  else pass(world, id, touch, mate, header, strength, baby);
  makeNoise(world, header ? 'header' : 'kick', spot.x, spot.y, 0.5 + strength * 0.5);

  joy(world, id, item.variant, mate !== -1, rally);
  if (mate !== -1) {
    // Quem passou fica no lugar, olhando.
    mind.intent = 'watch';
    mind.targetEntity = -1;
    const away = Math.hypot(touch.toX - here.x, touch.toY - here.y) || 1;
    mind.targetX = here.x + ((touch.toX - here.x) / away) * 12;
    mind.targetY = here.y + ((touch.toY - here.y) / away) * 12;
    mind.commitment = LENGTH[touch.style] + WATCHES;
    mind.actionCooldown = 0.7;
  }
  if (CHEERS_AT.includes(rally)) celebrate(world, id, touch, from, rally, spot);
  emotions.curiosity = clamp01(emotions.curiosity - 0.05);
}

/** Sozinha: leva a bola em frente, ou a levanta para cabecear. */
function alone(world: World, id: number, touch: Touch, header: boolean, strength: number): void {
  const ball = world.store(Ball).get(touch.ball)!;
  const item = world.store(Item).get(touch.ball)!;
  const spot = world.store(Transform).get(touch.ball)!;
  const here = world.store(Transform).get(id)!;
  const { rng } = world;
  const playful = world.store(Personality).get(id)?.playfulness ?? 0.5;
  const juggles = rng.chance(header ? 0.45 + playful * 0.35 : 0.12 + playful * 0.3);
  const up = juggles ? rng.range(205, 235) : 115 + strength * 65;
  const far = juggles ? rng.range(4, 16) : 60 + strength * 75;
  const ahead = Math.atan2(spot.y - here.y, spot.x - here.x) + rng.range(-0.3, 0.3);
  const angle = freeWay(world, spot, ahead, far);
  const speed = far / ballCarry(up, ball.z);
  item.vx = Math.cos(angle) * speed;
  item.vy = Math.sin(angle) * speed;
  ball.vz = up;
  touch.toX = spot.x + Math.cos(angle) * far;
  touch.toY = spot.y + Math.sin(angle) * far;
}

const TURNS: readonly number[] = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];

/** O rumo mais perto do que ela queria que não termine na água, na pedra ou na beirada. */
function freeWay(world: World, from: { x: number; y: number }, wish: number, far: number): number {
  const { width, height } = world.config;
  const terrain = world.getResource(TerrainResource);
  solids.rebuild(world);
  const clear = (angle: number): boolean => {
    for (const part of [0.5, 1]) {
      const x = from.x + Math.cos(angle) * far * part;
      const y = from.y + Math.sin(angle) * far * part;
      if (x < EDGE || y < EDGE || x > width - EDGE || y > height - EDGE) return false;
      if (solids.blocked(terrain, x, y)) return false;
    }
    return true;
  };
  for (const turn of TURNS) if (clear(wish + turn)) return wish + turn;
  // Encurralada de todo lado: para o meio do jardim, e seja o que for.
  return Math.atan2(height / 2 - from.y, width / 2 - from.x);
}

/** Para alguém. A força é a que chega lá. */
function pass(
  world: World,
  id: number,
  touch: Touch,
  mate: number,
  header: boolean,
  strength: number,
  baby: boolean,
): void {
  const ball = world.store(Ball).get(touch.ball)!;
  const item = world.store(Item).get(touch.ball)!;
  const spot = world.store(Transform).get(touch.ball)!;
  const { rng } = world;
  const caged = mate >= 0 && inTheCage(world, mate);
  const target =
    mate === BY_HAND ? world.getResource(PlayerResource) : world.store(Transform).get(mate)!;
  touch.toX = target.x;
  touch.toY = target.y;
  const away = Math.hypot(target.x - spot.x, target.y - spot.y);
  // Por cima das pedras, só bem alto.
  const up = caged ? 255 : header ? 160 : 95 + Math.min(80, away * 0.55);
  const reach = Math.max(18, away - (mate === BY_HAND || caged ? 0 : 10));
  const speed = Math.min(150 + strength * 150, reach / ballCarry(up, ball.z));
  const wide = baby ? 0.3 : 0.1;
  const angle =
    Math.atan2(target.y - spot.y, target.x - spot.x) + (caged ? 0 : rng.range(-wide, wide));
  item.vx = Math.cos(angle) * speed;
  item.vy = Math.sin(angle) * speed;
  ball.vz = up;

  if (mate === BY_HAND) {
    ball.toYou = world.tick;
    utter(world, id, [MEANING.player]);
    return;
  }
  if (caged) {
    // De dentro das pedras, uma bola que cai do céu é alguém que lembrou.
    const theirs = world.store(Emotions).get(mate);
    if (theirs) {
      theirs.happiness = clamp01(theirs.happiness + 0.2);
      theirs.fear = clamp01(theirs.fear - 0.15);
      theirs.loneliness = clamp01(theirs.loneliness - 0.35);
    }
    const memory = world.store(Memory).get(mate);
    memory?.record(subjects.creature(id), 0.9, 0.3);
    memory?.addEpisode({
      text: `${nameOf(world, id)} jogou a bola para mim por cima das pedras`,
      valence: 0.8,
      intensity: 0.8,
      emotion: 'alegria',
      tick: world.tick,
      x: target.x,
      y: target.y,
      actor: nameOf(world, id),
    });
    return;
  }
  const mind = world.store(Mind).get(mate)!;
  mind.intent = 'play';
  mind.targetEntity = touch.ball;
  mind.targetX = target.x;
  mind.targetY = target.y;
  mind.commitment = 3;
  mind.pause = 0;
  mind.actionCooldown = Math.min(mind.actionCooldown, 0.1);
  world.store(Touch).remove(mate);
}

/** Em quem ela joga? Em quem já está no jogo, em quem ela gosta, em quem está à toa. */
function pickMate(
  world: World,
  id: number,
  here: { x: number; y: number },
  spot: { x: number; y: number },
): number {
  const memory = world.store(Memory).get(id);
  const terrain = world.getResource(TerrainResource);
  const { rng } = world;
  const dry = (x: number, y: number): boolean => {
    for (const part of [0.35, 0.65, 0.9]) {
      const px = spot.x + (x - spot.x) * part;
      const py = spot.y + (y - spot.y) * part;
      if (isWaterAt(terrain, px, py)) return false;
    }
    return true;
  };
  let best = -1;
  let score = 0.12;
  world.store(Creature).forEach((_tag, other) => {
    if (other === id) return;
    const at = world.store(Transform).get(other);
    const mind = world.store(Mind).get(other);
    const needs = world.store(Needs).get(other);
    const emotions = world.store(Emotions).get(other);
    const behavior = world.store(Behavior).get(other);
    if (!at || !mind || !needs || !emotions || !behavior) return;
    const away = Math.hypot(at.x - here.x, at.y - here.y);
    if (away < PASS_FROM || away > PASS_TO) return;
    const liked = memory?.valenceOf(subjects.creature(other)) ?? 0;
    const caged = inTheCage(world, other);
    if (caged) {
      if (liked < 0.15 || away > 150) return;
    } else {
      if (!OPEN.has(mind.intent) || emotions.fear > 0.4 || emotions.pain > 0.3) return;
      if (needs.play < 0.08 && mind.intent !== 'play') return;
      if (behavior.pose !== POSE.none && mind.intent !== 'play' && mind.intent !== 'watch') return;
    }
    const inTheGame = mind.intent === 'play' || (world.store(Touch).get(other)?.mate ?? -1) !== -1;
    const wants = (inTheGame ? 0.8 : needs.play * 0.35) + liked * 0.6 + (caged ? 0.3 : 0);
    const rated = wants - (away / PASS_TO) * 0.35;
    if (rated > score && dry(at.x, at.y)) {
      score = rated;
      best = other;
    }
  });

  // E VOCÊ, se a sua mão está ali.
  const player = world.hasResource(PlayerResource) ? world.getResource(PlayerResource) : null;
  if (player?.present && !player.menace) {
    const away = Math.hypot(player.x - here.x, player.y - here.y);
    const liked = memory?.valenceOf(subjects.player()) ?? 0;
    if (away > PASS_FROM && away < PASS_TO && liked > 0.08 && dry(player.x, player.y)) {
      if (rng.chance(best === -1 ? 0.4 + liked * 0.4 : 0.12 + liked * 0.2)) return BY_HAND;
    }
  }
  return best;
}

/** O que o toque deixa nela. */
function joy(world: World, id: number, variant: number, shared: boolean, rally: number): void {
  const emotions = world.store(Emotions).get(id)!;
  const needs = world.store(Needs).get(id)!;
  const memory = world.store(Memory).get(id);
  const here = world.store(Transform).get(id)!;
  emotions.happiness = clamp01(emotions.happiness + 0.05 + Math.min(rally, 6) * 0.008);
  emotions.loneliness = clamp01(emotions.loneliness - (shared ? 0.12 : 0.05));
  needs.energy = clamp01(needs.energy - 0.008);
  // E SACIA. Sem isto a bola era a única coisa do jardim de que ninguém se cansava: a
  // criatura ficava num canto empurrando até a energia acabar, esquecida do mundo.
  needs.play = clamp01(needs.play - SATED);
  if (!memory) return;
  memory.record(subjects.player(), 0.12, 0.05);
  // E A COISA EM SI FICA NA LEMBRANÇA — não só quem a deu, a BOLA. A nota sai do HUMOR do
  // momento: duas criaturas que chutaram a mesma bola em dias diferentes ficam com
  // opiniões diferentes sobre ela, e é de coisa arbitrária assim que se faz tradição.
  memory.record(subjects.thing(variant), 0.2 + emotions.happiness * 0.6, 0.08);
  if (world.rng.chance(0.06)) {
    memory.addEpisode({
      text: 'Brinquei com a bola',
      valence: 0.7,
      intensity: 0.45,
      emotion: 'alegria',
      tick: world.tick,
      x: here.x,
      y: here.y,
    });
  }
}

/** Tantos toques sem a bola morrer: quem está no jogo comemora, e uma gosta mais da outra. */
function celebrate(
  world: World,
  id: number,
  touch: Touch,
  from: number,
  rally: number,
  spot: { x: number; y: number },
): void {
  touch.cheer = true;
  makeNoise(world, 'cheer', spot.x, spot.y, Math.min(1, 0.4 + rally * 0.08));
  const warm = Math.min(0.35, 0.1 + rally * 0.02);
  const mine = world.store(Memory).get(id);
  const with_ = from === BY_HAND ? 'você' : from >= 0 && from !== id ? nameOf(world, from) : null;
  if (from === BY_HAND) mine?.record(subjects.player(), 0.9, warm);
  else if (from >= 0 && from !== id) {
    mine?.record(subjects.creature(from), 0.9, warm);
    world.store(Memory).get(from)?.record(subjects.creature(id), 0.9, warm);
  }
  if (rally < 6) return;
  const text = with_
    ? `Troquei ${rally} passes com ${with_} sem a bola parar`
    : `Dei ${rally} cabeçadas sem deixar a bola cair`;
  mine?.addEpisode({
    text,
    valence: 0.9,
    intensity: Math.min(1, 0.5 + rally * 0.03),
    emotion: 'alegria',
    tick: world.tick,
    x: spot.x,
    y: spot.y,
    ...(with_ ? { actor: with_ } : {}),
  });
  const who = nameOf(world, id);
  chronicle(
    world,
    `troca-${rally}`,
    with_ === 'você'
      ? `Você e ${who} trocaram ${rally} passes sem a bola parar`
      : with_
        ? `${who} e ${with_} trocaram ${rally} passes sem a bola parar`
        : `${who} deu ${rally} cabeçadas sem deixar a bola cair`,
    true,
  );
}

/** Você jogou. Se ela tinha acabado de passar para você, a conta continua. */
export function tossed(world: World, ballId: number): void {
  if (!world.hasComponent(Ball)) return;
  const ball = world.store(Ball).get(ballId);
  if (!ball) return;
  const answering = (ball.last ?? -1) >= 0 && (ball.idle ?? 99) < GOES_COLD * 1.6;
  ball.rally = answering ? (ball.rally ?? 0) + 1 : 1;
  ball.last = BY_HAND;
  ball.idle = 0;
  delete ball.toYou;
}

/** A troca em curso perto daqui, para a tela contar em voz alta. */
export function rallyNear(world: World, x: number, y: number): number {
  let best = 0;
  if (!world.hasComponent(Ball)) return 0;
  world.store(Ball).forEach((ball, id) => {
    const spot = world.store(Transform).get(id);
    if (spot && Math.hypot(spot.x - x, spot.y - y) < 24) best = Math.max(best, ball.rally ?? 0);
  });
  return best;
}

/** Quem acabou de mandar a bola para a sua mão, e em que tique. */
export function passedToYou(world: World): { id: number; tick: number } | null {
  let found: { id: number; tick: number } | null = null;
  if (!world.hasComponent(Ball)) return null;
  world.store(Ball).forEach((ball) => {
    if (ball.toYou !== undefined && (ball.last ?? -1) >= 0) {
      if (!found || ball.toYou > found.tick) found = { id: ball.last!, tick: ball.toYou };
    }
  });
  return found;
}
