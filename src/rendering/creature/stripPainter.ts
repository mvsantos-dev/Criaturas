import { COAT, CREST, EARS, PATTERN, TAIL, blend, rampOf, type Look, type Ramp } from '@core';
import {
  CELL_GAP,
  CELL_H,
  CELL_W,
  HEAD_H,
  HEAD_W,
  PART,
  TILT,
  type Pose,
  type Raster,
} from './pose';

/**
 * O PINTOR DE CORPOS.
 *
 * Recebe uma pose e uma aparência e devolve o quadro pintado: volume, contorno,
 * orelhas, cauda, pelagem. A pose vem da arte feita à mão; a aparência vem do
 * genoma. É o encontro das duas que faz uma criatura não ser igual à outra sem
 * que ninguém precise desenhar 223 tiras para cada uma.
 *
 * REGRAS DO TRAÇO, que são o que faz isto parecer desenho e não filtro:
 *
 * 1. A luz vem de cima e da esquerda, em TODO mundo. Um jardim em que cada
 *    bicho tem o próprio sol é uma colagem.
 * 2. O contorno é da cor do que ele contorna, bem escura — nunca preto.
 * 3. Sombra não é a cor com menos luz: é a cor puxada para o azul (`rampOf`).
 * 4. Orelha, cauda e crina se mexem COM a pose. Uma orelha dura numa cabeça que
 *    balança é um chapéu.
 */

/** Folga em volta do quadro original: orelhas para cima, cauda para o lado. */
export const PAD_X = 6;
export const PAD_TOP = 8;
export const PAD_BOTTOM = 2;
export const CELL_OUT_W = CELL_W + PAD_X * 2;
export const CELL_OUT_H = CELL_H + PAD_TOP + PAD_BOTTOM;

/** As três idades do corpo. */
export const STAGE = { baby: 0, adult: 1, elder: 2 } as const;

interface Paint {
  look: Look;
  stage: number;
  skin: Ramp;
  cloth: Ramp;
  mark: Ramp;
  bulb: Ramp;
  bone: Ramp;
  leaf: Ramp;
  shoe: Ramp;
  hair: Ramp;
  belly: number;
  iris: number;
}

const BONE = 0xe8d9b8;
const LEAF = 0x77b84a;
const SHOE = 0x33457c;
const EYE_WHITE = 0xffffff;
const EYE_SHADE = 0xd9e3ee;
const PUPIL = 0x1f1620;
const MOUTH = 0x3a1620;
const TONGUE = 0xd9606a;
const BLUSH = 0xf08aa0;

function paintOf(look: Look, stage: number): Paint {
  // A idade clareia o pelo por igual — o corpo da velhice ainda é o corpo dela.
  const old = stage === STAGE.elder;
  const body = old ? blend(look.body, 0xe9e4dc, 0.3) : look.body;
  const skin = rampOf(body);
  return {
    look,
    stage,
    skin,
    cloth: rampOf(look.cloth),
    mark: rampOf(old ? blend(look.mark, 0xe9e4dc, 0.3) : look.mark),
    bulb: rampOf(look.bulb),
    bone: rampOf(BONE),
    leaf: rampOf(LEAF),
    shoe: rampOf(SHOE),
    hair: rampOf(old ? 0xeeeae2 : look.mark),
    belly: blend(skin.light, 0xfff8e8, 0.45),
    iris: look.iris,
  };
}

/** Uma tela de trabalho do tamanho de um quadro, com cor e contorno por pixel. */
class Cell {
  readonly rgb = new Int32Array(CELL_OUT_W * CELL_OUT_H).fill(-1);
  readonly line = new Int32Array(CELL_OUT_W * CELL_OUT_H).fill(-1);

  /** Coordenadas do quadro original; a folga é por conta daqui. */
  put(x: number, y: number, rgb: number, line: number): void {
    const px = x + PAD_X;
    const py = y + PAD_TOP;
    if (px < 0 || py < 0 || px >= CELL_OUT_W || py >= CELL_OUT_H) return;
    const i = py * CELL_OUT_W + px;
    this.rgb[i] = rgb;
    this.line[i] = line;
  }

