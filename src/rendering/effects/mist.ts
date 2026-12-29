import { createRng } from '@core';
import { Container, Sprite, type Texture } from 'pixi.js';
import { isoX, isoY } from '../iso';

/**
 * A NÉVOA dos lugares onde ninguém andou.
 *
 * São as mesmas nuvens que cercam a ilha, chegando para dentro. Cada floco sabe a que
 * distância está do campo aberto, e sai na sua vez: a névoa RECUA, da beirada para o
 * fundo, em vez de ir ficando transparente por igual.
 *
 * E ela abre em volta de quem anda lá dentro. Mandar alguém para onde não se vê e perder
 * o bicho de vista seria castigo; assim ela leva a clareira com ela.
 */
interface Puff {
  sprite: Sprite;
  x: number;
  y: number;
  biome: number;
  /** Quando ela sai: 0 é a primeira, 1 é a última. */
  turn: number;
  phase: number;
  shown: number;
  wanted: number;
}

const STEP = 58;
const LANTERN = 92;
/** Quantos quadros até olhar de novo quem está perto de cada floco. */
const PACE = 6;
/** O campo, que nunca tem névoa. */
const OPEN = 0;

export class Mist {
  readonly layer = new Container();
  private readonly puffs: Puff[] = [];
  private frame = 0;

  constructor(private readonly clouds: readonly Texture[]) {}

  plant(width: number, height: number, biomeAt: (x: number, y: number) => number): void {
    for (const { sprite } of this.puffs) sprite.destroy();
    this.puffs.length = 0;
    const rng = createRng(4711);
    const clear: Array<readonly [number, number]> = [];
    const spots: Array<{ x: number; y: number; biome: number }> = [];
    for (let y = STEP / 2; y < height; y += STEP) {
      for (let x = STEP / 2; x < width; x += STEP) {
        const biome = biomeAt(x, y);
        if (biome === OPEN) {
          clear.push([x, y]);
          continue;
        }
        spots.push({ x: x + rng.range(-14, 14), y: y + rng.range(-14, 14), biome });
      }
    }
    // Um jardim de um lugar só não tem o que esconder.
    if (clear.length === 0) return;
    const reach = new Map<number, number>();
    const far = spots.map(({ x, y, biome }) => {
      const away = Math.min(...clear.map(([cx, cy]) => Math.hypot(cx - x, cy - y)));
      reach.set(biome, Math.max(reach.get(biome) ?? 1, away));
      return away;
    });
    spots.forEach(({ x, y, biome }, i) => {
      const sprite = new Sprite(this.clouds[i % this.clouds.length]!);
      sprite.anchor.set(0.5, 0.6);
      sprite.scale.set(1.7 + rng.next() * 0.7);
      sprite.visible = false;
      this.layer.addChild(sprite);
      const turn = 0.12 + (far[i]! / reach.get(biome)!) * 0.8;
      this.puffs.push({ sprite, x, y, biome, turn, phase: rng.range(0, 6), shown: -1, wanted: 0 });
    });
  }

  /** `lifted` por bioma; sem ele, não há névoa nenhuma. */
  update(
    lifted: readonly number[] | undefined,
    people: { count: number; x: ArrayLike<number>; y: ArrayLike<number> },
    darkness: number,
    dt: number,
    elapsed: number,
  ): void {
    this.layer.visible = !!lifted && lifted.some((one) => one < 1);
    if (!lifted || !this.layer.visible) return;
    this.frame += 1;
    const tone = Math.round(255 - darkness * 120);
    const tint = (Math.round(tone * 0.96) << 16) | (tone << 8) | Math.min(255, tone + 14);
    this.puffs.forEach((puff, i) => {
      const open = lifted[puff.biome] ?? 1;
      if (puff.shown < 0 || (this.frame + i) % PACE === 0) {
        puff.wanted = open >= 1 ? 0 : Math.max(0, Math.min(1, (puff.turn - open) * 8));
        if (puff.wanted > 0) {
          let near = LANTERN;
          for (let n = 0; n < people.count; n++) {
            near = Math.min(near, Math.hypot(people.x[n]! - puff.x, people.y[n]! - puff.y));
          }
          puff.wanted *= 0.1 + 0.9 * (near / LANTERN) ** 2;
        }
        if (puff.shown < 0) puff.shown = puff.wanted;
      }
      puff.shown += (puff.wanted - puff.shown) * Math.min(1, dt * 1.6);
      const { sprite } = puff;
      sprite.visible = puff.shown > 0.02;
      if (!sprite.visible) return;
      const drift = Math.sin(elapsed * 0.22 + puff.phase) * 7;
      sprite.alpha = puff.shown * 0.93;
      sprite.tint = tint;
      sprite.position.set(
        isoX(puff.x, puff.y) + drift,
        isoY(puff.x, puff.y) - 8 + Math.sin(elapsed * 0.31 + puff.phase * 2) * 2,
      );
    });
  }
}
