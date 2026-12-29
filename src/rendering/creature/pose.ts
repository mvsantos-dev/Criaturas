/**
 * A POSE — o que cada quadro desenhado à mão está dizendo.
 *
 * As 223 tiras são todas do MESMO bicho amarelo. Pintá-las de outra cor seria
 * fácil; dar orelha a quem nasceu com orelha, não — a antena está desenhada em
 * cima da cabeça, no meio dos outros pixels.
 *
 * A saída é ler o quadro como quem lê um boneco: onde está o rosto, para que
 * lado as antenas pendem, onde os braços foram parar, o que é corpo e o que é a
 * bola que ele segura. Medido nas 1115 imagens: a cabeça tem sempre 12×7 e as
 * bochechas ficam sempre a sete pixels uma da outra. É por elas que se acha
 * tudo. A animação continua sendo a que foi desenhada; o corpo é que passa a
 * ser de cada um.
 *
 * Nada aqui conhece Pixi nem o navegador: é conta sobre pixels, e roda no teste.
 */
import { HEAD_H, HEAD_W, PART, TILT, type Stance } from '@core';

/** Uma imagem RGBA crua, um byte por canal. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

/** Tamanho do quadro no desenho original, antes da ampliação de 4×. */
export const CELL_W = 38;
export const CELL_H = 28;
/** Espaço entre um quadro e o seguinte, na mesma medida. */
export const CELL_GAP = 4;

export interface Pose extends Stance {
  /** O olho é o de sempre, aberto e à espera de um humor que o mude. */
  calmEyes: boolean;
  /** A boca também. */
  calmMouth: boolean;
}

const BODY = 0xf5d010;
const CLOTH = 0xc2402f;
const DARK = 0x241a12;
const WHITE = 0xffffff;
const SHADOW = 0x121b0e;
const BULB = 0x7acbd0;
const SHOE = 0x2a3a6a;
const BLUSH = 0xe07aa0;

/** Lê um quadro da tira. Devolve `null` se não achar um rosto nele. */
export function readPose(strip: Raster, frame: number): Pose | null {
  const left = frame * (CELL_W + CELL_GAP);
  const color = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= CELL_W || y >= CELL_H) return -1;
    const i = (y * strip.width + left + x) * 4;
    const alpha = strip.data[i + 3] ?? 0;
    if (alpha === 0) return -1;
    // A sombra é a única coisa translúcida da folha. Ler pela transparência, e
    // não pela cor: o canvas devolve a cor dela arredondada.
    if (alpha < 128) return SHADOW;
    return (strip.data[i]! << 16) | (strip.data[i + 1]! << 8) | strip.data[i + 2]!;
  };

  const face = findFace(color);
  if (!face) return null;
  const [headX, headY] = face;

  const parts = new Uint8Array(CELL_W * CELL_H);

  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < CELL_W; x++) {
      const c = color(x, y);
      if (c < 0) continue;
      const u = x - headX;
      const v = y - headY;
      let part: number = PART.thing;

      if (c === SHADOW) {
        part = PART.shadow;
      } else if (v < 0 && v >= -5 && u >= -3 && u <= 14 && isAntenna(c, u, v)) {
        // A antena é marcada à parte: só quem nasceu com ela a mostra.
        part = c === BULB ? PART.bulb : c === WHITE ? PART.glint : PART.stem;
      } else if (v >= 0 && v < HEAD_H && u >= 0 && u < HEAD_W) {
        if (c === BODY) part = PART.head;
        else if (c === WHITE && v <= 3) part = PART.white;
        else if (c === DARK) part = v <= 3 ? PART.dark : PART.mouth;
        else if (c === BLUSH) part = PART.blush;
      } else if (c === BODY && v >= 4 && v < HEAD_H && (u === -1 || u === HEAD_W)) {
        // A mãozinha que sobe ao lado da bochecha, no passo do andar.
        part = PART.arm;
      } else if (v >= HEAD_H && v <= HEAD_H + 5) {
        if (c === CLOTH && u >= 1 && u <= 10 && v <= HEAD_H + 2) part = PART.cloth;
        else if (c === WHITE && u >= 1 && u <= 10 && v === HEAD_H + 1) part = PART.button;
        else if (c === DARK && u >= 2 && u <= 9 && v === HEAD_H) part = PART.mouth;
        else if (c === BODY && v <= HEAD_H + 2 && u >= -3 && u <= 14) part = PART.arm;
        else if (c === BODY && u >= -2 && u <= 13) part = PART.leg;
        else if (c === SHOE && u >= -2 && u <= 13) part = PART.shoe;
      }
      parts[y * CELL_W + x] = part;
    }
  }

  eraseStandIn(parts, color);
  const at = (u: number, v: number): number => parts[(headY + v) * CELL_W + headX + u] ?? 0;
  const reads = (row: string, v: number, u0: number): boolean =>
    [...row].every((letter, i) => {
      const part = at(u0 + i, v);
      return letter === 'W'
        ? part === PART.white
        : letter === 'K'
          ? part === PART.dark || part === PART.mouth
          : part === PART.head;
    });
  const calmEyes = [1, 2, 3].every((v) => reads('WWK..KWW', v, 2));
  // O sorriso de sempre, ou a boquinha entreaberta do passo: as duas são neutras.
  const calmMouth = reads('..KK..', 6, 3) && (reads('.K..K.', 5, 3) || reads('.KKKK.', 5, 3));
  soften(parts, headX, headY);
  return {
    parts,
    width: CELL_W,
    height: CELL_H,
    headX,
    headY,
    tilt: readTilt(color, headX, headY),
    calmEyes,
    calmMouth,
  };
}

