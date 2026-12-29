import type { Put } from './figure';

/**
 * AS MÁQUINAS.
 *
 * No jogo de 1996 metade da graça era ver um bicho descobrir um botão. Aqui são sete
 * coisas que FAZEM alguma coisa — e que elas usam sozinhas, quando precisam, ou quando
 * você manda "empurrar". Nenhuma está no jardim no começo: cada uma aparece na sua
 * caixa quando elas conquistam um lugar, ou aprendem algo.
 *
 * O desenho mora aqui e não no renderer porque a caixa, na interface, mostra a mesma
 * máquina que fica de pé na grama.
 */
export const MACHINE = {
  /** Toca, e quem está por perto dança. */
  music: 22,
  swing: 23,
  /** Água onde não há. */
  fountain: 24,
  /** Esquenta, e a fera não chega perto. */
  fire: 25,
  /** Um botão, uma fruta. Depois demora. */
  fruiter: 26,
  /** Ovos por perto chocam mais depressa. */
  incubator: 27,
  /** Entra por uma, sai pela outra. */
  door: 28,
} as const;
export type MachineId = (typeof MACHINE)[keyof typeof MACHINE];
export const MACHINES: readonly MachineId[] = Object.values(MACHINE);
export const isMachine = (tool: number): tool is MachineId =>
  tool >= MACHINE.music && tool <= MACHINE.door;

export interface MachineInfo {
  key: string;
  name: string;
  /** Com artigo, para caber numa frase. */
  the: string;
  hint: string;
  /** O que falta para ela aparecer. */
  opens: string;
  /** Quantas cabem no jardim. */
  most: number;
}

const INFO: Record<MachineId, MachineInfo> = {
  [MACHINE.music]: {
    key: 'music',
    name: 'vitrola',
    the: 'a vitrola',
    hint: 'toque o chão para pôr; toque nela para tocar, e elas vêm dançar',
    opens: 'quando alguém aprender a primeira palavra',
    most: 2,
  },
  [MACHINE.swing]: {
    key: 'swing',
    name: 'balanço',
    the: 'o balanço',
    hint: 'toque o chão para pôr; quem está entediada sobe sozinha',
    opens: 'quando a névoa sair do Bosque Velho',
    most: 3,
  },
  [MACHINE.fountain]: {
    key: 'fountain',
    name: 'bebedouro',
    the: 'o bebedouro',
    hint: 'toque o chão para pôr; é água longe do lago',
    opens: 'quando a névoa sair do Brejo dos Sapos',
    most: 3,
  },
  [MACHINE.fire]: {
    key: 'fire',
    name: 'fogueira',
    the: 'a fogueira',
    hint: 'toque o chão para acender; esquenta em volta, e a fera tem medo',
    opens: 'quando a névoa sair da Serra Branca',
    most: 3,
  },
  [MACHINE.fruiter]: {
    key: 'fruiter',
    name: 'máquina de fruta',
    the: 'a máquina de fruta',
    hint: 'toque o chão para pôr; um botão, uma fruta, e depois demora',
    opens: 'quando a névoa sair das Terras Quentes',
    most: 2,
  },
  [MACHINE.incubator]: {
    key: 'incubator',
    name: 'chocadeira',
    the: 'a chocadeira',
    hint: 'ponha perto dos ovos: eles chocam no dobro da velocidade',
    opens: 'quando oito tiverem saído da casca',
    most: 2,
  },
  [MACHINE.door]: {
    key: 'door',
    name: 'portal',
    the: 'o portal',
    hint: 'ponha dois: quem entra num sai no outro',
    opens: 'quando não sobrar névoa em lugar nenhum',
    most: 2,
  },
};
export const machineInfo = (id: MachineId): MachineInfo => INFO[id];

// --- O DESENHO -------------------------------------------------------------------

export const MACHINE_W = 36;
export const MACHINE_H = 38;
/** A linha em que ela pisa. */
export const MACHINE_FOOT = 35;
/** O quadro 0 é parada; os outros são ela funcionando. */
export const MACHINE_FRAMES = 5;

