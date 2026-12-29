import { clamp } from '@core';
import { Transform, defineComponent, type System, type World } from '@engine';
import { BOULDER_RADIUS, Item, VARIANT } from './items';
import { makeNoise } from './noises';
import { SceneryResource } from './scenery';
import { TerrainResource } from './terrainResource';
import { isWaterAt } from './terrain';

/**
 * A BOLA QUICA.
 *
 * Todo o resto do jardim vive achatado no chão: uma fruta rola, uma pedra fica.
 * A bola é a única coisa que sai do chão, e é isso que a torna um brinquedo —
 * uma coisa que só faz sentido enquanto se mexe.
 *
 * A altura vive aqui e não no `Transform` de propósito. `Transform` é a posição
 * no MUNDO, e é ela que a colisão, a percepção e a memória de lugar usam; a
 * altura é uma terceira dimensão que só existe para o desenho e para o salto.
 * Misturar as duas faria a criatura procurar a bola no lugar errado enquanto ela
 * estivesse no ar.
 */

export interface Ball {
  /** Altura acima do chão, em pixels de mundo. */
  z: number;
  /**
   * A altura do tique anterior, guardada só para o desenho.
   *
   * A simulação anda a 20 Hz e a tela a 60: sem isto, a bola subiria aos
   * saltos, três quadros parada e um pulando. É o mesmo `prevX`/`prevY` do
   * `Transform`, aplicado à terceira dimensão.
   */
  prevZ: number;
  /** Velocidade vertical. */
  vz: number;
  /** Relógio do rolamento, avança com a distância percorrida. */
  roll: number;
  /** Segundos restantes do quadro de impacto — o esmagado ao bater no chão. */
  hit: number;
  /** Quem tocou por último: uma criatura, ou `BY_HAND`. */
  last?: number;
  /** Quantos toques seguidos sem a brincadeira morrer. */
  rally?: number;
  /** Segundos desde o último toque. */
  idle?: number;
  /** Está boiando. */
  wet?: boolean;
  /** Em que tique alguém a mandou para a sua mão. */
  toYou?: number;
}

/** Quem tocou por último foi você. */
export const BY_HAND = -2;

export const Ball = defineComponent<Ball>('Ball');

/**
 * Gravidade, em pixels de mundo por segundo ao quadrado.
 *
 * Bem mais fraca que a da Terra de propósito. Com gravidade "certa" a bola
 * cumpria todo o quique em um terço de segundo: no papel a física estava
 * perfeita e na tela a bola parecia colada no chão. O que importa aqui não é
 * a aceleração real, é o TEMPO DE VOO — ele precisa durar o bastante para o
 * olho acompanhar e para a criatura decidir ir atrás.
 */
const GRAVITY = 420;
/**
 * O quanto ela devolve a cada quique.
 *
 * Uma bola de brinquedo, nem pedra nem bola de basquete. Com 0,45 ela dava um
 * quique de cinco pixels e assentava — invisível. Com 0,62 ela pula quatro
 * vezes, cada uma pouco mais da metade da anterior, e leva uns dois segundos
 * para descansar: dá tempo de ver e dá vontade de correr atrás.
 */
const RESTITUTION = 0.62;
/** Abaixo disto ela para de quicar e passa a rolar. */
const REST_SPEED = 26;
/** Quanto tempo dura o quadro de esmagado. */
const HIT_TIME = 0.09;
/** Um quadro de rolamento a cada tantos pixels percorridos. */
const ROLL_PER_PIXEL = 1 / 9;

/**
 * O AR SEGURA POUCO, O CHÃO SEGURA MAIS, A ÁGUA SEGURA TUDO.
 *
 * Antes ela usava o atrito das frutas, que é o de uma coisa arrastando na terra: um
 * chute morria a trinta pixels do pé, no meio do primeiro pulo. Bola chutada tem de
 * CHEGAR em alguém — sem isso não existe passe, e sem passe não existe brincar junto.
 */
const AIR = 0.45;
const GRASS = 1.9;
const WATER = 4;
/** O quanto ela guarda da corrida em cada quique. */
const SKID = 0.86;
/** Tamanho dela, para bater nas coisas. */
const RADIUS = 5;
/** Acima disto passa por cima da pedra; e disto, por entre os galhos. */
const OVER_STONE = 20;
const OVER_TREE = 34;
const TRUNK = 6;
const ROCK = 9;
/** O que sobra depois de bater em pedra, e em tronco. */
const OFF_STONE = 0.72;
const OFF_TREE = 0.5;
/** A correnteza que a devolve à margem. */
const DRIFT = 16;