/**
 * O MANEQUIM.
 *
 * Nas cenas de convívio a folha desenha, ao lado dela, um bonequinho branco: é o
 * lugar do amigo, marcado para quem fosse montar a cena. No jardim o amigo está
 * lá em pessoa, e o boneco virava um fantasma parado entre os dois.
 */
const STAND_IN = [
  '..###..',
  '..#.#..',
  '..###..',
  '#######',
  '#.###.#',
  '..###..',
  '..###..',
  '..#.#..',
  '..#.#..',
  '.##.##.',
] as const;
const PALE = 0xfff6e0;

function eraseStandIn(parts: Uint8Array, color: (x: number, y: number) => number): void {
  for (let y0 = 0; y0 + STAND_IN.length <= CELL_H; y0++) {
    for (let x0 = 12; x0 + 7 <= CELL_W; x0++) {
      let hits = 0;
      let gaps = 0;
      let rows = 0;
      STAND_IN.forEach((line, dy) => {
        const before = hits;
        for (let dx = 0; dx < 7; dx++) {
          if (line[dx] !== '#') continue;
          const c = color(x0 + dx, y0 + dy);
          if (c === PALE) hits += 1;
          else if (c < 0) gaps += 1;
        }
        if (hits > before) rows += 1;
      });
      // Às vezes há um coração na frente do boneco: o que falta nele tem de
      // estar TAPADO, nunca vazio. O coração fica.
      // E ele tem a altura de um bichinho: o reflexo da bola é da mesma cor, mas
      // é um borrão de cinco linhas — sem isto a bola saía furada.
      if (hits < 12 || gaps > 0 || rows < 7) continue;
      STAND_IN.forEach((line, dy) => {
        for (let dx = 0; dx < 7; dx++) {
          const i = (y0 + dy) * CELL_W + x0 + dx;
          if (line[dx] === '#' && color(x0 + dx, y0 + dy) === PALE) parts[i] = PART.none;
        }
      });
      return;
    }
  }
}

/**
 * TIRA A RAIVA DE QUEM NÃO ESTÁ COM RAIVA.
 *
 * A folha usa o MESMO traço para coisas opostas: uma barra preta em cima do olho
 * é sono, é briga e é alguém comendo; uma boca mais larga embaixo é gargalhada e
 * é rosnado. As cenas de emoção têm cara própria (ver `clipFaces.ts`); nas
 * outras — comer, carregar, plantar — a barra sai, o olho espremido vira `^ ^` e
 * a gargalhada ganha os cantos para cima.
 */