  at(x: number, y: number): number {
    const px = x + PAD_X;
    const py = y + PAD_TOP;
    if (px < 0 || py < 0 || px >= CELL_OUT_W || py >= CELL_OUT_H) return -1;
    return this.rgb[py * CELL_OUT_W + px]!;
  }
}

/**
 * Um desenho pequeno escrito em letras. Cada letra é um degrau de uma escada de
 * cor; ponto é vazio. Ler a orelha no código é ver a orelha.
 */
type Stamp = readonly string[];

const ramped = (ramp: Ramp, letter: string): number | null => {
  switch (letter) {
    case 'l':
      return ramp.light;
    case 'o':
      return ramp.base;
    case 's':
      return ramp.shade;
    case 'd':
      return ramp.deep;
    case 'w':
      return ramp.shine;
    default:
      return null;
  }
};

/**
 * AS ORELHAS, uma de cada — a da esquerda; a outra é o espelho.
 *
 * `x` é a coluna onde o desenho começa, contada do canto do rosto, e `foot` a
 * linha em que ele encosta (-1 é logo acima da testa). Minúscula é pelo, `i` é
 * o avesso rosado, maiúscula é osso.
 */
interface EarArt {
  x: number;
  foot: number;
  art: Stamp;
  /** Quanto a orelha acompanha a inclinação: 0 é osso, 1 é mola. */
  give: number;
}

const EAR_ART: Record<number, readonly EarArt[]> = {
  [EARS.round]: [{ x: -1, foot: 0, give: 0.5, art: ['.lll.', 'lliio', 'liiio', '.ooo.'] }],
  [EARS.bunny]: [
    {
      x: 1,
      foot: -1,
      give: 1,
      art: ['.l.', 'llo', 'lio', 'lio', 'lio', 'lio', 'loo'],
    },
  ],
  [EARS.fennec]: [
    {
      x: -3,
      foot: 0,
      give: 0.45,
      art: ['l.....', 'll....', 'liol..', 'liiol.', '.liiol', '..liio', '...lo.'],
    },
  ],
  [EARS.floppy]: [
    { x: -2, foot: 5, give: 0.3, art: ['..ll', '.llo', 'llo.', 'los.', 'los.', 'oss.', '.s..'] },
  ],
  [EARS.horns]: [
    { x: 0, foot: -1, give: 0, art: ['L...', 'LO..', '.LO.', '.LOS'] },
    { x: -2, foot: 2, give: 0.6, art: ['ll.', '.io'] },
  ],
  [EARS.antlers]: [
    {
      x: -2,
      foot: -1,
      give: 0,
      art: ['L..L..', 'L..O..', 'LL.O..', '.LOO.L', '...LOO', '...LO.', '....O.'],
    },
    { x: -2, foot: 2, give: 0.6, art: ['ll.', '.io'] },
  ],
};

/** Filhote ainda não tem chifre: tem dois botõezinhos onde ele vai nascer. */
const BUDS: readonly EarArt[] = [
  { x: 2, foot: -1, give: 0, art: ['LO'] },
  { x: -2, foot: 2, give: 0.6, art: ['ll.', '.io'] },
];

const LEAN: readonly number[] = [0, 0.34, 0.8, 0.12];

