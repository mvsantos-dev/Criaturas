import {
  MACHINE,
  MACHINE_FOOT,
  MACHINE_FRAMES,
  MACHINE_H,
  TRASGO_FOOT,
  TRASGO_FRAME,
  TRASGO_H,
} from '@core';
import { Sprite, Texture, type Container, type Graphics } from 'pixi.js';
import { isoDepth, isoX, isoY } from '../iso';
import { rasterTexture } from '../pixel/rasterTexture';
import {
  BEAST_FOOT,
  BEAST_FRAME,
  BEAST_MIDDLE,
  BEAST_PIXEL,
  paintBeast,
  rising,
} from '../textures/beast';
import { HERB_PIXEL, herbTextures } from '../textures/herbs';
import { MACHINE_PIXEL, machineTextures } from '../textures/machines';
import { BURROW_H, TRASGO_PIXEL, TrasgoWardrobe, burrowTextures } from '../textures/trasgo';
import { STONE_FOOT, STONE_PIXEL, paintStones } from '../textures/stones';

/**
 * O QUE FICA DE PÉ ENTRE ELAS: a pedra, a bola e a fera.
 *
 * Todo objeto era desenhado numa camada só, por cima das criaturas. Para uma fruta não
 * fazia diferença. Para uma PEDRA fazia toda: presa numa roda, ela aparecia atrás das
 * doze, inclusive das que estavam no fundo — não parecia uma cerca, parecia um monte.
 * Aqui eles entram na mesma ordem de profundidade de quem anda, e a cerca tem frente e
 * tem fundo.
 *
 * E têm SOMBRA no chão, separada do corpo. É ela que diz a altura: uma pedra caindo é
 * uma mancha que cresce debaixo de alguém que ainda não olhou para cima.
 */
export interface BeastView {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  mood: 'rising' | 'prowling' | 'chasing' | 'biting' | 'cowed' | 'sinking';
  clock: number;
  hurt: number;
}

/** Um trasgo, como a simulação o conta. O que ele faz vira o quadro. */
export interface TrasgoSprite {
  id: number;
  genes: readonly number[];
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  doing: string;
  clock: number;
  friend: boolean;
  loaded: boolean;
  grown: number;
}

export interface HerbSprite {
  id: number;
  kind: number;
  x: number;
  y: number;
  ripe: boolean;
}

export interface MachineView {
  id: number;
  kind: number;
  x: number;
  y: number;
  running: boolean;
  held: boolean;
  /** Quem está em cima; -1 = ninguém. */
  rider: number;
}

/** Quadros por segundo de cada uma, funcionando. */
const MACHINE_FPS: Readonly<Record<number, number>> = {
  [MACHINE.music]: 5,
  [MACHINE.swing]: 5,
  [MACHINE.fountain]: 8,
  [MACHINE.fire]: 7,
  [MACHINE.fruiter]: 3.4,
  [MACHINE.incubator]: 1.6,
  [MACHINE.door]: 6,
};
/** Estas nunca param: não têm quadro de descanso. */
const NEVER_STILL: ReadonlySet<number> = new Set([MACHINE.fire, MACHINE.door, MACHINE.incubator]);
const HELD_MACHINE_LIFT = 22;
/** O vaivém do assento, no mesmo compasso do desenho: esquerda, meio, direita, meio. */
const SWAY: readonly number[] = [0, -4, 0, 4, 0];
const SEAT = 5;

interface Body {
  sprite: Sprite;
  seen: number;
  x: number;
  y: number;
  lift: number;
  spin: number;
  /** 1 = acabou de bater em alguma coisa; vai a zero. */
  shock: number;
  size: number;
}

interface Ride {
  dx: number;
  up: number;
  x: number;
  y: number;
}

const INK = 0x1a2418;
const RISE_STEPS = 10;
/** De que altura a sombra de uma pedra caindo começa a aparecer. */
const FAR = 170;
const BALL_SIZE = 7;
/** Rastro: quantas posições antigas a bola deixa no ar quando vai depressa. */
const TRAIL = 5;

