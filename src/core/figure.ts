import { blend } from './color';
import { ANCESTRAL_LOOK, COAT, CREST, EARS, PATTERN, RARE, TAIL, type Look } from './look';
import { FACES, type FaceId } from './faces';

/**
 * A FIGURA — o bichinho, pixel por pixel.
 *
 * O desenho é o da folha original: doze pixels de cabeça, cor chapada, olho
 * branco de três por três, nenhum contorno e nenhum sombreado. É esse o charme
 * dele, e nada aqui tenta "melhorar" isso. O que o genoma muda é a COR de cada
 * parte e o que cresce em volta — orelha, cauda, crista —, sempre com a mesma
 * tinta chapada. O que a emoção muda é a cara, e só ela (ver `faces.ts`).
 *
 * Mora no kernel porque dois lugares que não se conhecem desenham a mesma
 * criatura: o jardim, por cima das 223 animações, e o retrato da ficha. Se cada
 * um tivesse o próprio desenho, a do retrato seria outra.
 */

export const HEAD_W = 12;
export const HEAD_H = 7;

/** O que cada pixel do corpo É. */
export const PART = {
  none: 0,
  /** Tudo o que não é ela: a bola, a mão, o coração, o balão, o “z”. */
  thing: 1,
  head: 2,
  arm: 3,
  leg: 4,
  cloth: 5,
  button: 6,
  shoe: 7,
  white: 8,
  dark: 9,
  mouth: 10,
  blush: 11,
  shadow: 12,
  tongue: 13,
  /** A haste, o brilho e a bolinha da antena, como a folha as desenhou. */
  stem: 14,
  glint: 15,
  bulb: 16,
} as const;

/** Como as orelhas estão: de pé, um pouco abertas, escancaradas ou murchas. */
export const TILT = { up: 0, open: 1, wide: 2, low: 3 } as const;

/** As três idades do corpo. */
export const STAGE = { baby: 0, adult: 1, elder: 2 } as const;

/** Uma pose: as partes numa grade, e onde o rosto está dentro dela. */
export interface Stance {
  parts: Uint8Array;
  width: number;
  height: number;
  headX: number;
  headY: number;
  tilt: number;
}

export type Put = (x: number, y: number, rgb: number) => void;

const DARK = 0x241a12;
const WHITE = 0xffffff;
const SHOE = 0x2a3a6a;
const BLUSH = 0xe07aa0;
const TONGUE = 0xe05a5e;
const TEAR = 0x7fd4f2;
const LOVE = 0xe8415c;
const QUEASY = 0x8fbf4a;
const BONE = 0xfff1cf;
const LEAF = 0x57a03c;
const LEAF_LIGHT = 0x8fd05a;
const POLLEN = 0xffd23f;
const OLD = 0xe9e4dc;

interface Inks {
  skin: number;
  inner: number;
  mark: number;
  cloth: number;
  bulb: number;
  wool: number;
  pupil: number;
  /** A outra metade de quem é duas. */
  other: number;
}

function inksOf(look: Look, stage: number): Inks {
  const old = stage === STAGE.elder;
  const skin = old ? blend(look.body, OLD, 0.4) : look.body;
  return {
    skin,
    inner: blend(skin, BLUSH, 0.75),
    mark: old ? blend(look.mark, OLD, 0.4) : look.mark,
    cloth: look.cloth,
    bulb: look.bulb,
    wool: blend(skin, WHITE, 0.72),
    other: blend(look.mark, look.bulb, 0.55),
    pupil: look.iris === ANCESTRAL_LOOK.iris ? DARK : blend(DARK, look.iris, 0.4),
  };
}

/** Um desenho pequeno escrito em letras; ponto é vazio. */
type Stamp = readonly string[];

/** `o` corpo, `i` avesso, `m` mancha, `w` lã, `B` osso, `u` bolinha, folhas, flor. */
function inkOf(letter: string, p: Inks): number {
  switch (letter) {
    case 'i':
      return p.inner;
    case 'm':
      return p.mark;
    case 'w':
      return p.wool;
    case 'B':
      return BONE;
    case 'u':
      return p.bulb;
    case 'W':
      return WHITE;
    case 'G':
      return LEAF_LIGHT;
    case 'g':
      return LEAF;
    case 'Y':
      return POLLEN;
    default:
      return p.skin;
  }
}