/**
 * POR QUANTOS SEGUNDOS DE CORRIDA ela ainda vai, saindo com esta força para cima.
 *
 * O caminho no chão é proporcional à velocidade de saída, então basta correr a conta uma
 * vez com velocidade um: distância = velocidade × isto. É como a criatura sabe com que
 * força chutar para a bola chegar NA outra, e não passar reto.
 */
export function ballCarry(up: number, from = 0): number {
  const dt = 0.05;
  let z = from;
  let vz = up;
  let v = 1;
  let gone = 0;
  for (let i = 0; i < 160 && v > 0.03; i++) {
    gone += v * dt;
    if (z > 0 || vz > 0) {
      vz -= GRAVITY * dt;
      z += vz * dt;
      if (z <= 0) {
        z = 0;
        vz = -vz * RESTITUTION;
        v *= SKID;
        if (vz < REST_SPEED) vz = 0;
      }
    }
    v *= 1 - (z > 0 || vz > 0 ? AIR : GRASS) * dt;
  }
  return gone;
}

/** Onde ela vai tocar o chão. Quem corre atrás corre para lá. */
export function ballLanding(world: World, entity: number): { x: number; y: number } | null {
  const ball = world.store(Ball).get(entity);
  const item = world.store(Item).get(entity);
  const spot = world.store(Transform).get(entity);
  if (!ball || !item || !spot) return null;
  if (ball.z <= 2 && ball.vz <= 0) return { x: spot.x, y: spot.y };
  const t = (ball.vz + Math.sqrt(ball.vz * ball.vz + 2 * GRAVITY * ball.z)) / GRAVITY;
  return {
    x: clamp(spot.x + item.vx * t, 4, world.config.width - 4),
    y: clamp(spot.y + item.vy * t, 4, world.config.height - 4),
  };
}

/** Dá um empurrão na bola — de uma criatura, de um arremesso ou de um chute. */
export function kickBall(world: World, entity: number, up: number): void {
  if (!world.hasComponent(Ball)) return;
  const ball = world.store(Ball).get(entity);
  if (ball) ball.vz = Math.max(ball.vz, up);
}

export const ballSystem: System = {
  name: 'ball',
  update(world, dt) {
    if (!world.hasComponent(Ball)) return;
    const balls = world.store(Ball);
    if (balls.size === 0) return;
    const items = world.store(Item);
    const transforms = world.store(Transform);

    balls.forEach((ball, entity) => {
      const item = items.get(entity);
      if (!item) return;

      ball.prevZ = ball.z;
      ball.idle = (ball.idle ?? 0) + dt;
      if (ball.hit > 0) ball.hit = Math.max(0, ball.hit - dt);

      // Na mão do jogador ela fica suspensa, parada: quem segura, segura.
      if (item.held || item.carriedBy >= 0) {
        ball.z = 0;
        ball.vz = 0;
        ball.wet = false;
        return;
      }
      const spot = transforms.get(entity);

      // Voo.
      const flying = ball.z > 0 || ball.vz > 0;
      if (flying) {
        ball.vz -= GRAVITY * dt;
        ball.z += ball.vz * dt;
        if (ball.z <= 0) {
          ball.z = 0;
          const struck = -ball.vz;
          // Bateu: devolve parte, e perde um pouco da corrida horizontal
          // também — uma bola que bate no chão não sai do quique com a mesma
          // velocidade de antes.
          ball.vz = struck * RESTITUTION;
          item.vx *= SKID;
          item.vy *= SKID;
          ball.hit = HIT_TIME;
          if (ball.vz < REST_SPEED) ball.vz = 0;
          if (spot && struck > 45) {
            makeNoise(world, 'bounce', spot.x, spot.y, Math.min(1, struck / 260));
          }
        }
      }

      if (spot) {
        float(world, ball, item, spot, dt);
        offTheWalls(world, ball, item, spot);
      }
      const drag = ball.wet ? WATER : ball.z > 0 || ball.vz > 0 ? AIR : GRASS;
      const kept = Math.max(0, 1 - drag * dt);
      item.vx *= kept;
      item.vy *= kept;

      // Rolando: o relógio anda com a distância, como o passo da criatura.
      const speed = Math.hypot(item.vx, item.vy);
      ball.roll += speed * dt * ROLL_PER_PIXEL;
      ball.z = clamp(ball.z, 0, 400);
    });
  },
};

type Spot = { x: number; y: number };