function drawEars(cell: Cell, pose: Pose, p: Paint): void {
  const kind = p.look.ears;
  if (kind === EARS.antennae) {
    drawAntennae(cell, pose, p);
    return;
  }
  const horned = kind === EARS.horns || kind === EARS.antlers;
  const list = horned && p.stage === STAGE.baby ? BUDS : EAR_ART[kind];
  if (!list) return;
  const inner = blend(p.skin.shade, 0xf09aa8, 0.6);
  const innerDeep = blend(p.skin.deep, 0xd06a80, 0.55);

  for (const ear of list) {
    let art = ear.art;
    // Orelha alta de filhote é mais curta, e murcha quando ela se encolhe.
    const drop =
      (p.stage === STAGE.baby && art.length > 5 ? 2 : 0) + (pose.tilt === TILT.low ? 1 : 0);
    if (drop > 0 && art.length - drop >= 2 && ear.foot < 3) {
      art = [art[0]!, ...art.slice(1 + drop)];
    }
    const lean = (LEAN[pose.tilt] ?? 0) * ear.give;
    for (let row = 0; row < art.length; row++) {
      const height = art.length - 1 - row;
      const slide = Math.round(height * lean);
      const y = pose.headY + ear.foot - height + (ear.foot < 3 && slide > 1 ? slide - 1 : 0);
      const line = art[row]!;
      for (let col = 0; col < line.length; col++) {
        const letter = line[col]!;
        if (letter === '.') continue;
        const bone = letter === letter.toUpperCase();
        for (const side of [0, 1]) {
          const u = ear.x + col - slide;
          const x = side === 0 ? pose.headX + u : pose.headX + HEAD_W - 1 - u;
          let rgb: number;
          let edge = p.skin.line;
          if (letter === 'i') {
            rgb = side === 0 ? inner : innerDeep;
          } else if (bone) {
            const step = side === 1 && letter === 'L' ? 'o' : letter.toLowerCase();
            rgb = ramped(p.bone, step) ?? p.bone.base;
            edge = p.bone.line;
          } else {
            // A luz é uma só: a orelha direita recebe o avesso da esquerda.
            const step = side === 0 ? letter : letter === 'l' ? 'o' : letter === 'o' ? 's' : letter;
            rgb = ramped(p.skin, step) ?? p.skin.base;
          }
          cell.put(x, y, rgb, edge);
        }
      }
    }
  }
}

/** As antenas do primeiro de todos: a bolinha acende e a haste balança. */
function drawAntennae(cell: Cell, pose: Pose, p: Paint): void {
  const { headX: hx, headY: hy, tilt } = pose;
  const lean = tilt === TILT.wide ? 3 : tilt === TILT.open ? 1 : 0;
  const low = tilt === TILT.low ? 1 : 0;
  for (const side of [0, 1]) {
    const at = (u: number): number => (side === 0 ? hx + u : hx + HEAD_W - 1 - u);
    for (let v = 1; v <= 2 - low; v++) {
      cell.put(at(2), hy - v, side === 0 ? p.skin.light : p.skin.base, p.skin.line);
      cell.put(at(3), hy - v, side === 0 ? p.skin.base : p.skin.shade, p.skin.line);
    }
    const top = hy - 5 + low + (lean > 1 ? 1 : 0);
    const u0 = 1 - lean;
    // A bolinha é redonda: 2-4-4-2 lê como gota, 4×3 com cantos comidos lê bola.
    const bulb = ['.lo.', 'wlos', 'loos', '.sd.'];
    for (let row = 0; row < bulb.length - low; row++) {
      for (let col = 0; col < 4; col++) {
        const letter = bulb[row]![side === 0 ? col : 3 - col]!;
        const rgb = ramped(p.bulb, letter);
        if (rgb === null) continue;
        cell.put(at(u0 + col), top + row, rgb, p.bulb.line);
      }
    }
  }
}

/** A CAUDA — atrás do corpo, à esquerda. O segundo desenho é o abano. */
const TAIL_ART: Record<number, readonly [Stamp, Stamp]> = {
  [TAIL.puff]: [
    ['.ll.', 'lwlo', 'lloo', '.os.'],
    ['.ll.', 'lwlo', 'lloo', '.os.'],
  ],
  [TAIL.cat]: [
    ['MM....', 'Mm....', 'lo....', 'lo....', '.lo...', '..loos', '...oss'],
    ['......', '.MM...', '.Mm...', '.lo...', '.lo...', '..loos', '...oss'],
  ],
  [TAIL.bushy]: [
    ['.WW....', 'WWWl...', 'WWllo..', 'lllloo.', '.llooo.', '.lloosd', '..oossd', '....sd.'],
    ['..WW...', '.WWWl..', '.WWllo.', '.lllloo', '.lloooo', '.lloosd', '..oossd', '....sd.'],
  ],
  [TAIL.leaf]: [
    ['.G.....', 'GGg....', 'GgGg...', '.GgGg..', '..gGn..', '....nn.', '.....nn'],
    ['..G....', '.GGg...', '.GgGg..', '.GgGg..', '..gGn..', '....nn.', '.....nn'],
  ],
  [TAIL.fin]: [
    ['Bb....', 'BBb...', '.BBb..', '..BBoo', '.BBb..', 'BBb...', 'Bb....'],
    ['......', 'BBb...', 'BBBb..', '..BBoo', 'BBBb..', 'BBb...', '......'],
  ],
};