// --- AS ORELHAS ----------------------------------------------------------------

/**
 * Uma de cada: a da esquerda; a outra é o espelho.
 *
 * `x` é a coluna onde o desenho começa, contada do canto do rosto, e `foot` a
 * linha em que ele encosta (-1 é logo acima da testa). `give` é o quanto ela
 * acompanha a inclinação: 0 é osso, 1 é mola.
 */
interface EarArt {
  x: number;
  foot: number;
  art: Stamp;
  give: number;
}

const EAR_ART: Record<number, readonly EarArt[]> = {
  [EARS.round]: [{ x: 0, foot: 0, give: 0.5, art: ['.oo.', 'oiio', 'oiio', 'oooo'] }],
  [EARS.bunny]: [{ x: 1, foot: -1, give: 1, art: ['ooo', 'oio', 'oio', 'oio', 'oio', 'oio'] }],
  [EARS.fennec]: [
    { x: -2, foot: 0, give: 0.45, art: ['o....', 'oo...', 'oio..', 'oiio.', 'oiiio', '.oooo'] },
  ],
  [EARS.floppy]: [
    { x: -2, foot: 5, give: 0.3, art: ['..mm', '.mmm', 'mmm.', 'mm..', 'mm..', 'mm..'] },
  ],
  [EARS.horns]: [
    { x: 0, foot: -1, give: 0, art: ['B..', 'BB.', '.BB'] },
    { x: -2, foot: 2, give: 0.6, art: ['oo', '.i'] },
  ],
  [EARS.antlers]: [
    { x: -2, foot: -1, give: 0, art: ['B..B..', 'B..B..', 'BB.B.B', '.BBBBB', '...BB.', '...BB.'] },
    { x: -2, foot: 2, give: 0.6, art: ['oo', '.i'] },
  ],
};

/** Filhote ainda não tem chifre: tem dois botõezinhos onde ele vai nascer. */
const BUDS: readonly EarArt[] = [
  { x: 2, foot: -1, give: 0, art: ['BB'] },
  { x: -2, foot: 2, give: 0.6, art: ['oo', '.i'] },
];

const LEAN: readonly number[] = [0, 0.34, 0.8, 0.12];

function drawEars(put: Put, at: Stance, tilt: number, look: Look, stage: number, p: Inks): void {
  if (look.ears === EARS.antennae) {
    drawAntennae(put, at, tilt, p);
    return;
  }
  const horned = look.ears === EARS.horns || look.ears === EARS.antlers;
  const list = horned && stage === STAGE.baby ? BUDS : (EAR_ART[look.ears] ?? []);
  for (const ear of list) {
    let art = ear.art;
    // Orelha alta de filhote é mais curta, e murcha quando ela se encolhe.
    const drop = (stage === STAGE.baby && art.length > 5 ? 2 : 0) + (tilt === TILT.low ? 1 : 0);
    if (drop > 0 && art.length - drop >= 2 && ear.foot < 3) {
      art = [art[0]!, ...art.slice(1 + drop)];
    }
    const lean = (tilt === TILT.low ? 0.7 : (LEAN[tilt] ?? 0)) * ear.give;
    for (let row = 0; row < art.length; row++) {
      const height = art.length - 1 - row;
      const slide = Math.round(height * lean);
      const y = at.headY + ear.foot - height + (ear.foot < 3 && slide > 1 ? slide - 1 : 0);
      const line = art[row]!;
      for (let col = 0; col < line.length; col++) {
        const letter = line[col]!;
        if (letter === '.') continue;
        const u = ear.x + col - slide;
        const ink = inkOf(letter, p);
        put(at.headX + u, y, ink);
        put(at.headX + HEAD_W - 1 - u, y, ink);
      }
    }
  }
}

/**
 * As antenas do primeiro de todos.
 *
 * Onde a folha as desenhou, elas ficam — o balanço de cada quadro é dela. Só
 * murchas, na tristeza e no medo, é que são postas aqui: caídas para os lados.
 */