/** O que ele está fazendo, no quadro certo. */
function frameOf(view: TrasgoSprite, stride: number, speed: number, elapsed: number): number {
  const F = TRASGO_FRAME;
  const two = (pair: readonly [number, number], pace: number): number =>
    pair[Math.floor(elapsed * pace + view.id) % 2]!;
  switch (view.doing) {
    case 'sleep':
      return F.sleep;
    case 'held':
      return two(F.held, 6);
    case 'laugh':
      return view.friend ? F.fond : two(F.laugh, 7);
    case 'eat':
      return two(F.eat, 5);
    case 'cower':
      return F.cower;
    case 'dizzy':
      return F.cower;
    case 'strike':
      return view.clock < 0.5 ? F.hit : F.laugh[0];
    default:
      break;
  }
  if (view.loaded) return F.carry[Math.floor(stride) % 2]!;
  if (speed > 2) return F.walk[Math.floor(stride) % 4]!;
  return view.friend ? F.fond : F.still;
}

export class Standing {
  private readonly bodies = new Map<number, Body>();
  private readonly riders = new Map<number, Ride>();
  private readonly machines = machineTextures();
  private readonly herbs = herbTextures();
  private readonly wardrobe = new TrasgoWardrobe();
  private readonly burrows = burrowTextures();
  private readonly mound = new Sprite();
  private readonly stones: Texture[];
  private readonly beastArt: Texture[];
  private readonly beastRise: Texture[];
  private readonly beastSprite = new Sprite();
  private readonly trail: Array<{ x: number; y: number; lift: number }> = [];
  private trailOf = -1;
  private frame = 0;
  private stride = 0;
  private facing = 1;
  private lastX = 0;

  constructor(
    private readonly layer: Container,
    /** Aqui um círculo é um círculo no chão. */
    private readonly shadow: Graphics,
    private readonly air: Graphics,
  ) {
    this.stones = paintStones().map(rasterTexture);
    const beast = paintBeast();
    this.beastArt = beast.map(rasterTexture);
    this.beastRise = Array.from({ length: RISE_STEPS }, (_unused, i) =>
      rasterTexture(rising(beast[BEAST_FRAME.still]!, (i + 1) / RISE_STEPS)),
    );
    this.beastSprite.anchor.set(BEAST_MIDDLE, BEAST_FOOT);
    this.beastSprite.visible = false;
    layer.addChild(this.beastSprite);
    this.mound.visible = false;
    this.mound.anchor.set(0.5, (BURROW_H - 3) / BURROW_H);
    layer.addChild(this.mound);
  }

  begin(): void {
    this.frame += 1;
    this.air.clear();
  }

  /** Some com quem não apareceu neste quadro. */
  end(): void {
    for (const [id, body] of this.bodies) {
      if (body.seen === this.frame) continue;
      this.layer.removeChild(body.sprite);
      body.sprite.destroy();
      this.bodies.delete(id);
    }
  }

  private bodyOf(id: number, x: number, y: number, lift: number): Body {
    let body = this.bodies.get(id);
    if (!body) {
      const sprite = new Sprite();
      this.layer.addChild(sprite);
      body = { sprite, seen: 0, x, y, lift, spin: 0, shock: 0, size: 0 };
      this.bodies.set(id, body);
    }
    body.seen = this.frame;
    return body;
  }

