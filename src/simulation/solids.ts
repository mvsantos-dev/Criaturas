import { Transform, type World } from '@engine';
import { BOULDER_RADIUS, Item, isWaterAt, type Terrain } from '@world';

/**
 * O que é sólido no jardim: a água do lago e as pedras grandes.
 *
 * Fica num módulo próprio porque dois sistemas precisam da mesma resposta — o
 * movimento (para não atravessar) e o confinamento (para saber se alguém foi
 * encurralado). Cada um reconstrói a lista quando vai usar; são poucas pedras,
 * e assim nenhum dos dois depende de rodar depois do outro.
 */

/** Onde a criatura encosta: raio da pedra mais um pouco de corpo. */
const BLOCK_RADIUS = BOULDER_RADIUS + 4;

export class Solids {
  private readonly x: number[] = [];
  private readonly y: number[] = [];

  rebuild(world: World): void {
    this.x.length = 0;
    this.y.length = 0;
    const transforms = world.store(Transform);
    world.store(Item).forEach((item, entity) => {
      // Na mão do jogador a pedra não bloqueia: ele está justamente carregando.
      if (item.kind !== 'boulder' || item.held) return;
      const transform = transforms.get(entity);
      if (!transform) return;
      this.x.push(transform.x);
      this.y.push(transform.y);
    });
  }

  get count(): number {
    return this.x.length;
  }

  blocked(terrain: Terrain, x: number, y: number): boolean {
    return isWaterAt(terrain, x, y) || this.stony(x, y);
  }

  /**
   * O CHÃO LIVRE MAIS PERTO, até `reach` pixels; `null` se não há.
   *
   * Ninguém deveria estar dentro do lago ou de uma pedra, e alguém sempre acaba: um ovo
   * na margem, um lago que você abre embaixo de quem estava passando. Quem está onde não
   * se fica precisa saber para que lado é a saída.
   */
  nearestFree(
    terrain: Terrain,
    x: number,
    y: number,
    reach: number,
    width: number,
    height: number,
  ): { x: number; y: number } | null {
    if (!this.blocked(terrain, x, y)) return { x, y };
    for (let ring = 5; ring <= reach; ring += 5) {
      const turns = 8 + Math.floor(ring / 5) * 2;
      for (let i = 0; i < turns; i++) {
        const turn = (i / turns) * Math.PI * 2;
        const px = x + Math.cos(turn) * ring;
        const py = y + Math.sin(turn) * ring;
        if (px < 4 || py < 4 || px > width - 4 || py > height - 4) continue;
        if (!this.blocked(terrain, px, py)) return { x: px, y: py };
      }
    }
    return null;
  }

  /** Só as pedras: para quem nada. */
  stony(x: number, y: number): boolean {
    const reach2 = BLOCK_RADIUS * BLOCK_RADIUS;
    for (let i = 0; i < this.x.length; i++) {
      const dx = this.x[i]! - x;
      const dy = this.y[i]! - y;
      if (dx * dx + dy * dy < reach2) return true;
    }
    return false;
  }
}

/** Instância compartilhada — o jardim é um só. */
export const solids = new Solids();
