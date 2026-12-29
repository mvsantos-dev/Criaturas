import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createRng } from '@core';
import { isoX, isoY } from '../iso';
import { paintCloud } from '../ground/paintSky';
import { rasterTexture } from '../pixel/rasterTexture';
import type { Raster } from '../creature/pose';

/**
 * A NATUREZA QUANDO VOCÊ MEXE NELA: nuvem, facho, fogo, vento, raio, brilho.
 *
 * Nada aqui decide nada. O mundo diz o que existe e onde (`ForcesView`), e isto
 * desenha — sempre em pixel quadrado e cor chapada, do mesmo grão do resto do
 * jardim. Um raio em degradê no meio de uma grama de pixel pareceria colado por
 * cima do jogo.
 */
export interface ForcesView {
  clouds: ReadonlyArray<{ x: number; y: number; body: number }>;
  beams: ReadonlyArray<{ x: number; y: number; body: number }>;
  fires: ReadonlyArray<{ x: number; y: number; col: number; row: number; life: number }>;
  gusts: ReadonlyArray<{ x: number; y: number; dx: number; dy: number; life: number }>;
  strikes: ReadonlyArray<{ x: number; y: number; age: number }>;
  glimmers: ReadonlyArray<{ x: number; y: number; age: number }>;
}

export type Burst =
  | 'sprout'
  | 'dig'
  | 'fill'
  | 'smoke'
  | 'gold'
  /** A pedra que cai, a que se desfaz, a que é arrastada. */
  | 'thud'
  | 'rubble'
  | 'scrape'
  /** O estalo de um tapa ou de um chute. */
  | 'smack'
  | 'splash'
  | 'cheer'
  | 'shadow'
  | 'ember'
  /** O espirro, o enjoo, a febre, e a folha que se arranca. */
  | 'sneeze'
  | 'queasy'
  | 'fever'
  | 'leaf';

/** A que altura a nuvem passa: acima da copa mais alta. */
const CLOUD_HEIGHT = 128;
const CLOUD_REACH = 70;
const BEAM_REACH = 56;
const DROPS = 30;
const MOTES = 12;
const FLAME_FRAMES = 6;
const BOLT_HEIGHT = 380;

const BURSTS: Record<Burst, { colors: number[]; count: number; rise: number; weight: number }> = {
  sprout: { colors: [0x9be05a, 0x5f9a3c, 0xffb3c4, 0xffe27a], count: 9, rise: 34, weight: 60 },
  dig: { colors: [0x8fd0f2, 0x4fa8e6, 0xe8f6ff, 0x9a6c3e], count: 12, rise: 44, weight: 130 },
  fill: { colors: [0xc79a5e, 0x9a6c3e, 0x6a4a2c], count: 12, rise: 36, weight: 130 },
  smoke: { colors: [0x8a8580, 0x6d6863, 0xa9a49e], count: 2, rise: 22, weight: -10 },
  gold: { colors: [0xffe27a, 0xfff6c8, 0xffb3c4], count: 14, rise: 40, weight: 20 },
  thud: { colors: [0xd8cfae, 0xb8a67c, 0x9a8a64], count: 12, rise: 30, weight: 90 },
  rubble: { colors: [0x9aa2aa, 0x7b838c, 0xb6c0ba, 0xd8cfae], count: 18, rise: 58, weight: 190 },
  scrape: { colors: [0xd8cfae, 0xb8a67c], count: 4, rise: 14, weight: 40 },
  smack: { colors: [0xffffff, 0xfff0a8, 0xffc24a], count: 8, rise: 46, weight: 60 },
  splash: { colors: [0xe8f6ff, 0x8fd0f2, 0x4fa8e6], count: 13, rise: 56, weight: 170 },
  cheer: { colors: [0xffe27a, 0xff9ab0, 0x9be05a, 0x8fd0f2], count: 9, rise: 48, weight: 70 },
  shadow: { colors: [0x3a1f5c, 0x1d1230, 0x6b4a94], count: 16, rise: 44, weight: 40 },
  sneeze: { colors: [0xe8f6ff, 0xc9e6f5, 0xffffff], count: 9, rise: 26, weight: 70 },
  queasy: { colors: [0x9ccf4a, 0x6faa4c, 0xd6e86a], count: 5, rise: 20, weight: -12 },
  fever: { colors: [0xff8a5a, 0xffc24a, 0xe0566a], count: 4, rise: 18, weight: -20 },
  leaf: { colors: [0x9be05a, 0x5f9a3c, 0xc4ead8], count: 8, rise: 34, weight: 70 },
  ember: { colors: [0xffd23f, 0xff8a3a, 0x6b4a94], count: 12, rise: 50, weight: -14 },
};
/** O quanto do tremor passa a cada segundo. */
const SETTLES = 16;