const INK = 0x2a1c18;
const WOOD = { light: 0xc98a4b, base: 0xa56a35, shade: 0x7a4a26 };
const ROCK = { light: 0xc3c8ce, base: 0x969ca4, shade: 0x666c76 };
const GOLD = { light: 0xffe27a, base: 0xf2b21a, shade: 0xb87a10 };
const RED = { light: 0xef7a5c, base: 0xc2402f, shade: 0x8a2a22 };
type Tone = typeof WOOD;

class Pen {
  constructor(private readonly put: Put) {}
  dot(x: number, y: number, rgb: number): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px >= 0 && py >= 0 && px < MACHINE_W && py < MACHINE_H) this.put(px, py, rgb);
  }
  box(x: number, y: number, w: number, h: number, rgb: number): void {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) this.dot(x + u, y + v, rgb);
  }
  /** Um bloco com luz em cima e à esquerda, sombra embaixo e à direita, e contorno. */
  block(x: number, y: number, w: number, h: number, tone: Tone): void {
    this.box(x - 1, y - 1, w + 2, h + 2, INK);
    this.box(x, y, w, h, tone.base);
    this.box(x, y, w, 1, tone.light);
    this.box(x, y, 1, h, tone.light);
    this.box(x, y + h - 1, w, 1, tone.shade);
    this.box(x + w - 1, y, 1, h, tone.shade);
  }
  disc(cx: number, cy: number, r: number, rgb: number): void {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++)
        if (x * x + y * y <= r * r + r * 0.6) this.dot(cx + x, cy + y, rgb);
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, rgb: number): void {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      this.dot(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, rgb);
    }
  }
}

function music(pen: Pen, frame: number): void {
  const beat = frame === 0 ? 0 : frame % 2;
  // A corneta, que incha com a música.
  const r = 7 + beat;
  pen.disc(20, 11, r + 1, INK);
  pen.disc(20, 11, r, GOLD.base);
  pen.disc(19, 10, r - 2, GOLD.light);
  pen.disc(20, 11, r - 4, GOLD.shade);
  pen.disc(20, 12, 1, INK);
  pen.box(18, 19, 4, 5, INK);
  pen.box(19, 18, 2, 6, GOLD.shade);
  pen.block(7, 24, 22, 10, WOOD);
  pen.box(10, 27, 16, 1, WOOD.shade);
  pen.box(10, 30, 16, 1, WOOD.shade);
  // O disco gira: a marca muda de lado.
  pen.box(9, 21, 14, 2, INK);
  pen.box(10 + frame * 2, 21, 2, 1, RED.base);
  // A manivela.
  pen.line(30, 28, 33, 28, INK);
  pen.dot(33, frame % 2 ? 26 : 30, RED.base);
  pen.dot(33, frame % 2 ? 27 : 29, INK);
  if (frame > 0) {
    const y = 8 - frame;
    pen.box(4 + frame, y + 4, 1, 4, INK);
    pen.box(3 + frame, y + 7, 2, 2, INK);
    pen.box(31 - frame, y + 1, 1, 4, INK);
    pen.box(30 - frame, y + 4, 2, 2, INK);
  }
}

function swing(pen: Pen, frame: number): void {
  const lean = [0, -4, 0, 4, 0][frame] ?? 0;
  // O pé de trás, a trave, a corda, o assento, o pé da frente.
  pen.line(6, 5, 2, 34, INK);
  pen.line(7, 5, 3, 34, WOOD.shade);
  pen.line(29, 5, 33, 34, INK);
  pen.line(28, 5, 32, 34, WOOD.shade);
  pen.line(8, 5, 11, 34, INK);
  pen.line(9, 5, 12, 34, WOOD.base);
  pen.line(27, 5, 24, 34, INK);
  pen.line(26, 5, 23, 34, WOOD.base);
  pen.block(4, 3, 28, 3, WOOD);
  const drop = 26 - Math.abs(lean) * 0.6;
  pen.line(14, 6, 13 + lean, drop, 0xe8dcc0);
  pen.line(21, 6, 22 + lean, drop, 0xe8dcc0);
  pen.box(11 + lean, drop, 14, 4, INK);
  pen.box(12 + lean, drop + 1, 12, 2, RED.base);
  pen.box(12 + lean, drop + 1, 12, 1, RED.light);
}

