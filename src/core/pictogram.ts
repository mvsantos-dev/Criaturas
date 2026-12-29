import { WORD } from './language';

/**
 * OS DESENHOS DA TELA DO COMPUTADOR.
 *
 * Uma criatura de fósforo verde fazendo o que a palavra diz. São poucos traços numa
 * grade de 34 por 24, em dois quadros: o bastante para se mexer. Mora no kernel porque
 * o mesmo desenho aparece em dois lugares que não se conhecem — a tela pequena da
 * máquina no jardim e a grande, quando você chega perto.
 *
 * Quem posa é o bicho deste jardim: cabeça redonda e duas antenas de bolinha.
 */
export const PICTURE_WIDTH = 34;
export const PICTURE_HEIGHT = 24;

/** O que cada ponto é: apagado, fraco (o que passou, o que falta), aceso, ou alerta. */
export const PHOSPHOR = { off: 0, dim: 1, lit: 2, alert: 3 } as const;

export type Picture = Uint8Array;

class Screen {
  readonly dots: Picture = new Uint8Array(PICTURE_WIDTH * PICTURE_HEIGHT);

  dot(x: number, y: number, ink: number = PHOSPHOR.lit): void {
    const col = Math.round(x);
    const row = Math.round(y);
    if (col < 0 || row < 0 || col >= PICTURE_WIDTH || row >= PICTURE_HEIGHT) return;
    this.dots[row * PICTURE_WIDTH + col] = ink;
  }

  line(x0: number, y0: number, x1: number, y1: number, ink?: number): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      this.dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, ink);
    }
  }

  box(x: number, y: number, width: number, height: number, ink?: number): void {
    this.line(x, y, x + width - 1, y, ink);
    this.line(x, y + height - 1, x + width - 1, y + height - 1, ink);
    this.line(x, y, x, y + height - 1, ink);
    this.line(x + width - 1, y, x + width - 1, y + height - 1, ink);
  }

  /** Letras de um alfabeto de pontos, por linhas. */
  stamp(x: number, y: number, rows: readonly string[], ink?: number): void {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') this.dot(x + i, y + j, ink);
    });
  }
}

interface Body {
  /** Onde ela está: o meio, e o chão dos pés. */
  x?: number;
  floor?: number;
  /** Inclinação do corpo, em pontos da cabeça em relação aos pés. */
  lean?: number;
  /** A ponta de cada braço e de cada pé, contada do ombro e do quadril. */
  armL?: readonly [number, number];
  armR?: readonly [number, number];
  legL?: readonly [number, number];
  legR?: readonly [number, number];
  /** Para onde olha: -1, 0, 1. */
  face?: number;
  shut?: boolean;
  /** A cabeça balança. */
  nod?: number;
  ink?: number;
}

function body(on: Screen, pose: Body = {}): void {
  const {
    x = 13,
    floor = 22,
    lean = 0,
    armL = [-4, 3],
    armR = [4, 3],
    legL = [-2, 5],
    legR = [2, 5],
    face = 0,
    shut = false,
    nod = 0,
    ink = PHOSPHOR.lit,
  } = pose;
  const hip = floor - 5;
  const neck = hip - 5;
  const top = x + lean;
  const middle = x + lean / 2;
  // Cabeça: um redondo de sete, com as duas antenas.
  const headX = top + nod;
  const headY = neck - 4;
  on.line(headX - 2, headY - 3, headX + 2, headY - 3, ink);
  on.line(headX - 2, headY + 3, headX + 2, headY + 3, ink);
  on.line(headX - 3, headY - 2, headX - 3, headY + 2, ink);
  on.line(headX + 3, headY - 2, headX + 3, headY + 2, ink);
  on.line(headX - 2, headY - 4, headX - 3, headY - 6, ink);
  on.line(headX + 2, headY - 4, headX + 3, headY - 6, ink);
  on.dot(headX - 4, headY - 6, ink);
  on.dot(headX + 4, headY - 6, ink);
  if (shut) {
    on.line(headX - 2, headY, headX - 1, headY, ink);
    on.line(headX + 1, headY, headX + 2, headY, ink);
  } else {
    on.dot(headX - 1 + face, headY - 1, ink);
    on.dot(headX + 1 + face, headY - 1, ink);
  }
  on.line(top, neck, x, hip, ink);
  const shoulder = neck + 1;
  on.line(middle, shoulder, middle + armL[0], shoulder + armL[1], ink);
  on.line(middle, shoulder, middle + armR[0], shoulder + armR[1], ink);
  on.line(x, hip, x + legL[0], hip + legL[1], ink);
  on.line(x, hip, x + legR[0], hip + legR[1], ink);
}