function drawAntennae(put: Put, at: Stance, tilt: number, p: Inks): void {
  if (tilt === TILT.low && at.tilt !== TILT.low) {
    for (const side of [0, 1]) {
      const x = (u: number): number => at.headX + (side === 0 ? u : HEAD_W - 1 - u);
      const y = at.headY;
      for (const u of [2, 3]) put(x(u), y - 1, p.skin);
      for (const u of [0, 1, 2]) put(x(u), y - 2, p.skin);
      for (const v of [-2, -1]) {
        put(x(-3), y + v, WHITE);
        put(x(-2), y + v, p.bulb);
        put(x(-1), y + v, p.bulb);
        put(x(0), y + v, WHITE);
      }
    }
    return;
  }
  for (let i = 0; i < at.parts.length; i++) {
    const part = at.parts[i]!;
    if (part < PART.stem) continue;
    const ink = part === PART.stem ? p.skin : part === PART.bulb ? p.bulb : WHITE;
    put(i % at.width, Math.floor(i / at.width), ink);
  }
}

// --- A CAUDA -------------------------------------------------------------------

/** Atrás do corpo, à esquerda. O segundo desenho é o abano. */
const TAIL_ART: Record<number, readonly [Stamp, Stamp]> = {
  [TAIL.puff]: [
    ['.ww.', 'wwww', 'wwww', '.ww.'],
    ['.ww.', 'wwww', 'wwww', '.ww.'],
  ],
  [TAIL.cat]: [
    ['mm....', 'mm....', 'oo....', 'oo....', '.oo...', '..oooo'],
    ['......', '.mm...', '.mm...', '.oo...', '.oo...', '..oooo'],
  ],
  [TAIL.bushy]: [
    ['.ww....', 'wwww...', 'wwooo..', 'ooooo..', '.ooooo.', '..ooooo', '....ooo'],
    ['..ww...', '.wwww..', '.wwooo.', '.ooooo.', '.oooooo', '..ooooo', '....ooo'],
  ],
  [TAIL.leaf]: [
    ['.G.....', 'GGg....', 'GgGg...', '.GgGg..', '..gGg..', '....gg.', '.....gg'],
    ['..G....', '.GGg...', '.GgGg..', '.GgGg..', '..gGg..', '....gg.', '.....gg'],
  ],
  [TAIL.fin]: [
    ['uu....', 'uuu...', '.uuu..', '..uuoo', '.uuu..', 'uuu...', 'uu....'],
    ['......', 'uuu...', 'uuuu..', '..uuoo', 'uuuu..', 'uuu...', '......'],
  ],
};

function drawTail(put: Put, at: Stance, look: Look, stage: number, frame: number, p: Inks): void {
  const pair = TAIL_ART[look.tail];
  if (!pair) return;
  const art = pair[frame % 2]!;
  const width = art[0]!.length;
  const right = at.headX + (look.tail === TAIL.puff ? 0 : 1);
  const bottom = at.headY + HEAD_H + (look.tail === TAIL.fin ? 5 : 3);
  for (let row = stage === STAGE.baby ? 1 : 0; row < art.length; row++) {
    for (let col = 0; col < width; col++) {
      const letter = art[row]![col]!;
      if (letter === '.') continue;
      put(right - width + 1 + col, bottom - art.length + 1 + row, inkOf(letter, p));
    }
  }
}

// --- O ALTO DA CABEÇA E A PELAGEM ----------------------------------------------

const CREST_ART: Record<number, Stamp> = {
  [CREST.tuft]: ['.m..', '.mm.', 'mmmm'],
  [CREST.sprout]: ['GG..GG', '.Gg.g.', '..gg..', '..gg..'],
  [CREST.flower]: ['.uu.', 'uYYu', 'uYYu', '.uu.', '.gg.'],
};

const MANE = [1, 2, 3, 2, 3, 3, 2, 3, 2, 1];

function drawCrest(put: Put, at: Stance, look: Look, stage: number, p: Inks): void {
  const { headX: hx, headY: hy } = at;
  if (look.crest === CREST.mane) {
    // A crina é uma moldura: pontas para cima na testa e franja nos lados.
    MANE.forEach((spike, i) => {
      for (let k = 0; k < (stage === STAGE.baby ? 1 : spike); k++)
        put(hx + 1 + i, hy - 1 - k, p.mark);
    });
    for (let v = 0; v <= HEAD_H; v++) {
      for (let k = 1; k <= (v % 2 === 0 ? 2 : 1); k++) {
        put(hx - k, hy + v, p.mark);
        put(hx + HEAD_W - 1 + k, hy + v, p.mark);
      }
    }
    return;
  }
  const art = CREST_ART[look.crest];
  if (!art) return;
  const x0 = hx + Math.floor((HEAD_W - art[0]!.length) / 2);
  art.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== '.') put(x0 + col, hy - art.length + row, inkOf(line[col]!, p));
    }
  });
}