function fountain(pen: Pen, frame: number): void {
  pen.block(12, 24, 12, 10, ROCK);
  pen.block(9, 32, 18, 2, ROCK);
  // A bacia.
  pen.box(4, 17, 28, 7, INK);
  pen.box(5, 18, 26, 5, ROCK.base);
  pen.box(5, 18, 26, 1, ROCK.light);
  pen.box(7, 22, 22, 1, ROCK.shade);
  pen.box(7, 18, 22, 2, 0x3f8fd0);
  pen.box(9 + (frame % 3) * 4, 18, 5, 1, 0xa9e0ff);
  // O bico, e o botão que elas empurram.
  pen.box(15, 9, 6, 9, INK);
  pen.box(16, 10, 4, 8, ROCK.light);
  pen.box(13, 30, 4, 3, INK);
  pen.box(14, 30, 2, 2, RED.base);
  if (frame > 0) {
    const tall = 4 + (frame % 2) * 2;
    for (let i = 0; i < 7; i++) {
      const y = 9 - tall * Math.sin((i / 6) * Math.PI);
      pen.box(18 - i * 1.5, y + (i > 4 ? (i - 4) * 4 : 0), 1, 2, i % 2 ? 0xa9e0ff : 0x5fb4ec);
      pen.box(18 + i * 1.5, y + (i > 4 ? (i - 4) * 4 : 0), 1, 2, i % 2 ? 0x5fb4ec : 0xa9e0ff);
    }
  }
}

const FLAMES: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [
    [0, 14],
    [-4, 9],
    [4, 10],
  ],
  [
    [1, 16],
    [-4, 11],
    [5, 8],
  ],
  [
    [-1, 13],
    [-5, 8],
    [4, 12],
  ],
  [
    [0, 17],
    [-3, 10],
    [5, 10],
  ],
  [
    [1, 14],
    [-5, 10],
    [3, 11],
  ],
];

function fire(pen: Pen, frame: number): void {
  for (const [dx, tall] of FLAMES[frame] ?? FLAMES[0]!) {
    for (let y = 0; y < tall; y++) {
      const w = Math.round(5 * Math.sin(((tall - y) / tall) * 2.2));
      const x = 18 + dx + Math.round(Math.sin(y * 0.7 + frame) * 0.8);
      pen.box(x - w, 29 - y, w * 2 + 1, 1, y > tall * 0.66 ? 0xd8482a : 0xf0762c);
      if (w > 1)
        pen.box(x - w + 2, 29 - y, Math.max(1, w * 2 - 3), 1, y > tall * 0.4 ? 0xffb03a : 0xffe27a);
    }
  }
  pen.line(8, 32, 27, 27, INK);
  pen.line(8, 31, 27, 26, WOOD.shade);
  pen.line(9, 27, 28, 32, INK);
  pen.line(9, 26, 28, 31, WOOD.base);
  for (const [x, y] of [
    [6, 32],
    [12, 34],
    [18, 35],
    [24, 34],
    [30, 32],
  ] as const) {
    pen.box(x - 3, y - 3, 6, 5, INK);
    pen.box(x - 2, y - 2, 4, 3, ROCK.base);
    pen.box(x - 2, y - 2, 3, 1, ROCK.light);
  }
}