const ARROW_RIGHT = ['..#..', '...#.', '#####', '...#.', '..#..'];
const ARROW_LEFT = ['..#..', '.#...', '#####', '.#...', '..#..'];
const ARROW_DOWN = ['..#..', '..#..', '#.#.#', '.###.', '..#..'];
const ARROW_UP = ['..#..', '.###.', '#.#.#', '..#..', '..#..'];
const QUESTION = ['.##.', '#..#', '..#.', '.#..', '....', '.#..'];
const TICK = ['......#', '.....#.', '#...#..', '.#.#...', '..#....'];
const CROSS = ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'];
const FRUIT = ['..#.', '.##.', '####', '####', '.##.'];
const BALL = ['.###.', '#...#', '#.#.#', '#...#', '.###.'];
const ZED = ['####', '..#.', '.#..', '####'];
const HAND = ['.#.#.', '.#.#.', '#####', '#####', '.###.'];

type Draw = (on: Screen, beat: 0 | 1) => void;

const DRAWINGS: Readonly<Record<number, Draw>> = {
  [WORD.push]: (on, beat) => {
    body(on, { x: 10 + beat, lean: 3, armR: [6, 0], armL: [5, 2], legL: [-4, 5], legR: [1, 5] });
    on.box(20 + beat * 2, 14, 9, 9);
    on.stamp(22 + beat * 2, 4, ARROW_RIGHT, PHOSPHOR.dim);
  },
  [WORD.pull]: (on, beat) => {
    body(on, { x: 12 - beat, lean: -3, armR: [6, 1], armL: [5, 2], legL: [-1, 5], legR: [4, 5] });
    on.box(20 - beat * 2, 14, 9, 9);
    on.stamp(22 - beat * 2, 4, ARROW_LEFT, PHOSPHOR.dim);
  },
  [WORD.stop]: (on, beat) => {
    body(on, { x: 9, armR: [5, -2], armL: [-3, 4] });
    if (beat === 0) on.box(20, 5, 11, 17, PHOSPHOR.alert);
    on.stamp(23, 11, CROSS, PHOSPHOR.alert);
  },
  [WORD.yes]: (on, beat) => {
    body(on, { x: 10, nod: 0, armL: [-4, beat ? -4 : -2], armR: [4, beat ? -4 : -2] });
    on.stamp(21, 9, TICK);
  },
  [WORD.no]: (on, beat) => {
    body(on, { x: 10, nod: beat ? 1 : -1, armL: [-3, 4], armR: [3, 4] });
    on.stamp(22, 9, CROSS, PHOSPHOR.alert);
  },
  [WORD.come]: (on, beat) => {
    body(on, { x: 9 + beat * 2, face: 1, legL: [-3, 5], legR: [3, 5], armR: [4, beat ? 0 : 2] });
    on.stamp(26, 12, HAND, PHOSPHOR.dim);
    on.line(17 + beat * 2, 20, 21 + beat * 2, 20, PHOSPHOR.dim);
  },
  [WORD.run]: (on, beat) => {
    body(on, {
      x: 18,
      lean: 3,
      face: 1,
      armL: beat ? [-4, -1] : [3, 3],
      armR: beat ? [3, 3] : [-4, -1],
      legL: beat ? [-5, 3] : [2, 5],
      legR: beat ? [4, 4] : [-4, 4],
    });
    for (const [y, x] of [
      [9, 3],
      [13, 5],
      [17, 2],
    ] as const) {
      on.line(x + beat, y, x + 5 + beat, y, PHOSPHOR.dim);
    }
  },
  [WORD.get]: (on, beat) => {
    body(on, { x: 11, lean: beat ? 0 : 3, face: 1, armR: beat ? [5, 0] : [5, 5], armL: [-3, 3] });
    on.stamp(beat ? 16 : 18, beat ? 9 : 18, FRUIT);
    on.stamp(26, 8, ARROW_UP, PHOSPHOR.dim);
  },
  [WORD.drop]: (on, beat) => {
    body(on, { x: 11, face: 1, armR: [5, 1], armL: [-3, 3] });
    on.stamp(16, beat ? 18 : 12, FRUIT);
    on.stamp(26, 8, ARROW_DOWN, PHOSPHOR.dim);
  },
  [WORD.what]: (on, beat) => {
    body(on, { x: 16, nod: beat ? 1 : 0, armL: [-5, -1], armR: [5, -1] });
    on.stamp(3, beat ? 6 : 9, QUESTION, beat ? PHOSPHOR.lit : PHOSPHOR.dim);
    on.stamp(27, beat ? 9 : 6, QUESTION, beat ? PHOSPHOR.dim : PHOSPHOR.lit);
  },
  [WORD.left]: (on, beat) => {
    body(on, { x: 18, face: -1, armL: [-5, 0], legL: beat ? [-4, 5] : [-1, 5], legR: [2, 5] });
    on.stamp(3 - beat, 11, ARROW_LEFT);
    on.stamp(27, 11, ARROW_RIGHT, PHOSPHOR.dim);
  },
  [WORD.right]: (on, beat) => {
    body(on, { x: 15, face: 1, armR: [5, 0], legR: beat ? [4, 5] : [1, 5], legL: [-2, 5] });
    on.stamp(26 + beat, 11, ARROW_RIGHT);
    on.stamp(2, 11, ARROW_LEFT, PHOSPHOR.dim);
  },
  [WORD.sleep]: (on, beat) => {
    // Deitada na cama, com a coberta subindo e descendo.
    on.line(3, 13, 3, 22);
    on.line(30, 16, 30, 22);
    on.line(3, 20, 30, 20);
    on.box(5, 13, 7, 6);
    on.line(7, 16, 9, 16);
    on.line(5, 12, 4, 10);
    on.line(11, 12, 12, 10);
    on.line(13, 16 - beat, 27, 16 - beat);
    on.line(13, 17 - beat, 13, 19);
    on.line(28, 17 - beat, 28, 19);
    on.stamp(15 + beat, 7 - beat, ZED);
    on.stamp(21 + beat, 3 - beat, ZED, PHOSPHOR.dim);
  },
  [WORD.look]: (on, beat) => {
    body(on, { x: 9, face: 1, lean: 1, armR: [4, -3], armL: [-3, 4] });
    on.stamp(26, 15, FRUIT);
    for (let i = beat; i < 9; i += 2) on.dot(16 + i, 8 + i * 0.9, PHOSPHOR.dim);
  },
  [WORD.eat]: (on, beat) => {
    body(on, { x: 12, face: 1, armR: beat ? [4, -3] : [5, 1], armL: [-3, 3] });
    if (beat) on.stamp(16, 7, FRUIT.slice(2));
    else on.stamp(18, 10, FRUIT);
    on.dot(20, 6, PHOSPHOR.dim);
    if (beat) on.dot(22, 9, PHOSPHOR.dim);
  },
  [WORD.drink]: (on, beat) => {
    body(on, { x: 11, lean: 4, face: 1, armR: [4, 4], armL: [1, 5], legL: [-3, 5] });
    for (let i = 0; i < 14; i++) on.dot(19 + i, 21 + ((i + beat * 2) % 4 < 2 ? 0 : 1));
    on.line(21, 23, 31, 23, PHOSPHOR.dim);
    on.dot(20, beat ? 16 : 18, PHOSPHOR.dim);
  },
  [WORD.play]: (on, beat) => {
    body(on, { x: 11, armL: [-4, -3], armR: [4, -3], legR: beat ? [4, 3] : [2, 5] });
    on.stamp(beat ? 24 : 18, beat ? 6 : 17, BALL);
    if (beat) on.line(18, 17, 22, 13, PHOSPHOR.dim);
  },
};

const drawn = new Map<number, Picture>();

/** O desenho do conceito, no quadro pedido. Palavra sem desenho: a tela vazia. */
export function pictogram(word: number, beat: 0 | 1): Picture {
  const key = word * 2 + beat;
  let picture = drawn.get(key);
  if (!picture) {
    const screen = new Screen();
    DRAWINGS[word]?.(screen, beat);
    picture = screen.dots;
    drawn.set(key, picture);
  }
  return picture;
}