  stone(id: number, x: number, y: number, lift: number, held: boolean, dt: number): void {
    const body = this.bodyOf(id, x, y, lift);
    const { sprite } = body;
    if (sprite.texture === Texture.EMPTY) {
      const look = id % this.stones.length;
      sprite.texture = this.stones[look]!;
      sprite.anchor.set(0.5, STONE_FOOT);
      // Uma pequena, uma grande, uma virada: doze pedras, e não doze cópias.
      body.size = 0.92 + ((id * 7) % 5) * 0.045;
      body.spin = (id >> 2) % 2 === 0 ? 1 : -1;
    }
    if (body.lift > 3 && lift <= 3) body.shock = 1;
    // Alguém a está empurrando: ela range de um lado para o outro.
    const pushed = lift <= 0 && Math.hypot(x - body.x, y - body.y) > 0.001 && !held;
    body.shock = Math.max(0, body.shock - dt * 4.5);
    const squash = body.shock * 0.2;
    const scale = STONE_PIXEL * body.size;
    sprite.scale.set(scale * body.spin * (1 + squash), scale * (1 - squash));
    sprite.rotation = pushed ? Math.sin(this.frame * 0.9) * 0.035 : 0;
    // O pé do desenho desce um tanto: o centro da pedra é o meio do disco que barra.
    sprite.position.set(isoX(x, y), isoY(x, y) + 6 - lift);
    // Ainda no alto, ela passa na frente de tudo.
    sprite.zIndex = isoDepth(x, y) + (lift > 40 ? 90 : 0);
    const near = 1 - Math.min(1, lift / FAR);
    this.shadow
      .circle(x + 3, y + 3, 6 + 10 * near)
      .fill({ color: INK, alpha: held ? 0.2 : 0.1 + near * 0.2 });
    body.x = x;
    body.y = y;
    body.lift = lift;
  }

  /** Um pé de erva: cheio, ou esperando a folha voltar. */
  herb({ id, kind, x, y, ripe }: HerbSprite): void {
    const { sprite } = this.bodyOf(id, x, y, 0);
    const art = this.herbs.get(kind);
    if (!art) return;
    sprite.texture = ripe ? art.ripe : art.bare;
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(HERB_PIXEL);
    sprite.position.set(isoX(x, y), isoY(x, y) + 3);
    sprite.zIndex = isoDepth(x, y);
    this.shadow.circle(x + 1, y + 1, ripe ? 7 : 4).fill({ color: INK, alpha: 0.16 });
  }

  /** A toca. Com ovo dentro, há olhos no escuro de vez em quando. */
  burrow(at: { x: number; y: number; egg: boolean } | null | undefined, elapsed: number): void {
    this.mound.visible = !!at;
    if (!at) return;
    const watching = at.egg && Math.sin(elapsed * 0.9) > 0.55 ? 1 : 0;
    this.mound.texture = this.burrows[watching]!;
    this.mound.position.set(isoX(at.x, at.y), isoY(at.x, at.y));
    // O fundo do monte: quem chega na porta passa na frente.
    this.mound.zIndex = isoDepth(at.x, at.y) - 6;
    this.shadow.circle(at.x + 2, at.y + 2, 17).fill({ color: INK, alpha: 0.22 });
  }

  trasgo(view: TrasgoSprite, alpha: number, dt: number, elapsed: number): void {
    const x = view.prevX + (view.x - view.prevX) * alpha;
    const y = view.prevY + (view.y - view.prevY) * alpha;
    const held = view.doing === 'held';
    const lift = held ? 18 : 0;
    const body = this.bodyOf(view.id, x, y, lift);
    const { sprite } = body;
    const went = isoX(x, y) - isoX(body.x, body.y);
    if (Math.abs(went) > 0.05 && Math.abs(went) < 40) body.size = went > 0 ? 1 : -1;
    const speed = Math.hypot(view.x - view.prevX, view.y - view.prevY) * 20;
    // O passo é do chão que ele andou, e não do relógio.
    body.spin += (speed * dt) / 6.5;
    sprite.texture = this.wardrobe.sheet(view.genes)[frameOf(view, body.spin, speed, elapsed)]!;
    sprite.anchor.set(0.5, TRASGO_FOOT / TRASGO_H);
    const scale = TRASGO_PIXEL * view.grown;
    const breath = view.doing === 'sleep' ? 1 + Math.sin(elapsed * 2.2) * 0.04 : 1;
    sprite.scale.set((body.size || 1) * scale, scale * breath);
    sprite.rotation = view.doing === 'dizzy' ? Math.sin(view.clock * 9) * 0.18 : 0;
    const hop = view.doing === 'laugh' ? Math.abs(Math.sin(view.clock * 11)) * 2.4 : 0;
    sprite.position.set(isoX(x, y), isoY(x, y) + 2 - lift - hop);
    sprite.zIndex = isoDepth(x, y) + (held ? 90 : 0);
    this.shadow.circle(x + 1, y + 1, (held ? 5 : 8) * view.grown).fill({ color: INK, alpha: 0.2 });
    body.x = x;
    body.y = y;
  }