function drawTail(cell: Cell, pose: Pose, p: Paint, frame: number): void {
  const pair = TAIL_ART[p.look.tail];
  if (!pair) return;
  const art = pair[frame % 2]!;
  const width = art[0]!.length;
  const small = p.stage === STAGE.baby;
  const right = pose.headX + (p.look.tail === TAIL.puff ? 0 : 1);
  const bottom = pose.headY + HEAD_H + (p.look.tail === TAIL.fin ? 5 : 3);
  for (let row = small ? 1 : 0; row < art.length; row++) {
    for (let col = 0; col < width; col++) {
      const letter = art[row]![col]!;
      if (letter === '.') continue;
      let rgb: number;
      let line = p.skin.line;
      if (letter === 'M' || letter === 'm') {
        rgb = letter === 'M' ? p.mark.base : p.mark.shade;
        line = p.mark.line;
      } else if (letter === 'W') rgb = p.belly;
      else if (letter === 'G' || letter === 'g' || letter === 'n') {
        rgb = letter === 'G' ? p.leaf.light : letter === 'g' ? p.leaf.base : p.leaf.shade;
        line = p.leaf.line;
      } else if (letter === 'B' || letter === 'b') {
        rgb = letter === 'B' ? p.bulb.base : p.bulb.shade;
        line = p.bulb.line;
      } else {
        const ramp = p.look.tail === TAIL.puff ? rampOf(p.belly) : p.skin;
        rgb = ramped(ramp, letter) ?? p.skin.base;
      }
      cell.put(right - width + 1 + col, bottom - art.length + 1 + row, rgb, line);
    }
  }
}

/** O QUE CRESCE NO ALTO DA CABEÇA, entre as orelhas. */
const CREST_ART: Record<number, Stamp> = {
  [CREST.tuft]: ['.l..', '.lo.', 'lloo', '.oos'],
  [CREST.sprout]: ['GG..Gg', '.Gg.g.', '..Gg..', '..gn..'],
  [CREST.flower]: ['.PP.', 'PYyP', 'PyyQ', '.PQ.', '.gn.'],
};

function drawCrest(cell: Cell, pose: Pose, p: Paint): void {
  const { headX: hx, headY: hy } = pose;
  const kind = p.look.crest;
  if (kind === CREST.none) return;

  if (kind === CREST.mane) {
    // A crina é uma moldura: pontas para cima na testa e franja nos lados.
    const spikes = [1, 2, 3, 2, 3, 3, 2, 3, 2, 1];
    for (let i = 0; i < spikes.length; i++) {
      const tall = p.stage === STAGE.baby ? 1 : spikes[i]!;
      for (let k = 0; k < tall; k++) {
        const rgb = k === tall - 1 ? p.hair.light : i > 6 ? p.hair.shade : p.hair.base;
        cell.put(hx + 1 + i, hy - 1 - k, rgb, p.hair.line);
      }
    }
    for (let v = 0; v <= HEAD_H; v++) {
      const out = v % 2 === 0 ? 2 : 1;
      for (let k = 1; k <= out; k++) {
        cell.put(hx - k, hy + v, k === out ? p.hair.light : p.hair.base, p.hair.line);
        cell.put(hx + HEAD_W - 1 + k, hy + v, k === out ? p.hair.base : p.hair.shade, p.hair.line);
      }
    }
    return;
  }

  const art = CREST_ART[kind];
  if (!art) return;
  const width = art[0]!.length;
  const x0 = hx + Math.floor((HEAD_W - width) / 2);
  const petal = p.bulb;
  for (let row = 0; row < art.length; row++) {
    for (let col = 0; col < width; col++) {
      const letter = art[row]![col]!;
      if (letter === '.') continue;
      const y = hy - art.length + row;
      if (letter === 'P' || letter === 'Q') {
        cell.put(x0 + col, y, letter === 'P' ? petal.light : petal.shade, petal.line);
      } else if (letter === 'Y' || letter === 'y') {
        cell.put(x0 + col, y, letter === 'Y' ? 0xffe27a : 0xf2b63c, petal.line);
      } else if (letter === 'G' || letter === 'g' || letter === 'n') {
        const rgb = letter === 'G' ? p.leaf.light : letter === 'g' ? p.leaf.base : p.leaf.shade;
        cell.put(x0 + col, y, rgb, p.leaf.line);
      } else {
        cell.put(x0 + col, y, ramped(p.hair, letter) ?? p.hair.base, p.hair.line);
      }
    }
  }
}