function fruiter(pen: Pen, frame: number): void {
  pen.block(6, 5, 24, 29, RED);
  pen.box(8, 2, 20, 3, INK);
  pen.box(9, 3, 18, 1, frame % 2 ? GOLD.light : GOLD.base);
  // A vitrine, com o que há dentro.
  pen.box(8, 8, 14, 14, INK);
  pen.box(9, 9, 12, 12, 0xbfe6f2);
  const fruit = [0xd8362c, 0xf2b21a, 0x7a4ab0];
  for (let row = 0; row < 3; row++) {
    pen.box(9, 12 + row * 4, 12, 1, ROCK.shade);
    for (let i = 0; i < 3; i++) {
      if (frame > 0 && row === 2 && i === 1) continue;
      pen.box(10 + i * 4, 10 + row * 4, 2, 2, fruit[(row + i) % 3]!);
    }
  }
  pen.box(24, 9, 4, 4, INK);
  pen.box(25, 10, 2, 2, frame > 0 ? 0x8cf07a : 0x3f6f2a);
  // O botão, na altura do braço delas.
  pen.disc(26, 24, 3, INK);
  pen.disc(26, 24, 2, frame === 1 ? GOLD.shade : GOLD.light);
  pen.box(9, 25, 12, 7, INK);
  pen.box(10, 26, 10, 5, 0x4a1a16);
  if (frame > 1) pen.box(13, 27 + Math.min(1, frame - 2), 3, 3, fruit[0]!);
}

function incubator(pen: Pen, frame: number): void {
  // A lâmpada pendurada, e a luz que respira.
  pen.line(30, 34, 30, 4, INK);
  pen.line(31, 34, 31, 4, ROCK.shade);
  pen.line(18, 4, 31, 4, INK);
  pen.box(13, 6, 11, 5, INK);
  pen.box(14, 6, 9, 4, RED.base);
  pen.box(14, 6, 9, 1, RED.light);
  pen.box(16, 10, 5, 2, 0xfff2b0);
  const wide = 5 + (frame % 3);
  for (let y = 0; y < 11; y += 2) {
    const w = Math.round(3 + (y / 11) * wide);
    for (let x = -w; x <= w; x += 2) pen.dot(18 + x + ((y >> 1) % 2), 13 + y, 0xffdf8a);
  }
  // O ninho de palha.
  pen.box(5, 26, 24, 8, INK);
  pen.box(6, 27, 22, 6, GOLD.shade);
  for (let x = 6; x < 28; x += 3) {
    pen.box(x, 27 + (x % 2), 2, 1, GOLD.light);
    pen.box(x + 1, 30 - (x % 2), 2, 1, GOLD.base);
    pen.dot(x, 32, WOOD.base);
  }
  pen.box(9, 25, 16, 2, WOOD.shade);
}

function door(pen: Pen, frame: number): void {
  for (let y = 0; y < 30; y++) {
    const w = y < 8 ? Math.round(Math.sqrt(64 - (8 - y) ** 2)) + 3 : 11;
    pen.box(18 - w - 4, 5 + y, (w + 4) * 2, 1, INK);
    pen.box(18 - w - 3, 5 + y, (w + 3) * 2, 1, y % 6 === 5 ? ROCK.shade : ROCK.base);
    pen.box(18 - w - 3, 5 + y, 1, 1, ROCK.light);
  }
  for (let y = 0; y < 26; y++) {
    const w = y < 7 ? Math.round(Math.sqrt(49 - (7 - y) ** 2)) + 1 : 8;
    for (let x = -w; x < w; x++) {
      const turn = Math.atan2(y - 13, x) * 1.6 + Math.hypot(x, (y - 13) * 0.8) * 0.7 - frame * 1.25;
      const band = Math.sin(turn);
      pen.dot(18 + x, 9 + y, band > 0.55 ? 0xd9b8ff : band > -0.1 ? 0x9a63e0 : 0x4a2a86);
    }
  }
  pen.box(3, 33, 30, 3, INK);
  pen.box(4, 33, 28, 2, ROCK.light);
}

const DRAW: Record<MachineId, (pen: Pen, frame: number) => void> = {
  [MACHINE.music]: music,
  [MACHINE.swing]: swing,
  [MACHINE.fountain]: fountain,
  [MACHINE.fire]: fire,
  [MACHINE.fruiter]: fruiter,
  [MACHINE.incubator]: incubator,
  [MACHINE.door]: door,
};

export const drawMachine = (put: Put, id: MachineId, frame: number): void =>
  DRAW[id](new Pen(put), frame);