  /** A máquina, e o que ela faz. Quem está no balanço vai junto: ver `riderOf`. */
  machine(view: MachineView, elapsed: number): void {
    const { id, kind, x, y } = view;
    const lift = view.held ? HELD_MACHINE_LIFT : 0;
    const { sprite } = this.bodyOf(id, x, y, lift);
    const frames = this.machines.get(kind);
    if (!frames) return;
    const step = Math.floor(elapsed * (MACHINE_FPS[kind] ?? 5) + id);
    const frame = NEVER_STILL.has(kind)
      ? step % MACHINE_FRAMES
      : view.running
        ? 1 + (step % (MACHINE_FRAMES - 1))
        : 0;
    sprite.texture = frames[frame]!;
    sprite.anchor.set(0.5, MACHINE_FOOT / MACHINE_H);
    sprite.scale.set(MACHINE_PIXEL);
    sprite.position.set(isoX(x, y), isoY(x, y) + 4 - lift);
    sprite.zIndex = isoDepth(x, y) + (view.held ? 90 : 0);
    this.shadow.circle(x + 2, y + 2, view.held ? 9 : 13).fill({ color: INK, alpha: 0.2 });
    if (view.rider >= 0) {
      this.riders.set(view.rider, { dx: (SWAY[frame] ?? 0) * MACHINE_PIXEL, up: SEAT, x, y });
    }
  }

  /** O quanto o balanço leva quem está nele. */
  riderOf(id: number): Ride | undefined {
    return this.riders.get(id);
  }

  forgetRiders(): void {
    this.riders.clear();
  }

  /**
   * A BOLA: gira com o chão que percorre, estica no ar, amassa quando bate.
   */
  ball(
    id: number,
    texture: Texture,
    x: number,
    y: number,
    lift: number,
    flying: boolean,
    hit: boolean,
    dt: number,
  ): void {
    const body = this.bodyOf(id, x, y, lift);
    const { sprite } = body;
    const wentX = isoX(x, y) - isoX(body.x, body.y);
    const wentY = isoY(x, y) - isoY(body.x, body.y);
    const speed = Math.hypot(x - body.x, y - body.y) / Math.max(dt, 1 / 240);
    const rise = (lift - body.lift) / Math.max(dt, 1 / 240);
    sprite.texture = texture;
    sprite.anchor.set(0.5, flying || hit ? 0.62 : 0.78);
    if (hit) {
      body.shock = 1;
      body.spin = 0;
    } else {
      const way = Math.abs(wentX) > Math.abs(wentY) ? wentX : wentX + Math.abs(wentY) * 0.6;
      body.spin += (way / BALL_SIZE) * (lift > 1 ? 0.75 : 0.9);
    }
    body.shock = Math.max(0, body.shock - dt * 7);
    const stretch = Math.max(-0.1, Math.min(0.2, Math.abs(rise) / 900));
    const flat = body.shock * 0.22;
    const size = 0.98;
    sprite.scale.set(size * (1 - stretch * 0.6 + flat), size * (1 + stretch - flat));
    sprite.rotation = body.shock > 0.4 ? 0 : body.spin;
    sprite.position.set(isoX(x, y), isoY(x, y) - lift + (flying || hit ? -2 : 0));
    sprite.zIndex = isoDepth(x, y) + 0.5 + (lift > 34 ? 60 : 0);
    const near = 1 - Math.min(1, lift / 90);
    this.shadow.circle(x + 2, y + 2, 3 + 4.5 * near).fill({ color: INK, alpha: 0.12 + near * 0.2 });

    if (this.trailOf === -1 || this.trailOf === id || speed > 90) {
      if (this.trailOf !== id) this.trail.length = 0;
      this.trailOf = id;
      this.trail.unshift({ x, y, lift });
      if (this.trail.length > TRAIL) this.trail.pop();
      if (speed > 62) {
        for (let i = 1; i < this.trail.length; i++) {
          const mark = this.trail[i]!;
          const side = 6 - i;
          this.air
            .rect(isoX(mark.x, mark.y) - side / 2, isoY(mark.x, mark.y) - mark.lift - 7, side, side)
            .fill({ color: 0xffffff, alpha: 0.4 - i * 0.07 });
        }
      }
    }
    body.x = x;
    body.y = y;
    body.lift = lift;
  }