/** O pelo que sai da silhueta: fofo é ponta, lã é cacho. */
function drawCoat(cell: Cell, pose: Pose, p: Paint): void {
  const { headX: hx, headY: hy } = pose;
  const right = hx + HEAD_W - 1;
  if (p.look.coat === COAT.fluffy) {
    for (const [v, out] of [
      [2, 1],
      [4, 2],
      [5, 1],
    ] as const) {
      for (let k = 1; k <= out; k++) {
        cell.put(hx - k, hy + v, p.skin.light, p.skin.line);
        cell.put(right + k, hy + v, p.skin.shade, p.skin.line);
      }
    }
    cell.put(hx, hy, p.skin.light, p.skin.line);
    cell.put(right, hy, p.skin.base, p.skin.line);
  } else if (p.look.coat === COAT.woolly) {
    const wool = rampOf(p.belly);
    for (const v of [0, 1, 3, 4, 6]) {
      cell.put(hx - 1, hy + v, wool.light, wool.line);
      cell.put(right + 1, hy + v, wool.shade, wool.line);
      if (v === 1 || v === 4) {
        cell.put(hx - 2, hy + v, wool.light, wool.line);
        cell.put(right + 2, hy + v, wool.deep, wool.line);
      }
    }
    for (const u of [0, 1, 2, 4, 5, 6, 7, 9, 10, 11]) {
      cell.put(hx + u, hy - 1, wool.light, wool.line);
      if (u === 1 || u === 5 || u === 6 || u === 10)
        cell.put(hx + u, hy - 2, wool.shine, wool.line);
    }
    for (let u = 0; u < HEAD_W; u++)
      cell.put(hx + u, hy, u % 3 === 2 ? wool.shade : wool.base, wool.line);
  }
}

/** Manchas, em posições do rosto e do corpo. O que cai em olho é ignorado. */
function marked(p: Paint, u: number, v: number): boolean {
  switch (p.look.pattern) {
    case PATTERN.spots:
      // A mancha no olho é o que se reconhece de longe; as outras acompanham.
      return (
        (u >= 6 && u <= 10 && v <= 3) ||
        (u <= 1 && v >= 4 && v <= 5) ||
        (v >= 7 && (u + v) % 5 === 0)
      );
    case PATTERN.stripes:
      return (
        (v === 0 && (u === 3 || u === 5 || u === 6 || u === 8)) ||
        (v === 1 && (u === 5 || u === 6)) ||
        ((v === 2 || v === 4) && (u <= 1 || u >= 10)) ||
        (v >= 7 && (u + 12) % 2 === 0)
      );
    case PATTERN.mask:
      return v >= 1 && v <= 3;
    case PATTERN.freckles:
      return (
        (v === 0 && (u === 4 || u === 8)) ||
        (v === 4 && (u === 3 || u === 8)) ||
        (v === 5 && (u === 1 || u === 10)) ||
        (v === 1 && (u === 0 || u === 11)) ||
        (v >= 7 && u % 3 === 0)
      );
    default:
      return false;
  }
}

