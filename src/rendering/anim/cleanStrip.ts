import type { Raster } from '../creature/pose';

/**
 * TIRAR DO DESENHO O QUE O JARDIM JÁ TEM — OU O QUE ELE NÃO TEM.
 *
 * O artista desenhou CENAS, não poses: ao lado da criatura vem o amigo dela (um
 * boneco pálido), a bola, a maçã, o livro, a mão. Tocadas em laço, essas coisas
 * PISCAM: a tira de aprender mostra livro, maçã e coração em meio segundo, e a
 * de conversar acende e apaga um boneco branco oito vezes por segundo. O
 * jogador olhou para uma criatura PARADA na frente do computador e disse que
 * ela "fica trocando entre várias tarefas o tempo todo". Na tela, estava mesmo:
 * livro, maçã, pena, flor, boneco — e nada daquilo existia.
 *
 * O corte antigo procurava uma coluna vazia no quadro e serrava ali. Servia
 * para nove tiras e não servia para as outras trinta, porque bastava UM quadro
 * com o coração encostado na antena para a tira inteira ser recusada. Aqui a
 * conta é por MANCHA DE TINTA, quadro a quadro: o corpo é uma mancha, e o que
 * está do lado de fora dele é outra.
 *
 * O CORPO NÃO É TOCADO. Nenhum pixel da mancha do corpo muda de cor nem some —
 * é o que o teste cobra, tira por tira.
 */

/** Largura de um quadro e do espaço entre eles, em pixels do desenho original. */
const FRAME = 38;
const GUTTER = 4;

/** A cor do companheiro desenhado. É a mesma nas vinte e poucas tiras dele. */
const GHOST = 0xfff6e0;
/**
 * De quantos pixels para cima uma mancha dessa cor é o boneco.
 *
 * Ele tem trinta e quatro; com um coração na frente sobram uns vinte. O brilho
 * da maçã e a espuma do banho usam a mesma cor em pontinhos de um a quatro.
 */
const GHOST_MIN = 8;

/**
 * AS CORES QUE SÓ EXISTEM NOS OBJETOS: o azul da bola, os dois tons da mão, e os da
 * pedra que ela empurra com a poeira que levanta.
 *
 * Quando a bola encosta na barriga as duas viram uma mancha só, e aí não há
 * coluna nem mancha que separe. Mas o corpo inteiro usa nove cores, e nenhuma é
 * estas — então a bola se acha pela cor e se apaga junto com o contorno dela.
 */
const TOY = new Set([
  0x6fa0d0, 0xe8b888, 0xc08a5a, 0x8a9490, 0x4e5c5c, 0xb6c0ba, 0xd8cfae, 0x8c7f5e,
]);
/** O contorno e os brilhos: apagam-se só quando estão ligados a uma cor acima. */
const TOY_TRIM = new Set([0x241a12, 0xf2e3c0, GHOST]);

/**
 * O que apagar:
 *
 *  - `companion` — só o boneco pálido. Corações e pontos de exclamação ficam:
 *    são linguagem, e ninguém tenta pegar um coração do chão.
 *  - `everything` — tudo que não é o corpo e a sombra dele. Para as cenas em que
 *    até a marca mente: o balão de maçã de quem está falando "pedra".
 */
export type Cleaning = 'companion' | 'everything';

const colorAt = (data: Raster['data'], i: number): number =>
  (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;

/**
 * Devolve uma cópia limpa da tira. A original não muda.
 */
export function cleanStrip(strip: Raster, frames: number, what: Cleaning): Raster {
  const data = new Uint8ClampedArray(strip.data);
  const { width, height } = strip;
  const seen = new Uint8Array(FRAME * height);
  const stack: number[] = [];

  for (let f = 0; f < frames; f++) {
    const left = f * (FRAME + GUTTER);
    const at = (x: number, y: number): number => (y * width + left + x) * 4;

    /** Junta a mancha que contém (x, y), e diz onde ela começa e termina. */
    const flood = (x: number, y: number, same: (i: number) => boolean) => {
      const cells: number[] = [];
      let minX = x;
      let maxX = x;
      stack.length = 0;
      stack.push(y * FRAME + x);
      seen[y * FRAME + x] = 1;
      while (stack.length > 0) {
        const cell = stack.pop()!;
        cells.push(cell);
        const cx = cell % FRAME;
        const cy = (cell - cx) / FRAME;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        for (let side = 0; side < 4; side++) {
          const nx = cx + (side === 0 ? 1 : side === 1 ? -1 : 0);
          const ny = cy + (side === 2 ? 1 : side === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= FRAME || ny >= height) continue;
          const next = ny * FRAME + nx;
          if (seen[next] || !same(at(nx, ny))) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
      return { cells, minX, maxX };
    };

    const erase = (cells: readonly number[]): void => {
      for (const cell of cells) {
        const cx = cell % FRAME;
        data[at(cx, (cell - cx) / FRAME) + 3] = 0;
      }
    };

    // ---- O companheiro: manchas grandes da cor dele ----------------------
    seen.fill(0);
    const ghostly = (i: number): boolean => data[i + 3]! > 8 && colorAt(data, i) === GHOST;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < FRAME; x++) {
        if (seen[y * FRAME + x] || !ghostly(at(x, y))) continue;
        const blob = flood(x, y, ghostly);
        if (blob.cells.length >= GHOST_MIN) erase(blob.cells);
      }
    }
    if (what === 'companion') continue;

    // ---- A bola e a mão, mesmo encostadas nela ---------------------------
    seen.fill(0);
    const toy = (i: number): boolean => data[i + 3]! > 8 && TOY.has(colorAt(data, i));
    const toyish = (i: number): boolean =>
      data[i + 3]! > 8 && (TOY.has(colorAt(data, i)) || TOY_TRIM.has(colorAt(data, i)));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < FRAME; x++) {
        if (!seen[y * FRAME + x] && toy(at(x, y))) erase(flood(x, y, toyish).cells);
      }
    }

    // ---- E o resto: toda mancha à direita do corpo -----------------------
    seen.fill(0);
    const inked = (i: number): boolean => data[i + 3]! > 8;
    const blobs: Array<ReturnType<typeof flood>> = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < FRAME; x++) {
        if (!seen[y * FRAME + x] && inked(at(x, y))) blobs.push(flood(x, y, inked));
      }
    }
    // O corpo é a maior mancha que começa do lado esquerdo. O balão com a maçã
    // dentro chega a ser maior que ela, mas mora do lado direito.
    let body: (typeof blobs)[number] | null = null;
    for (const blob of blobs) {
      if (blob.minX > FRAME / 2 - 2) continue;
      if (!body || blob.cells.length > body.cells.length) body = blob;
    }
    if (!body) continue;
    // A sombra fica debaixo do corpo, então o meio dela cai dentro dele. O que
    // tem o meio para fora da borda direita é outra coisa.
    for (const blob of blobs) {
      if (blob !== body && (blob.minX + blob.maxX) / 2 > body.maxX) erase(blob.cells);
    }
  }
  return { width, height, data };
}
