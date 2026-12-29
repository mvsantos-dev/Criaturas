import { TIE_ART, TIE_INK, type TieSign } from '@core';
import { Container, Sprite, type Texture } from 'pixi.js';
import { rasterTexture } from '../pixel/rasterTexture';

/**
 * QUEM É QUEM PARA A ESCOLHIDA.
 *
 * Escolher uma criatura acende um sinal em cima da cabeça de cada uma que importa para
 * ela. Dá para ver a amizade de longe: é só seguir os corações.
 */
export class TieMarks {
  readonly layer = new Container();
  private readonly art = new Map<TieSign, Texture>();
  private readonly pool: Sprite[] = [];

  update(
    marks: ReadonlyArray<{ id: number; mark: TieSign }>,
    head: (id: number) => { x: number; y: number } | null,
    zoom: number,
    elapsed: number,
  ): void {
    let used = 0;
    for (const { id, mark } of marks) {
      const at = head(id);
      if (!at) continue;
      let sprite = this.pool[used];
      if (!sprite) {
        sprite = new Sprite();
        sprite.anchor.set(0.5, 1);
        this.pool.push(sprite);
        this.layer.addChild(sprite);
      }
      used += 1;
      sprite.visible = true;
      sprite.texture = this.textureOf(mark);
      // Do mesmo tamanho na tela a qualquer distância: de longe é quando mais serve.
      sprite.scale.set(Math.max(0.8, 2 / zoom));
      const beat =
        mark === 'rival' ? Math.sin(elapsed * 9 + id) * 0.6 : Math.sin(elapsed * 2.4 + id);
      sprite.position.set(at.x, at.y - 3 + beat);
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i]!.visible = false;
  }

  private textureOf(mark: TieSign): Texture {
    let texture = this.art.get(mark);
    if (!texture) {
      const data = new Uint8ClampedArray(9 * 9 * 4);
      TIE_ART[mark].forEach((row, y) =>
        [...row].forEach((letter, x) => {
          const ink = TIE_INK[letter];
          if (ink === undefined) return;
          data.set([(ink >> 16) & 255, (ink >> 8) & 255, ink & 255, 255], (y * 9 + x) * 4);
        }),
      );
      texture = rasterTexture({ width: 9, height: 9, data });
      this.art.set(mark, texture);
    }
    return texture;
  }
}