/** Volume do rosto: claro em cima e à esquerda, escuro na queixada direita. */
function headShade(u: number, v: number): 'w' | 'l' | 'o' | 's' | 'd' {
  if (v === 0) return u >= 2 && u <= 4 ? 'w' : u <= 8 ? 'l' : 'o';
  if (v === 6) return u >= 8 ? 'd' : 's';
  if (u >= 11) return v >= 3 ? 'd' : 's';
  if (u === 10) return v >= 2 ? 's' : 'o';
  if (u === 0) return v <= 4 ? 'l' : 'o';
  if (v === 5) return u >= 7 ? 's' : 'o';
  if (v === 1 && u <= 6) return 'l';
  return 'o';
}

function drawBody(cell: Cell, pose: Pose, p: Paint): void {
  const { parts, headX: hx, headY: hy } = pose;
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < CELL_W; x++) {
      const part = parts[y * CELL_W + x]!;
      if (part <= PART.thing || part === PART.shadow) continue;
      const u = x - hx;
      const v = y - hy;
      let rgb = p.skin.base;
      let line = p.skin.line;

      if (part === PART.head) {
        const step = headShade(u, v);
        const ramp = marked(p, u, v) ? p.mark : p.skin;
        rgb = ramped(ramp, step) ?? ramp.base;
        // O focinho mais claro é o que dá um "rosto" a um quadrado amarelo.
        if (!marked(p, u, v) && v >= 4 && v <= 5 && u >= 3 && u <= 8) {
          rgb = p.stage === STAGE.elder ? 0xf4f0ea : blend(rgb, p.belly, 0.55);
        }
        if (p.stage === STAGE.elder && v === 1 && ((u >= 1 && u <= 4) || (u >= 7 && u <= 10))) {
          rgb = 0xf4f0ea;
        }
      } else if (part === PART.arm) {
        const ramp = marked(p, u, v) ? p.mark : p.skin;
        rgb = u >= 10 ? ramp.shade : v > HEAD_H ? ramp.base : ramp.light;
      } else if (part === PART.leg) {
        const ramp = marked(p, u, v) ? p.mark : p.skin;
        rgb = u >= 6 ? ramp.deep : ramp.shade;
      } else if (part === PART.cloth || part === PART.button) {
        const row = v - HEAD_H;
        line = p.cloth.line;
        rgb =
          part === PART.button
            ? 0xfff6e2
            : row === 0
              ? u <= 3
                ? p.cloth.light
                : p.cloth.base
              : row === 2
                ? u >= 7
                  ? p.cloth.deep
                  : p.cloth.shade
                : u >= 9
                  ? p.cloth.shade
                  : u <= 2
                    ? p.cloth.light
                    : p.cloth.base;
      } else if (part === PART.shoe) {
        rgb = u % 2 === 0 ? p.shoe.light : p.shoe.shade;
        line = p.shoe.line;
      } else if (part === PART.white) {
        rgb = v === 1 ? EYE_SHADE : EYE_WHITE;
      } else if (part === PART.dark) {
        rgb = PUPIL;
        const left = parts[y * CELL_W + x - 1] === PART.white;
        const rightWhite = parts[y * CELL_W + x + 1] === PART.white;
        const above = y > 0 && parts[(y - 1) * CELL_W + x] === PART.dark;
        // A cor do olho aparece na base da pupila — só quando ele está aberto.
        if (above && v === 3 && (left || rightWhite)) rgb = p.iris;
      } else if (part === PART.lid) {
        rgb = v === 1 ? p.skin.deep : p.skin.shade;
      } else if (part === PART.mouth) {
        rgb = MOUTH;
      } else if (part === PART.tongue) {
        rgb = TONGUE;
      } else if (part === PART.blush) {
        rgb = blend(BLUSH, p.skin.base, 0.18);
      }
      cell.put(x, y, rgb, line);
    }
  }
}