/** O pelo que sai da silhueta: fofo é ponta, lã é cacho. */
function drawCoat(put: Put, at: Stance, look: Look, p: Inks): void {
  const { headX: hx, headY: hy } = at;
  const right = hx + HEAD_W - 1;
  if (look.coat === COAT.fluffy) {
    for (const [v, out] of [
      [1, 1],
      [3, 2],
      [4, 1],
      [6, 1],
    ] as const) {
      for (let k = 1; k <= out; k++) {
        put(hx - k, hy + v, p.skin);
        put(right + k, hy + v, p.skin);
      }
    }
  } else if (look.coat === COAT.sleek) {
    // Pele lisa brilha: é o único jeito de mostrar o que NÃO está lá.
    const shine = blend(p.skin, WHITE, 0.6);
    for (const [u, v] of [
      [1, 0],
      [2, 0],
      [0, 1],
      [0, 2],
    ] as const) {
      put(hx + u, hy + v, shine);
    }
    put(right - 1, hy + 5, shine);
  } else if (look.coat === COAT.woolly) {
    for (const v of [0, 1, 3, 4, 6]) {
      const out = v === 1 || v === 4 ? 2 : 1;
      for (let k = 1; k <= out; k++) {
        put(hx - k, hy + v, p.wool);
        put(right + k, hy + v, p.wool);
      }
    }
    for (let u = 0; u < HEAD_W; u++) {
      put(hx + u, hy, p.wool);
      if (u % 5 !== 3) put(hx + u, hy - 1, p.wool);
      if (u % 5 === 1) put(hx + u, hy - 2, p.wool);
    }
  }
}

/** As manchas ficam na beira do rosto e no corpo: o meio da cara é da emoção. */
function marked(look: Look, u: number, v: number): boolean {
  switch (look.pattern) {
    case PATTERN.spots:
      return (u >= 9 && v <= 1) || (u >= 10 && v === 2) || (u <= 1 && v >= 5) || v >= HEAD_H + 3;
    case PATTERN.stripes:
      return (
        (v === 0 && (u === 3 || u === 5 || u === 6 || u === 8)) ||
        ((v === 2 || v === 4) && (u <= 1 || u >= 10)) ||
        v === HEAD_H + 3
      );
    case PATTERN.mask:
      return v >= 1 && v <= 3 && u >= 1 && u <= 10;
    case PATTERN.freckles:
      return (
        (v === 0 && (u === 2 || u === 9)) ||
        (v === 5 && (u === 1 || u === 10)) ||
        (v === 3 && (u === 0 || u === 11)) ||
        (v === 6 && (u === 2 || u === 9))
      );
    default:
      return false;
  }
}

// --- AS RARAS -------------------------------------------------------------------

const RAINBOW = [0xe8555f, 0xf2913d, 0xf5d04a, 0x74bf57, 0x4aa8dc, 0x5a6fd0, 0x9a62c8];
/** Onde ficam as estrelas: na beira do rosto e no corpo, nunca em cima dos olhos. */
const STARS = [
  [1, 0],
  [6, 0],
  [10, 1],
  [0, 3],
  [5, 2],
  [11, 4],
  [1, 6],
  [9, 6],
  [6, 4],
] as const;
/** Por onde a brasa aparece, como rachadura em carvão. */
const CRACKS = [
  [2, 0],
  [3, 0],
  [8, 0],
  [0, 2],
  [11, 2],
  [0, 3],
  [11, 1],
  [1, 5],
  [10, 6],
  [2, 6],
  [9, 6],
  [5, 0],
] as const;

const has = (spots: ReadonlyArray<readonly [number, number]>, u: number, v: number): boolean =>
  spots.some((spot) => spot[0] === u && spot[1] === v);