/** Caiu no lago: espirra, boia, e a água a devolve à margem mais perto. */
function float(world: World, ball: Ball, item: Item, spot: Spot, dt: number): void {
  if (!world.hasResource(TerrainResource)) return;
  const terrain = world.getResource(TerrainResource);
  if (ball.z > 1 || !isWaterAt(terrain, spot.x, spot.y)) {
    // Só saiu da água quando está FORA dela: no meio de um quique, ainda não.
    if (ball.z <= 1) ball.wet = false;
    return;
  }
  if (!ball.wet) {
    ball.wet = true;
    ball.vz = 0;
    makeNoise(world, 'splash', spot.x, spot.y);
  }
  for (let reach = 8; reach <= 160; reach += 8) {
    for (let turn = 0; turn < 12; turn++) {
      const angle = (turn / 12) * Math.PI * 2;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      // Um passo a mais para dentro da terra: parar na linha é voltar a boiar.
      if (isWaterAt(terrain, spot.x + x * reach, spot.y + y * reach)) continue;
      item.vx += x * DRIFT * (WATER * dt);
      item.vy += y * DRIFT * (WATER * dt);
      return;
    }
  }
}

/** Bate na beirada do mundo, nas pedras que você ergueu, nas rochas e nos troncos. */
function offTheWalls(world: World, ball: Ball, item: Item, spot: Spot): void {
  const { width, height } = world.config;
  if (spot.x <= 4 && item.vx < 0) item.vx *= -OFF_STONE;
  if (spot.x >= width - 4 && item.vx > 0) item.vx *= -OFF_STONE;
  if (spot.y <= 4 && item.vy < 0) item.vy *= -OFF_STONE;
  if (spot.y >= height - 4 && item.vy > 0) item.vy *= -OFF_STONE;

  const bounce = (x: number, y: number, reach: number, keep: number): boolean => {
    const dx = spot.x - x;
    const dy = spot.y - y;
    const away = Math.hypot(dx, dy);
    if (away >= reach) return false;
    const nx = away > 0.01 ? dx / away : 1;
    const ny = away > 0.01 ? dy / away : 0;
    const into = item.vx * nx + item.vy * ny;
    spot.x = clamp(x + nx * reach, 3, width - 3);
    spot.y = clamp(y + ny * reach, 3, height - 3);
    if (into >= 0) return true;
    item.vx = (item.vx - 2 * into * nx) * keep;
    item.vy = (item.vy - 2 * into * ny) * keep;
    if (into < -26) {
      ball.hit = HIT_TIME;
      makeNoise(world, 'clack', spot.x, spot.y, Math.min(1, -into / 160));
    }
    return true;
  };

  if (ball.z < OVER_STONE) {
    const transforms = world.store(Transform);
    let struck = false;
    world.store(Item).forEach((other, id) => {
      if (struck || other.kind !== 'boulder' || other.held) return;
      const at = transforms.get(id);
      if (at) struck = bounce(at.x, at.y, BOULDER_RADIUS + RADIUS, OFF_STONE);
    });
    if (struck) return;
  }
  // Parada, ninguém bate em nada — e o jardim tem centenas de árvores.
  if (Math.hypot(item.vx, item.vy) < 12 || ball.z > OVER_TREE) return;
  if (!world.hasResource(SceneryResource)) return;
  for (const piece of world.getResource(SceneryResource)) {
    if (Math.abs(piece.x - spot.x) > 16 || Math.abs(piece.y - spot.y) > 16) continue;
    if (piece.kind === 'tree') {
      if (piece.growth > 0.3 && bounce(piece.x, piece.y, TRUNK + RADIUS, OFF_TREE)) return;
    } else if (piece.kind === 'rock' && ball.z < OVER_STONE) {
      if (bounce(piece.x, piece.y, ROCK + RADIUS, OFF_STONE)) return;
    }
  }
}

/**
 * O QUADRO DA BOLA, dado o estado dela.
 *
 * Os seis desenhos da ficha, na ordem em que ela os nomeia: no ar, caindo,
 * impacto, subindo, rola 1, rola 2. A escolha mora aqui, no mundo, e não no
 * renderer, porque quem sabe se a bola está subindo é a física — o desenho só
 * obedece.
 */
export function ballVariant(ball: Ball, speed: number): number {
  if (ball.hit > 0) return VARIANT.ballHit;
  if (ball.z > 2) {
    if (ball.vz > 40) return VARIANT.ballRise;
    if (ball.vz < -40) return VARIANT.ballFall;
    return VARIANT.ballAir;
  }
  if (speed > 6) return Math.floor(ball.roll) % 2 === 0 ? VARIANT.ballRoll1 : VARIANT.ballRoll2;
  return VARIANT.ball;
}