/** Contorna o que já está pintado, por fora, e devolve a tela contornada. */
function outline(cell: Cell): void {
  const edge: [number, number][] = [];
  for (let y = 0; y < CELL_OUT_H; y++) {
    for (let x = 0; x < CELL_OUT_W; x++) {
      const i = y * CELL_OUT_W + x;
      if (cell.rgb[i]! >= 0) continue;
      // Ordem de quem empresta a cor: de baixo primeiro. O contorno de cima da
      // cabeça é da cabeça, não da bolinha da antena ao lado.
      const from =
        (y + 1 < CELL_OUT_H && cell.rgb[i + CELL_OUT_W]! >= 0 && cell.line[i + CELL_OUT_W]!) ||
        (y > 0 && cell.rgb[i - CELL_OUT_W]! >= 0 && cell.line[i - CELL_OUT_W]!) ||
        (x > 0 && cell.rgb[i - 1]! >= 0 && cell.line[i - 1]!) ||
        (x + 1 < CELL_OUT_W && cell.rgb[i + 1]! >= 0 && cell.line[i + 1]!) ||
        0;
      if (from) edge.push([i, from]);
    }
  }
  for (const [i, rgb] of edge) {
    cell.rgb[i] = rgb;
    cell.line[i] = rgb;
  }
}

/** Pinta um quadro em `out`, na posição `column`. */
export function paintFrame(
  out: Raster,
  column: number,
  strip: Raster,
  frame: number,
  pose: Pose | null,
  look: Look,
  stage: number = STAGE.adult,
  cut: number = CELL_W,
): void {
  const originX = column * CELL_OUT_W;
  const blit = (x: number, y: number, rgb: number, alpha: number): void => {
    if (x < 0 || y < 0 || x >= CELL_OUT_W || y >= CELL_OUT_H) return;
    const i = (y * out.width + originX + x) * 4;
    out.data[i] = (rgb >> 16) & 255;
    out.data[i + 1] = (rgb >> 8) & 255;
    out.data[i + 2] = rgb & 255;
    out.data[i + 3] = alpha;
  };

  const source = (x: number, y: number, keep: boolean): void => {
    const i = (y * strip.width + frame * (CELL_W + CELL_GAP) + x) * 4;
    const alpha = strip.data[i + 3] ?? 0;
    if (alpha === 0 || !keep) return;
    const rgb = (strip.data[i]! << 16) | (strip.data[i + 1]! << 8) | strip.data[i + 2]!;
    blit(x + PAD_X, y + PAD_TOP, rgb, alpha);
  };

  if (!pose) {
    // Sem rosto não há o que repintar: o quadro entra como foi desenhado.
    for (let y = 0; y < CELL_H; y++) for (let x = 0; x < CELL_W; x++) source(x, y, true);
    return;
  }

  // A sombra da tira fica de fora: quem põe o corpo no chão é a camada de
  // sombras do jardim, que sabe a que altura ele está. Duas seriam uma a mais —
  // e, no colo, a da tira subiria junto com ela.

  const p = paintOf(look, stage);
  const behind = new Cell();
  drawTail(behind, pose, p, frame);
  outline(behind);

  const body = new Cell();
  drawCrest(body, pose, p);
  drawEars(body, pose, p);
  drawBody(body, pose, p);
  drawCoat(body, pose, p);
  outline(body);

  for (const layer of [behind, body]) {
    for (let i = 0; i < layer.rgb.length; i++) {
      const rgb = layer.rgb[i]!;
      if (rgb >= 0) blit(i % CELL_OUT_W, Math.floor(i / CELL_OUT_W), rgb, 255);
    }
  }

  // Por último o que não é ela, do jeito que foi desenhado: a bola na mão, o
  // coração, o “z” do sono. Na tira eles já estavam na frente do corpo.
  for (let y = 0; y < CELL_H; y++) {
    // Depois do corte mora um objeto que JÁ existe no jardim (ver `bodyCut`).
    for (let x = 0; x < cut; x++) source(x, y, pose.parts[y * CELL_W + x] === PART.thing);
  }
}

/** A tira inteira, para uma aparência. */
export function paintStrip(
  strip: Raster,
  poses: readonly (Pose | null)[],
  look: Look,
  stage: number = STAGE.adult,
  cut: number = CELL_W,
): Raster {
  const width = CELL_OUT_W * poses.length;
  const out: Raster = {
    width,
    height: CELL_OUT_H,
    data: new Uint8ClampedArray(width * CELL_OUT_H * 4),
  };
  poses.forEach((pose, i) => paintFrame(out, i, strip, i, pose, look, stage, cut));
  return out;
}