/**
 * A cor da pele num ponto. Cor chapada, como em todo mundo: o que a raridade muda
 * é ONDE cada cor fica, e não como se pinta.
 */
function skinAt(look: Look, u: number, v: number, frame: number, p: Inks): number {
  switch (look.rare) {
    case RARE.rainbow:
      return RAINBOW[Math.max(0, Math.min(RAINBOW.length - 1, v))]!;
    case RARE.chimera:
      return u >= HEAD_W / 2 ? p.other : marked(look, u, v) ? p.mark : p.skin;
    case RARE.starry:
      // Duas a duas elas piscam, com o quadro da animação.
      if (has(STARS, u, v)) return (u + v + frame) % 3 === 0 ? p.bulb : WHITE;
      return p.skin;
    case RARE.ember:
      return has(CRACKS, u, v) ? ((u + frame) % 2 === 0 ? p.mark : p.bulb) : p.skin;
    case RARE.crystal:
      // Facetas: a luz entra em diagonal.
      return (u + v * 2) % 7 < 2 ? WHITE : (u + v * 2) % 7 === 4 ? p.mark : p.skin;
    case RARE.golden:
      return (u === 1 + (frame % 2) && v === 0) || (u === 10 && v === 1 + (frame % 2))
        ? WHITE
        : // Uma faixa de luz atravessada, como em metal polido.
          (u + v + 2) % 9 < 2
          ? p.mark
          : p.skin;
    default:
      return marked(look, u, v) ? p.mark : p.skin;
  }
}

// --- A CARA --------------------------------------------------------------------

export interface Glance {
  /** −1 esquerda, 0 em frente (vesguinho, como sempre), 1 direita. */
  x: number;
  /** −1 cima, 0, 1 baixo. */
  y: number;
}

/** Vira os olhos ABERTOS para um lado. Olho espremido não olha para lugar nenhum. */
function glanceAt(rows: Stamp, glance: Glance): Stamp {
  if (glance.x === 0 && glance.y === 0) return rows;
  return rows.map((line, v) => {
    if (v < 1 || v > 3) return line;
    const left = line.slice(2, 5);
    const right = line.slice(7, 10);
    if (left !== 'WWK' || right !== 'KWW') return line;
    // Olhando para cima, a pupila larga a linha de baixo; e vice-versa.
    if ((glance.y < 0 && v === 3) || (glance.y > 0 && v === 1)) return '..WWW..WWW..';
    const eye = glance.x < 0 ? 'KWW' : glance.x > 0 ? 'WWK' : null;
    return eye ? `..${eye}..${eye}..` : line;
  });
}

const FACE_PARTS: ReadonlySet<number> = new Set([
  PART.head,
  PART.white,
  PART.dark,
  PART.mouth,
  PART.blush,
  PART.tongue,
]);

export interface FigureOptions {
  look: Look;
  stage: number;
  /** Qual quadro da animação é — a cauda e a boca alternam com ele. */
  frame: number;
  /** A cara a vestir. `null` deixa a que a pose já traz. */
  face: FaceId | null;
  /** Só os olhos: a boca está ocupada, mastigando ou falando. */
  eyesOnly?: boolean;
  glance?: Glance;
  /** Olhos fechados por um instante. */
  blink?: boolean;
}

const BLINK: Stamp = ['..KKK..KKK..'];
const LOOK_AHEAD: Glance = { x: 0, y: 0 };