interface Speck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  weight: number;
  life: number;
  span: number;
  color: number;
  size: number;
}

interface Ring {
  x: number;
  y: number;
  color: number;
  reach: number;
  age: number;
  span: number;
  /** Fecha em cima do ponto (uma ordem) em vez de abrir (uma voz). */
  closing: boolean;
}

/** Sprites reaproveitados: pede-se um por quadro, e o que sobrar some. */
class Pool {
  private readonly sprites: Sprite[] = [];
  private used = 0;
  constructor(private readonly layer: Container) {}

  next(texture: Texture): Sprite {
    let sprite = this.sprites[this.used];
    if (!sprite) {
      sprite = new Sprite();
      this.sprites.push(sprite);
      this.layer.addChild(sprite);
    }
    this.used += 1;
    sprite.texture = texture;
    sprite.visible = true;
    sprite.alpha = 1;
    sprite.tint = 0xffffff;
    return sprite;
  }

  flush(): void {
    for (let i = this.used; i < this.sprites.length; i++) this.sprites[i]!.visible = false;
    this.used = 0;
  }
}

/** Um número fixo e bem espalhado para cada gota, sem guardar estado nenhum. */
const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Uma labareda: miolo claro, borda vermelha, e a ponta que nunca é a mesma. */
export function paintFlame(frame: number): Raster {
  const width = 14;
  const height = 20;
  const rng = createRng(frame * 71 + 5);
  const data = new Uint8ClampedArray(width * height * 4);
  const lean = rng.range(-2.2, 2.2);
  const tall = rng.range(0.82, 1);
  const lick = rng.range(0, Math.PI * 2);
  for (let y = 0; y < height; y++) {
    const up = (height - 1 - y) / (height - 1) / tall;
    if (up > 1) continue;
    const half = 6.2 * Math.sin(Math.min(1, up * 1.35 + 0.22) * Math.PI * 0.86) * (1 - up * 0.45);
    const middle = width / 2 + lean * up * up + Math.sin(up * 5 + lick) * 1.1 * up;
    for (let x = 0; x < width; x++) {
      const d = Math.abs(x + 0.5 - middle) / Math.max(0.6, half);
      if (d > 1) continue;
      const heat = 1 - Math.max(d, up * 0.9);
      const rgb = heat > 0.62 ? 0xfff3a0 : heat > 0.4 ? 0xffc93a : heat > 0.2 ? 0xf08c2c : 0xcf4a2c;
      const i = (y * width + x) * 4;
      data.set([(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, 255], i);
    }
  }
  return { width, height, data };
}

export class PowerFx {
  /** Quanto a tela treme agora, em pixels de tela. */
  shake = 0;
  private readonly clouds: Texture[];
  private readonly flames: Texture[];
  private readonly cloudPool: Pool;
  private readonly flamePool: Pool;
  private readonly rainG = new Graphics();
  private readonly lightG = new Graphics();
  private readonly specks: Speck[] = [];
  private readonly rings: Ring[] = [];
  private readonly scorches: Array<{ x: number; y: number; life: number }> = [];
  private readonly bolts = new WeakMap<object, number[]>();
  private smokeIn = 0;
  private tremor = 0;
  private readonly calm: boolean;

  constructor(
    /** O chão, já inclinado: aqui um círculo é um círculo NO MUNDO. */
    private readonly floor: Graphics,
    air: Container,
    light: Container,
  ) {
    this.clouds = [3, 4, 6].map((seed) => rasterTexture(paintCloud(seed)));
    this.flames = Array.from({ length: FLAME_FRAMES }, (_unused, i) =>
      rasterTexture(paintFlame(i)),
    );
    const flameLayer = new Container();
    const cloudLayer = new Container();
    air.addChild(this.rainG, cloudLayer);
    // O fogo e a luz atravessam a noite: moram acima do escuro.
    light.addChild(flameLayer, this.lightG);
    this.cloudPool = new Pool(cloudLayer);
    this.flamePool = new Pool(flameLayer);
    this.calm =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  burst(kind: Burst, x: number, y: number): void {
    const { colors, count, rise, weight } = BURSTS[kind];
    if (this.specks.length > 260) return;
    for (let i = 0; i < count; i++) {
      const span = 0.5 + Math.random() * 0.6;
      this.specks.push({
        x: isoX(x, y) + (Math.random() - 0.5) * 26,
        y: isoY(x, y) + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 34,
        vy: -rise * (0.5 + Math.random()),
        weight,
        life: span,
        span,
        color: colors[Math.floor(Math.random() * colors.length)]!,
        size: Math.random() < 0.4 ? 2 : 1.4,
      });
    }
  }

  /** O chão sacode. Quem pediu ao sistema menos movimento não sente. */
  jolt(pixels: number): void {
    if (!this.calm) this.tremor = Math.min(11, Math.max(this.tremor, pixels));
  }

  /** Uma onda que ABRE a partir dali: a sua voz correndo pelo chão. */
  wave(x: number, y: number, reach: number, color: number): void {
    this.rings.push({ x, y, reach, color, age: 0, span: 0.9, closing: false });
    this.rings.push({ x, y, reach: reach * 0.72, color, age: -0.12, span: 0.9, closing: false });
  }

  /** Um alvo que FECHA em cima do ponto: "é ali". */
  mark(x: number, y: number, color: number): void {
    this.rings.push({ x, y, reach: 26, color, age: 0, span: 0.55, closing: true });
  }

  /** O alcance do poder que está na sua mão, antes de você usá-lo. */
  aim(x: number, y: number, reach: number, color: number, elapsed: number): void {
    const dashes = 14;
    const step = (Math.PI * 2) / dashes;
    const spin = elapsed * 0.5;
    for (let i = 0; i < dashes; i++) {
      const from = i * step + spin;
      this.floor
        .moveTo(x + Math.cos(from) * reach, y + Math.sin(from) * reach)
        .arc(x, y, reach, from, from + step * 0.55);
    }
    this.floor.stroke({ width: 2, color, alpha: 0.85 });
    this.floor.circle(x, y, reach).fill({ color, alpha: 0.07 });
  }

  update(
    dt: number,
    elapsed: number,
    forces: ForcesView,
    /** Até que altura vai o que está plantado naquela casa; 0 se nada. */
    heightAt: (col: number, row: number) => number,
  ): void {
    this.rainG.clear();
    this.lightG.clear();
    this.tremor = Math.max(0, this.tremor - SETTLES * dt);
    this.shake = this.tremor;

    this.drawClouds(forces.clouds, elapsed);
    this.drawBeams(forces.beams, elapsed);
    this.drawGusts(forces.gusts, elapsed);
    this.drawFires(forces.fires, elapsed, dt, heightAt);
    this.drawStrikes(forces.strikes);
    this.drawGlimmers(forces.glimmers);
    this.drawRings(dt);
    this.drawSpecks(dt);

    this.cloudPool.flush();
    this.flamePool.flush();
  }

  /** O clarão do raio, por cima da tela inteira: 0 a 1. */
  flashOf(forces: ForcesView): number {
    let flash = 0;
    // Uma vez só e descendo: clarão que pisca faz mal a quem tem os olhos sensíveis.
    for (const bolt of forces.strikes) flash = Math.max(flash, 1 - bolt.age / 0.4);
    return flash * (this.calm ? 0.12 : 0.4);
  }

  private drawClouds(clouds: ForcesView['clouds'], elapsed: number): void {
    clouds.forEach((cloud, c) => {
      const { x, y, body } = cloud;
      this.floor.circle(x, y, CLOUD_REACH).fill({ color: 0x1c2740, alpha: 0.2 * body });
      const cx = isoX(x, y);
      const cy = isoY(x, y);
      const top = cy - CLOUD_HEIGHT + Math.sin(elapsed * 0.9 + c) * 3;
      const layers = [
        { dx: -34, dy: 4, scale: 1.25, tint: 0x8393b3 },
        { dx: 32, dy: 7, scale: 1.15, tint: 0x8393b3 },
        { dx: 0, dy: -6, scale: 1.6, tint: 0xa3b1cb },
      ];
      layers.forEach((layer, i) => {
        const sprite = this.cloudPool.next(this.clouds[i]!);
        sprite.anchor.set(0.5, 0.5);
        sprite.scale.set(layer.scale * (0.5 + body * 0.5));
        sprite.tint = layer.tint;
        sprite.alpha = body;
        sprite.position.set(
          cx + layer.dx * body + Math.sin(elapsed * 0.6 + i * 2) * 4,
          top + layer.dy,
        );
      });
      if (body < 0.5) return;
      for (let i = 0; i < DROPS; i++) {
        const clock = elapsed * (1.5 + hash(i) * 0.5) + hash(i + 40);
        const cycle = Math.floor(clock);
        const t = clock - cycle;
        const angle = hash(i * 7 + cycle * 13) * Math.PI * 2;
        const far = Math.sqrt(hash(i * 3 + cycle * 5)) * CLOUD_REACH;
        const gx = x + Math.cos(angle) * far;
        const gy = y + Math.sin(angle) * far;
        const sx = isoX(gx, gy);
        const sy = isoY(gx, gy);
        if (t < 0.8) {
          const fall = (t / 0.8) * (CLOUD_HEIGHT - 12);
          this.rainG
            .rect(sx - 0.7, sy - CLOUD_HEIGHT + 12 + fall, 1.4, 7)
            .fill({ color: 0xbfe3f7, alpha: 0.85 });
        } else {
          const open = (t - 0.8) / 0.2;
          this.floor
            .circle(gx, gy, 1.5 + open * 4)
            .stroke({ width: 1, color: 0xd8f0ff, alpha: 0.7 * (1 - open) });
        }
      }
    });
  }

  private drawBeams(beams: ForcesView['beams'], elapsed: number): void {
    for (const { x, y, body } of beams) {
      const cx = isoX(x, y);
      const cy = isoY(x, y);
      this.floor.circle(x, y, BEAM_REACH).fill({ color: 0xfff0a8, alpha: 0.2 * body });
      this.floor.circle(x, y, BEAM_REACH * 0.66).fill({ color: 0xfff6cc, alpha: 0.18 * body });
      const wide = BEAM_REACH * Math.SQRT2;
      // Três panos de luz, um dentro do outro: a borda em degrau, como tudo aqui.
      for (const [k, alpha] of [
        [1, 0.1],
        [0.7, 0.1],
        [0.38, 0.12],
      ] as const) {
        this.lightG
          .poly([
            cx - wide * 0.4 * k,
            cy - 330,
            cx + wide * 0.4 * k,
            cy - 330,
            cx + wide * k,
            cy,
            cx + wide * 0.6 * k,
            cy + (wide / 2) * k * 0.8,
            cx,
            cy + (wide / 2) * k,
            cx - wide * 0.6 * k,
            cy + (wide / 2) * k * 0.8,
            cx - wide * k,
            cy,
          ])
          .fill({ color: 0xffeaa6, alpha: alpha * body });
      }
      for (let i = 0; i < MOTES; i++) {
        const clock = elapsed * 0.28 + hash(i + 9);
        const t = clock - Math.floor(clock);
        const dx = (hash(i * 5 + Math.floor(clock)) - 0.5) * wide * 1.3;
        this.lightG
          .rect(cx + dx, cy - t * 120 + 10, 2, 2)
          .fill({ color: 0xfffbe0, alpha: body * Math.sin(t * Math.PI) * 0.9 });
      }
    }
  }

  private drawGusts(gusts: ForcesView['gusts'], elapsed: number): void {
    for (const gust of gusts) {
      const strength = Math.min(1, gust.life / 0.5);
      const cx = isoX(gust.x, gust.y);
      const cy = isoY(gust.x, gust.y) - 14;
      // Para onde ele vai, do jeito que se vê na tela.
      let ax = gust.dx - gust.dy;
      let ay = (gust.dx + gust.dy) / 2;
      const length = Math.hypot(ax, ay) || 1;
      ax /= length;
      ay /= length;
      for (let line = 0; line < 6; line++) {
        const side = (line - 2.5) * 13;
        const lag = hash(line + 3) * 46;
        for (let i = 0; i < 16; i++) {
          const along = i * 4.4 - 36 - lag;
          const wave = Math.sin(along * 0.07 + elapsed * 9 + line) * 4;
          // As pontas afinam: é risco de vento, não é corda.
          const thin = Math.sin((i / 15) * Math.PI);
          this.rainG
            .rect(
              cx + ax * along - ay * (side + wave),
              cy + ay * along + ax * (side + wave) * 0.6,
              3,
              1.4,
            )
            .fill({ color: 0xf2fbff, alpha: 0.75 * thin * strength });
        }
      }
      for (let i = 0; i < 7; i++) {
        const spin = elapsed * 7 + i * 1.7;
        this.rainG
          .rect(
            cx + ax * (hash(i) * 90 - 45) + Math.cos(spin) * 9,
            cy + ay * (hash(i) * 90 - 45) + Math.sin(spin) * 7 - hash(i + 5) * 22,
            2.4,
            2.4,
          )
          .fill({ color: i % 2 ? 0x9be05a : 0xe8c35a, alpha: strength });
      }
    }
  }

  private drawFires(
    fires: ForcesView['fires'],
    elapsed: number,
    dt: number,
    heightAt: (col: number, row: number) => number,
  ): void {
    this.smokeIn -= dt;
    const smoke = this.smokeIn <= 0 && fires.length > 0;
    if (smoke) this.smokeIn = 0.12;
    fires.forEach((fire, f) => {
      const tall = heightAt(fire.col, fire.row);
      const cx = isoX(fire.x, fire.y);
      const cy = isoY(fire.x, fire.y);
      const size = Math.min(1, fire.life / 2.5) * (tall > 40 ? 1.5 : 1.05);
      const count = tall > 40 ? 6 : tall > 0 ? 3 : 2;
      const wide = tall > 40 ? 22 : 12;
      this.floor.circle(fire.x, fire.y, 30).fill({ color: 0xff9a3a, alpha: 0.14 });
      for (let i = 0; i < count; i++) {
        const frame = Math.floor(elapsed * 11 + i * 2.3 + f) % this.flames.length;
        const flame = this.flamePool.next(this.flames[frame]!);
        flame.anchor.set(0.5, 1);
        flame.scale.set(size * (0.8 + hash(i + f * 11) * 0.7));
        flame.position.set(
          cx + (hash(i * 3 + f) - 0.5) * 2 * wide,
          cy + 2 - (i / count) * tall * 0.72,
        );
      }
      if (smoke && (f + Math.floor(elapsed * 8)) % 3 === 0) {
        this.burst('smoke', fire.x - tall * 0.4, fire.y - tall * 0.4);
      }
    });
  }

  private drawStrikes(strikes: ForcesView['strikes']): void {
    for (const bolt of strikes) {
      if (!this.bolts.has(bolt)) {
        const points: number[] = [];
        let drift = (Math.random() - 0.5) * 60;
        for (let i = 0; i <= 11; i++) {
          points.push(i === 11 ? 0 : drift);
          drift += (Math.random() - 0.5) * 44;
          drift *= 0.82;
        }
        this.bolts.set(bolt, points);
        this.scorches.push({ x: bolt.x, y: bolt.y, life: 24 });
        this.burst('smoke', bolt.x, bolt.y);
      }
      if (!this.calm) this.shake = Math.max(this.shake, 7 * Math.max(0, 1 - bolt.age / 0.45));
      if (bolt.age > 0.3) continue;
      const cx = isoX(bolt.x, bolt.y);
      const cy = isoY(bolt.x, bolt.y);
      const points = this.bolts.get(bolt)!;
      const step = BOLT_HEIGHT / (points.length - 1);
      const fade = 1 - Math.max(0, bolt.age - 0.16) / 0.14;
      for (const [width, color] of [
        [9, 0x8fb8ff],
        [5, 0xfff3a0],
        [2.4, 0xffffff],
      ] as const) {
        this.lightG.moveTo(cx + points[0]!, cy - BOLT_HEIGHT);
        for (let i = 1; i < points.length; i++) {
          this.lightG.lineTo(cx + points[i]!, cy - BOLT_HEIGHT + step * i);
        }
        // O galho que não chega ao chão.
        this.lightG
          .moveTo(cx + points[5]!, cy - BOLT_HEIGHT + step * 5)
          .lineTo(cx + points[5]! + 26, cy - BOLT_HEIGHT + step * 6.4)
          .lineTo(cx + points[5]! + 20, cy - BOLT_HEIGHT + step * 7.6);
        this.lightG.stroke({ width, color, alpha: (width > 8 ? 0.4 : 1) * fade, join: 'miter' });
      }
    }
  }

  private drawGlimmers(glimmers: ForcesView['glimmers']): void {
    for (const glow of glimmers) {
      const t = glow.age / 1.6;
      const cx = isoX(glow.x, glow.y);
      const cy = isoY(glow.x, glow.y);
      this.floor
        .circle(glow.x, glow.y, 8 + t * 22)
        .stroke({ width: 2, color: 0xffe27a, alpha: 0.8 * (1 - t) });
      for (let i = 0; i < 9; i++) {
        const angle = (i / 9) * Math.PI * 2 + t * 2.4;
        const x = cx + Math.cos(angle) * (18 - t * 6);
        const y = cy - 4 + Math.sin(angle) * 7 - t * 46 - hash(i) * 14;
        const alpha = Math.sin(Math.min(1, t * 1.05) * Math.PI);
        const color = i % 3 === 0 ? 0xffb3c4 : 0xffe88f;
        // Uma estrelinha: a cruz de cinco pixels.
        this.lightG
          .rect(x - 1, y - 3, 2, 6)
          .rect(x - 3, y - 1, 6, 2)
          .fill({ color, alpha });
      }
    }
  }

  private drawRings(dt: number): void {
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const mark = this.scorches[i]!;
      mark.life -= dt;
      if (mark.life <= 0) {
        this.scorches.splice(i, 1);
        continue;
      }
      const alpha = Math.min(1, mark.life / 8) * 0.34;
      this.floor.circle(mark.x, mark.y, 13).fill({ color: 0x2a1c12, alpha });
      this.floor.circle(mark.x, mark.y, 7).fill({ color: 0x140c08, alpha });
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i]!;
      ring.age += dt;
      if (ring.age < 0) continue;
      const t = ring.age / ring.span;
      if (t >= 1) {
        this.rings.splice(i, 1);
        continue;
      }
      const eased = 1 - (1 - t) * (1 - t);
      const radius = ring.reach * (ring.closing ? 1 - eased * 0.78 : 0.08 + eased * 0.92);
      this.floor.circle(ring.x, ring.y, radius).stroke({
        width: ring.closing ? 2.4 : 3,
        color: ring.color,
        alpha: 0.95 * (1 - t * (ring.closing ? 0.5 : 1)),
      });
    }
  }

  private drawSpecks(dt: number): void {
    for (let i = this.specks.length - 1; i >= 0; i--) {
      const speck = this.specks[i]!;
      speck.life -= dt;
      if (speck.life <= 0) {
        this.specks.splice(i, 1);
        continue;
      }
      speck.vy += speck.weight * dt;
      speck.x += speck.vx * dt;
      speck.y += speck.vy * dt;
      const t = speck.life / speck.span;
      const side = speck.weight < 0 ? speck.size * (3.4 - t * 2) : speck.size;
      this.rainG
        .rect(speck.x, speck.y, side, side)
        .fill({ color: speck.color, alpha: speck.weight < 0 ? t * 0.45 : Math.min(1, t * 1.6) });
    }
  }
}