function soften(parts: Uint8Array, hx: number, hy: number): void {
  const at = (u: number, v: number): number => {
    const x = hx + u;
    const y = hy + v;
    return x < 0 || y < 0 || x >= CELL_W || y >= CELL_H ? PART.none : parts[y * CELL_W + x]!;
  };
  const set = (u: number, v: number, part: number): void => {
    const x = hx + u;
    const y = hy + v;
    if (x >= 0 && y >= 0 && x < CELL_W && y < CELL_H) parts[y * CELL_W + x] = part;
  };
  const row = (u0: number, u1: number, v: number, part: number): boolean => {
    for (let u = u0; u <= u1; u++) if (at(u, v) !== part) return false;
    return true;
  };

  for (const [a, b, outer] of [
    [2, 4, 2],
    [7, 9, 9],
  ] as const) {
    const mid = a + 1;
    const squint =
      at(outer, 2) === PART.dark && at(mid, 2) === PART.white && row(a, b, 3, PART.head);
    if (squint) {
      for (let u = a; u <= b; u++) {
        set(u, 1, u === mid ? PART.dark : PART.head);
        set(u, 2, u === mid ? PART.head : PART.dark);
      }
      continue;
    }
    // Barra em cima de um olho com branco embaixo. O olho tonto — cercado de
    // preto pelos quatro lados — fica como está: ele É para ser estranho.
    const open = at(mid, 2) === PART.white || at(mid, 3) === PART.white;
    if (row(a, b, 1, PART.dark) && at(outer, 3) !== PART.dark && open) {
      const heavy = row(a, b, 2, PART.dark);
      for (let u = a; u <= b; u++) {
        set(u, 1, PART.head);
        if (heavy) set(u, 2, PART.head);
      }
    }
  }

  if (!row(3, 8, 5, PART.mouth)) {
    // Sorriso fechado: liga os cantos ao meio, senão são três sujeirinhas.
    if (
      at(3, 5) === PART.mouth &&
      at(8, 5) === PART.mouth &&
      at(5, 6) === PART.mouth &&
      at(4, 6) === PART.head
    ) {
      set(4, 6, PART.mouth);
      set(7, 6, PART.mouth);
    }
    return;
  }
  const wide = row(2, 9, 6, PART.mouth);
  const deep = row(4, 7, 7, PART.mouth);
  if (deep) {
    // Bocejo e gargalhada de boca cheia: redonda, com a língua lá embaixo.
    for (let u = 4; u <= 7; u++) set(u, 7, PART.tongue);
    return;
  }
  if (wide) {
    set(2, 5, PART.mouth);
    set(9, 5, PART.mouth);
    set(2, 6, PART.head);
    set(9, 6, PART.head);
    for (let u = 4; u <= 7; u++) set(u, 6, PART.tongue);
  } else if (row(3, 8, 6, PART.mouth)) {
    set(3, 6, PART.head);
    set(8, 6, PART.head);
    set(5, 6, PART.tongue);
    set(6, 6, PART.tongue);
  }
}

const isAntenna = (c: number, u: number, v: number): boolean =>
  c === BULB
    ? v <= -2
    : c === WHITE
      ? v <= -2
      : c === BODY && ((u >= 2 && u <= 3) || (u >= 8 && u <= 9));

/** Pelas bochechas; e, quando uma lágrima as cobre, pelos botões do macacão. */
function findFace(color: (x: number, y: number) => number): [number, number] | null {
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x + 7 < CELL_W; x++) {
      if (color(x, y) === BLUSH && color(x + 7, y) === BLUSH) return [x - 2, y - 4];
    }
  }
  for (let y = 8; y < CELL_H; y++) {
    for (let x = 1; x + 5 < CELL_W; x++) {
      if (
        color(x, y) === WHITE &&
        color(x + 5, y) === WHITE &&
        color(x - 1, y) === CLOTH &&
        color(x + 1, y) === CLOTH &&
        color(x + 4, y) === CLOTH
      ) {
        return [x - 3, y - 8];
      }
    }
  }
  return null;
}

/** Para onde as antenas apontam neste quadro — as orelhas vão junto. */
function readTilt(color: (x: number, y: number) => number, hx: number, hy: number): number {
  const bulb = (u: number, v: number): boolean => color(hx + u, hy + v) === BULB;
  if (bulb(-1, -4) || bulb(0, -4) || bulb(12, -4)) return TILT.wide;
  if (bulb(1, -4) && !bulb(3, -4)) return TILT.open;
  const top = bulb(2, -4) || bulb(3, -4) || bulb(8, -4);
  const mid = bulb(2, -3) || bulb(3, -3);
  // Só uma fileira de bolinha: a antena está achatada, e a orelha também.
  if (mid && !top && hy >= 4) return TILT.low;
  return TILT.up;
}