/** Desenha a criatura inteira numa pose. Nada sai fora do que `put` aceitar. */
export function drawFigure(put: Put, at: Stance, options: FigureOptions): void {
  const { look, stage, frame } = options;
  const p = inksOf(look, stage);
  const face = options.face === null ? null : FACES[options.face];
  const tilt = face?.droop && at.tilt !== TILT.wide ? TILT.low : at.tilt;

  drawTail(put, at, look, stage, frame, p);
  drawCrest(put, at, look, stage, p);
  if (look.ears !== EARS.floppy) drawEars(put, at, tilt, look, stage, p);

  for (let i = 0; i < at.parts.length; i++) {
    const part = at.parts[i]!;
    if (part <= PART.thing || part === PART.shadow || part >= PART.stem) continue;
    const x = i % at.width;
    const y = Math.floor(i / at.width);
    const v = y - at.headY;
    const skin = skinAt(look, x - at.headX, v, frame, p);
    put(x, y, inkOfPart(part, v, skin, p, face !== null && !options.eyesOnly));
  }
  drawCoat(put, at, look, p);
  // Orelha caída passa por cima da bochecha; as outras saem de trás dela.
  if (look.ears === EARS.floppy) drawEars(put, at, tilt, look, stage, p);

  if (!face) return;
  const drawn = face.frames[frame % face.frames.length]!;
  const rows = glanceAt(drawn, options.glance ?? LOOK_AHEAD);
  const last = options.eyesOnly ? 4 : HEAD_H - 1;
  const shut = options.blink === true && drawn[2]!.includes('W');
  for (let v = 0; v <= last; v++) {
    const line = shut && v >= 1 && v <= 3 ? (v === 2 ? BLINK[0]! : '............') : rows[v]!;
    for (let u = 0; u < HEAD_W; u++) {
      const x = at.headX + u;
      const y = at.headY + v;
      if (x < 0 || y < 0 || x >= at.width || y >= at.height) continue;
      // A mão na frente dos olhos, a lágrima, a maçã: isso fica por cima.
      if (!FACE_PARTS.has(at.parts[y * at.width + x]!)) continue;
      const letter = line[u]!;
      if (letter === '.') {
        const covered = v === 0 && look.coat === COAT.woolly;
        const eared = look.ears === EARS.floppy && u !== 2 && (u < 2 || u > 9);
        if (!covered && !eared && at.parts[y * at.width + x] !== PART.head) {
          put(x, y, skinAt(look, u, v, frame, p));
        }
      } else put(x, y, faceInk(letter, p));
    }
  }
}

function inkOfPart(part: number, v: number, skin: number, p: Inks, redrawn: boolean): number {
  switch (part) {
    case PART.cloth:
      return p.cloth;
    case PART.button:
    case PART.white:
      return WHITE;
    case PART.shoe:
      return SHOE;
    case PART.dark:
      return p.pupil;
    case PART.mouth:
      // Uma gargalhada invade o macacão. Trocada a boca, o pano volta.
      return redrawn && v >= HEAD_H ? p.cloth : DARK;
    case PART.tongue:
      return redrawn && v >= HEAD_H ? p.cloth : TONGUE;
    case PART.blush:
      return BLUSH;
    default:
      return skin;
  }
}

function faceInk(letter: string, p: Inks): number {
  switch (letter) {
    case 'W':
      return WHITE;
    case 'b':
      return BLUSH;
    case 't':
      return TONGUE;
    case 'c':
      return TEAR;
    case 'r':
      return LOVE;
    case 'g':
      return QUEASY;
    case 'M':
      return DARK;
    default:
      return p.pupil;
  }
}

// --- PARADA --------------------------------------------------------------------

/** O primeiro quadro do ócio, letra por letra: é com ele que o retrato posa. */
const STANDING = [
  '.WuuW..WuuW.',
  '.WuuW..WuuW.',
  '..aa....aa..',
  '..aa....aa..',
  '.oooooooooo.',
  'ooWWKooKWWoo',
  'ooWWKooKWWoo',
  'ooWWKooKWWoo',
  'oobooooooboo',
  'ooooMooMoooo',
  '.ooooMMoooo.',
  'ooccccccccoo',
  '.ccBccccBcc.',
  '.cccccccccc.',
  '..ll....ll..',
  '..ss....ss..',
];
const STANDING_PART: Record<string, number> = {
  W: PART.white,
  u: PART.bulb,
  a: PART.stem,
  o: PART.head,
  K: PART.dark,
  b: PART.blush,
  M: PART.mouth,
  c: PART.cloth,
  B: PART.button,
  l: PART.leg,
  s: PART.shoe,
};

export const STANDING_STANCE: Stance = (() => {
  const parts = new Uint8Array(HEAD_W * STANDING.length);
  STANDING.forEach((line, y) => {
    for (let x = 0; x < HEAD_W; x++) {
      const part = STANDING_PART[line[x]!] ?? PART.none;
      parts[y * HEAD_W + x] = part === PART.white && y < 2 ? PART.glint : part;
    }
  });
  return { parts, width: HEAD_W, height: STANDING.length, headX: 0, headY: 4, tilt: TILT.up };
})();