  beast(view: BeastView | null | undefined, alpha: number, dt: number, elapsed: number): void {
    const { beastSprite: sprite } = this;
    sprite.visible = !!view;
    if (!view) return;
    const x = view.prevX + (view.x - view.prevX) * alpha;
    const y = view.prevY + (view.y - view.prevY) * alpha;
    const sx = isoX(x, y);
    const went = sx - this.lastX;
    if (Math.abs(went) > 0.08 && Math.abs(went) < 40) this.facing = went > 0 ? 1 : -1;
    this.lastX = sx;
    const speed = Math.hypot(view.x - view.prevX, view.y - view.prevY) * 20;
    this.stride += (speed * dt) / 11;
    const { run, open, shut, cowed, still } = BEAST_FRAME;
    let pool = 0;
    let squash = 0;
    let lunge = 0;
    if (view.mood === 'rising' || view.mood === 'sinking') {
      const t = Math.min(1, view.clock / (view.mood === 'rising' ? 1.3 : 1.2));
      const shown = view.mood === 'rising' ? t : 1 - t;
      const step = Math.min(RISE_STEPS - 1, Math.floor(shown * RISE_STEPS));
      sprite.texture = this.beastRise[step]!;
      pool = Math.sin(Math.min(1, t * 1.1) * Math.PI);
    } else if (view.mood === 'biting') {
      sprite.texture = this.beastArt[view.clock < 0.26 ? open : view.clock < 0.7 ? shut : still]!;
      lunge = view.clock < 0.26 ? view.clock * 24 : Math.max(0, 6 - (view.clock - 0.26) * 16);
    } else if (view.mood === 'cowed') {
      sprite.texture =
        this.beastArt[view.clock < 0.45 ? cowed : run[Math.floor(this.stride) % 4]!]!;
    } else {
      sprite.texture = this.beastArt[speed > 2 ? run[Math.floor(this.stride) % 4]! : still]!;
      squash = Math.sin(elapsed * 3) * 0.015;
    }
    const shiver = view.mood === 'cowed' ? Math.sin(elapsed * 60) * 1.2 : 0;
    sprite.scale.set(this.facing * BEAST_PIXEL, BEAST_PIXEL * (1 + squash));
    sprite.position.set(sx + shiver + lunge * this.facing, isoY(x, y) + 5);
    sprite.zIndex = isoDepth(x, y) + 2;
    sprite.tint =
      view.hurt > 0 && view.mood === 'cowed' && Math.sin(elapsed * 40) > 0 ? 0xffb0a0 : 0xffffff;
    this.shadow.circle(x + 3, y + 3, 17).fill({ color: INK, alpha: 0.28 });
    if (pool > 0) {
      this.shadow.circle(x, y, 26 * pool).fill({ color: 0x1d1230, alpha: 0.85 });
      this.shadow.circle(x, y, 17 * pool).fill({ color: 0x3a1f5c, alpha: 0.9 });
    }
  }
}
