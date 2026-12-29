import { BUSH, ROCK, TREE, blend, createRng, rampOf, type Ramp, type Rng } from '@core';
import type { Raster } from '../creature/pose';

/**
 * A FLORA DOS BIOMAS.
 *
 * A folha desenhada à mão tem carvalho, moita, pedra e cogumelo — é o campo. O
 * que falta é o resto do mundo: pinheiro, cacto, palmeira, chorão, bétula e a
 * cerejeira do meio. São desenhados aqui pixel a pixel, na mesma densidade da
 * folha e com a mesma receita que a faz parecer pintada: copa em bolotas, cada
 * uma com a sua luz vindo da esquerda de cima, contorno do próprio matiz em vez
 * de preto, e folhas soltas na borda para a silhueta não ser um círculo.
 *
 * Uma planta é uma função de `lean`: o quanto o vento a empurra naquele quadro.
 * O tronco não recebe nada, a ponta recebe tudo. São seis quadros DESENHADOS, e
 * não um sprite girando.
 */
export const WIND_FRAMES = 6;
/** Pixels de mundo por pixel da folha, para os dois traços terem o mesmo grão. */
export const FLORA_PIXEL = 2;

const TRUNK: Ramp = rampOf(0x7a5230);
const PALE_BARK: Ramp = rampOf(0xe4dfd2);
const DEAD_BARK: Ramp = rampOf(0x8d8178);
const SNOW: Ramp = rampOf(0xe9f2fb);

export class Canvas implements Raster {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
  set(x: number, y: number, rgb: number, alpha = 255): void {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) return;
    const i = (py * this.width + px) * 4;
    this.data[i] = (rgb >> 16) & 255;
    this.data[i + 1] = (rgb >> 8) & 255;
    this.data[i + 2] = rgb & 255;
    this.data[i + 3] = alpha;
  }
  filled(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    return this.data[(y * this.width + x) * 4 + 3]! > 0;
  }
  /** Contorno por dentro: escurece quem tem vazio embaixo ou à direita. */
  outline(rgb: number, strength = 0.7): void {
    const marks: number[] = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!this.filled(x, y)) continue;
        if (!this.filled(x, y + 1) || !this.filled(x + 1, y)) marks.push(y * this.width + x);
      }
    }
    for (const m of marks) {
      const i = m * 4;
      const here = (this.data[i]! << 16) | (this.data[i + 1]! << 8) | this.data[i + 2]!;
      this.set(m % this.width, Math.floor(m / this.width), blend(here, rgb, strength));
    }
  }
}

/** Uma bolota de copa: volume, luz de cima à esquerda, folhas soltas na borda. */
function clump(
  c: Canvas,
  rng: Rng,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  ramp: Ramp,
  ragged = 0.16,
): void {
  for (let y = -ry - 2; y <= ry + 2; y++) {
    for (let x = -rx - 2; x <= rx + 2; x++) {
      const d = Math.hypot(x / rx, y / ry);
      const noise = rng.next();
      if (d > 1 + (noise - 0.5) * ragged * 2) continue;
      const light = (-x / rx) * 0.45 + (-y / ry) * 0.75 + (noise - 0.5) * 0.62;
      const rgb =
        light > 0.78
          ? ramp.shine
          : light > 0.36
            ? ramp.light
            : light > -0.22
              ? ramp.base
              : light > -0.66
                ? ramp.shade
                : ramp.deep;
      c.set(cx + x, cy + y, rgb);
    }
  }
}

/** Tronco que alarga em raiz. */
function trunk(
  c: Canvas,
  rng: Rng,
  cx: number,
  top: number,
  foot: number,
  wide: number,
  ramp: Ramp,
  flare = 3,
): void {
  for (let y = top; y <= foot; y++) {
    const t = (y - top) / Math.max(1, foot - top);
    const half = wide / 2 + Math.pow(t, 4) * flare;
    for (let x = -Math.ceil(half); x <= Math.ceil(half); x++) {
      if (Math.abs(x) > half + 0.3) continue;
      const side = x / Math.max(1, half);
      const grain = rng.next();
      c.set(
        cx + x,
        y,
        side < -0.35
          ? grain < 0.25
            ? ramp.base
            : ramp.light
          : side > 0.62
            ? ramp.deep
            : grain < 0.3
              ? ramp.shade
              : ramp.base,
      );
    }
  }
}

type Painter = (lean: number) => Canvas;

/** Sorteio idêntico em todos os quadros: só o vento muda, a planta é a mesma. */
const seeded = (seed: number, draw: (rng: Rng, lean: number) => Canvas): Painter => {
  return (lean) => draw(createRng(seed), lean);
};

function pine(snow: boolean): Painter {
  const leaf = rampOf(snow ? 0x3f7a6c : 0x2f7046);
  return seeded(0x91e, (rng, lean) => {
    const c = new Canvas(44, 76);
    const cx = 22;
    trunk(c, rng, cx, 58, 73, 4, TRUNK, 2.5);
    const TIERS = 6;
    for (let tier = 0; tier < TIERS; tier++) {
      // De baixo para cima: a saia de cima cobre a de baixo.
      const t = 1 - tier / (TIERS - 1);
      const base = 63 - tier * 9.4;
      const half = 4 + t * 14;
      const tall = 11 + t * 4;
      const push = lean * (1 - t) * 2.6;
      for (let y = 0; y < tall; y++) {
        const w = (half * (y + 1)) / tall;
        for (let x = -Math.ceil(w); x <= Math.ceil(w); x++) {
          const n = rng.next();
          if (Math.abs(x) > w + (n - 0.6) * 2.2) continue;
          // Ponta de galho: a barra de baixo é serrilhada.
          if (y > tall - 3 && (x + tier) % 3 === 0 && n > 0.25) continue;
          const light = (-x / (w + 1)) * 0.6 + (1 - y / tall) * 0.5 + (n - 0.5) * 0.6 - 0.05;
          let rgb =
            light > 0.6
              ? leaf.light
              : light > 0.12
                ? leaf.base
                : light > -0.34
                  ? leaf.shade
                  : leaf.deep;
          if (snow && y < tall * 0.62 - Math.abs(x) * 0.1 + n * 3 && y < tall - 4) {
            rgb = x > w * 0.35 ? SNOW.shade : n < 0.22 ? SNOW.shade : SNOW.shine;
          }
          c.set(cx + x + push, base - tall + y, rgb);
        }
      }
    }
    c.outline(leaf.line, 0.55);
    return c;
  });
}

function birch(): Painter {
  const leaf = rampOf(0xa9c94a);
  return seeded(0xb12c, (rng, lean) => {
    const c = new Canvas(46, 74);
    trunk(c, rng, 23, 30, 71, 4, PALE_BARK, 2);
    for (let i = 0; i < 9; i++) {
      const y = 36 + rng.int(33);
      const x = 21 + rng.int(3);
      c.set(x, y, 0x4c4650);
      c.set(x + 1, y, 0x4c4650);
    }
    for (const [x, y, r] of [
      [14, 32, 8],
      [32, 30, 8],
      [23, 36, 9],
      [18, 20, 9],
      [29, 19, 8],
      [23, 11, 8],
    ] as const) {
      clump(c, rng, x + lean * (1 - y / 44) * 2.4, y, r, r * 0.86, leaf, 0.22);
    }
    c.outline(leaf.line, 0.5);
    return c;
  });
}

function cherry(): Painter {
  const leaf = rampOf(0xf0a3c0);
  return seeded(0xc4e, (rng, lean) => {
    const c = new Canvas(104, 106);
    const bark = rampOf(0x6b4438);
    trunk(c, rng, 52, 58, 102, 10, bark, 7);
    // Dois galhos grossos abrindo em V: é a silhueta de cerejeira velha.
    for (const [dir, len] of [
      [-1, 24],
      [1, 22],
    ] as const) {
      for (let i = 0; i < len; i++) {
        const x = 52 + dir * (2 + i * 0.9);
        const y = 66 - i * 0.95;
        for (let k = -2; k <= 2; k++) {
          c.set(x + k, y, k < 0 ? bark.light : k > 1 ? bark.deep : bark.base);
        }
      }
    }
    const CROWN = [
      [22, 50, 15, 10],
      [82, 48, 15, 10],
      [38, 54, 13, 8],
      [67, 54, 13, 8],
      [16, 37, 13, 11],
      [88, 36, 13, 11],
      [52, 44, 19, 13],
      [32, 27, 17, 13],
      [72, 26, 17, 13],
      [52, 17, 19, 13],
    ] as const;
    for (const [x, y, rx, ry] of CROWN) {
      clump(c, rng, x + lean * (1 - y / 66) * 2.6, y, rx, ry, leaf, 0.15);
    }
    // Miolo: pontos claros e escuros soltos leem como flor, não como folha.
    for (let i = 0; i < 260; i++) {
      const x = rng.int(104);
      const y = rng.int(62);
      if (!c.filled(x, y) || !c.filled(x, y - 1)) continue;
      c.set(x, y, i % 3 === 0 ? 0xfff2f6 : i % 3 === 1 ? 0xffd0df : 0xd46a93);
    }
    c.outline(leaf.line, 0.45);
    return c;
  });
}

function willow(): Painter {
  const leaf = rampOf(0x7fa352);
  return seeded(0x3110, (rng, lean) => {
    const c = new Canvas(72, 74);
    trunk(c, rng, 36, 28, 71, 8, rampOf(0x5c4a38), 7);
    clump(c, rng, 36 + lean, 17, 24, 12, leaf, 0.12);
    clump(c, rng, 21 + lean, 22, 14, 9, leaf, 0.12);
    clump(c, rng, 51 + lean, 22, 14, 9, leaf, 0.12);
    // As franjas: cada uma cai do contorno da copa, e balança mais na ponta.
    for (let i = 0; i < 34; i++) {
      const x = 5 + i * 1.88 + rng.range(-0.6, 0.6);
      const side = Math.abs(x - 36) / 31;
      const start = 15 + side * 12;
      const end = 40 + side * 17 + rng.range(-7, 7);
      // Um vão no meio deixa ver o tronco.
      if (Math.abs(x - 36) < 6 && rng.chance(0.75)) continue;
      const phase = rng.range(0, 6.28);
      for (let y = start; y < end; y++) {
        const t = (y - start) / (end - start);
        const sway = lean * t * t * 5 + Math.sin(phase + y * 0.3) * 0.5;
        const n = rng.next();
        c.set(
          x + sway,
          y,
          n < 0.2
            ? leaf.deep
            : x < 30
              ? n > 0.6
                ? leaf.shine
                : leaf.light
              : n > 0.55
                ? leaf.base
                : leaf.shade,
        );
        if (t < 0.7 && n > 0.4) c.set(x + 1 + sway, y, leaf.shade);
      }
    }
    c.outline(leaf.line, 0.35);
    return c;
  });
}

function palm(): Painter {
  const leaf = rampOf(0x4fa03c);
  const bark = rampOf(0xa9773f);
  return seeded(0x9a1, (rng, lean) => {
    const c = new Canvas(66, 78);
    let tipX = 0;
    for (let y = 75; y >= 26; y--) {
      const t = (75 - y) / 49;
      const x = 29 + Math.sin(t * 1.5) * 7 + lean * t * t * 1.4;
      tipX = x;
      const half = y > 71 ? 3.4 : 2.4 - t * 0.5;
      for (let k = -3; k <= 3; k++) {
        if (Math.abs(k) > half) continue;
        const ring = y % 4 === 0;
        c.set(x + k, y, ring ? bark.deep : k < 0 ? bark.light : k > 1 ? bark.shade : bark.base);
      }
    }
    for (const [dx, dy] of [
      [-2, 3],
      [2, 4],
      [0, 5],
    ] as const) {
      clump(c, rng, tipX + dx, 26 + dy, 2, 2, rampOf(0x8a5a2c), 0);
    }
    const FRONDS = [
      [-1, 0.15, 27],
      [1, 0.1, 27],
      [-1, -0.5, 25],
      [1, -0.55, 25],
      [-1, 0.75, 21],
      [1, 0.8, 21],
      [-0.35, -1, 17],
      [0.4, -1, 17],
    ] as const;
    for (const [dir, rise, len] of FRONDS) {
      let x = tipX;
      let y = 25;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        x += dir * (1 - t * 0.25);
        y += rise * (1 - t) + t * t * 1.9 + lean * dir * t * 0.22;
        const spine = dir < 0 ? leaf.light : leaf.base;
        c.set(x, y, spine);
        // As barbelas penduradas, mais compridas no meio da folha.
        const hang = Math.sin(t * 3) * 5 + 1;
        for (let k = 1; k < hang; k++) {
          if ((i + k) % 3 === 0 && k > 2) continue;
          c.set(
            x + k * 0.25 * dir,
            y + k,
            k < 2 ? leaf.base : rng.next() < 0.5 ? leaf.shade : leaf.deep,
          );
        }
        if (i % 2 === 0) c.set(x, y - 1, leaf.shine);
      }
    }
    c.outline(leaf.line, 0.4);
    return c;
  });
}

function cactus(): Painter {
  const skin = rampOf(0x5f9f54);
  return seeded(0xcac, (rng) => {
    const c = new Canvas(46, 64);
    const column = (cx: number, top: number, foot: number, half: number): void => {
      for (let y = top; y <= foot; y++) {
        const cap = y - top < half ? Math.sqrt(1 - Math.pow((half - (y - top)) / half, 2)) : 1;
        const w = half * cap;
        for (let x = -Math.round(w); x <= Math.round(w); x++) {
          const rib = (x + 40) % 3 === 0;
          const s = x / half;
          c.set(
            cx + x,
            y,
            rib
              ? s < 0
                ? skin.base
                : skin.deep
              : s < -0.3
                ? skin.light
                : s > 0.4
                  ? skin.shade
                  : skin.base,
          );
        }
      }
    };
    const arm = (cx: number, dir: number, elbow: number, top: number, reach: number): void => {
      for (let i = 0; i <= reach; i++) {
        for (let k = -3; k <= 3; k++) {
          c.set(cx + dir * i, elbow + k, k < -1 ? skin.light : k > 1 ? skin.deep : skin.base);
        }
      }
      column(cx + dir * reach, top, elbow + 3, 4);
    };
    arm(23, -1, 38, 21, 13);
    arm(23, 1, 31, 14, 12);
    column(23, 5, 60, 6);
    for (let i = 0; i < 30; i++) {
      const x = rng.int(46);
      const y = rng.int(58);
      if (c.filled(x, y) && (x + 17) % 3 !== 0) c.set(x, y, 0xf6efc6);
    }
    c.outline(skin.line, 0.75);
    // Uma flor no alto: cacto é bicho que guarda água para isto.
    for (const [fx, fy] of [
      [23, 4],
      [10, 20],
      [35, 13],
    ] as const) {
      for (const [dx, dy, rgb] of [
        [-1, 0, 0xf06a98],
        [1, 0, 0xd84c80],
        [0, -1, 0xff9dbd],
        [0, 0, 0xffe07a],
      ] as const) {
        c.set(fx + dx, fy + dy, rgb);
      }
    }
    return c;
  });
}

function deadwood(): Painter {
  return seeded(0xdead, (rng) => {
    const c = new Canvas(46, 58);
    trunk(c, rng, 22, 24, 55, 5, DEAD_BARK, 5);
    const branch = (x: number, y: number, angle: number, len: number, wide: number): void => {
      let a = angle;
      let px = x;
      let py = y;
      for (let i = 0; i < len; i++) {
        a += rng.range(-0.16, 0.16);
        px += Math.cos(a);
        py += Math.sin(a);
        for (let k = 0; k < wide; k++)
          c.set(px + k, py, k === 0 ? DEAD_BARK.light : DEAD_BARK.shade);
        if (len > 8 && i === Math.floor(len * 0.55)) {
          branch(px, py, a + (rng.chance(0.5) ? 0.9 : -0.9), len * 0.5, Math.max(1, wide - 1));
        }
      }
    };
    branch(22, 26, -1.9, 19, 3);
    branch(23, 27, -1.1, 17, 3);
    branch(21, 34, -2.6, 13, 2);
    branch(24, 37, -0.5, 11, 2);
    c.outline(DEAD_BARK.line, 0.7);
    return c;
  });
}

// --- Moitas --------------------------------------------------------------------

function roundBush(base: number, w: number, h: number, dots: readonly number[] = []): Painter {
  const leaf = rampOf(base);
  return seeded(base, (rng, lean) => {
    const c = new Canvas(w + 6, h + 6);
    const mid = (w + 6) / 2;
    clump(c, rng, mid - w * 0.24 + lean * 0.5, h * 0.66 + 2, w * 0.27, h * 0.36, leaf, 0.24);
    clump(c, rng, mid + w * 0.24 + lean * 0.5, h * 0.66 + 2, w * 0.27, h * 0.36, leaf, 0.24);
    clump(c, rng, mid + lean, h * 0.5 + 2, w * 0.33, h * 0.46, leaf, 0.24);
    for (const rgb of dots) {
      for (let i = 0; i < 5; i++) {
        const x = 4 + rng.int(w - 3);
        const y = 4 + rng.int(h - 5);
        if (c.filled(x, y)) c.set(x, y, rgb);
      }
    }
    c.outline(leaf.line, 0.6);
    return c;
  });
}

function snowyBush(): Painter {
  const leaf = rampOf(0x4b7d6b);
  return seeded(0x5b, (rng, lean) => {
    const c = new Canvas(40, 26);
    clump(c, rng, 13, 16, 10, 7, leaf, 0.2);
    clump(c, rng, 27, 16, 10, 7, leaf, 0.2);
    clump(c, rng, 20, 13, 12, 8, leaf, 0.2);
    for (let x = 0; x < 40; x++) {
      let y = 0;
      while (y < 26 && !c.filled(x, y)) y++;
      if (y >= 20) continue;
      const thick = 4 + rng.int(3) - Math.abs(x - 20) * 0.12;
      for (let k = 0; k < thick; k++)
        c.set(x + lean * 0.3, y + k, x > 26 || k > thick - 2 ? SNOW.shade : SNOW.shine);
    }
    for (const [x, y] of [
      [10, 18],
      [19, 19],
      [29, 17],
    ] as const) {
      c.set(x, y, 0xe0434f);
      c.set(x + 1, y, 0xb42a3c);
      c.set(x, y - 1, 0xff8c8c);
    }
    c.outline(leaf.line, 0.5);
    return c;
  });
}

function fern(): Painter {
  const leaf = rampOf(0x4f9a4c);
  return seeded(0xfe2, (rng, lean) => {
    const c = new Canvas(44, 30);
    for (const [dir, lift, len] of [
      [-1, 0.5, 20],
      [1, 0.5, 20],
      [-0.8, 0.95, 20],
      [0.8, 0.95, 20],
      [-0.4, 1.3, 18],
      [0.45, 1.3, 18],
      [0, 1.4, 16],
    ] as const) {
      let x = 22;
      let y = 27;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        x += dir * (0.75 + t * 0.5) + lean * t * 0.1;
        y -= lift * (1 - t * 1.35);
        c.set(x, y, leaf.shade);
        const arm = Math.sin(t * 3) * 3.4;
        for (let k = 1; k < arm; k++) {
          c.set(x, y - k, k > 2 ? leaf.shine : rng.next() < 0.6 ? leaf.light : leaf.base);
          c.set(x + (dir >= 0 ? -k : k) * 0.4, y + k, leaf.deep);
        }
      }
    }
    c.outline(leaf.line, 0.45);
    return c;
  });
}

function agave(): Painter {
  const leaf = rampOf(0x7fb0a0);
  return seeded(0xa6a, () => {
    const c = new Canvas(40, 28);
    for (const [angle, len] of [
      [-2.95, 17],
      [-0.2, 17],
      [-2.6, 18],
      [-0.55, 18],
      [-2.2, 19],
      [-0.95, 19],
      [-1.57, 21],
    ] as const) {
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const x = 20 + Math.cos(angle) * i;
        const y = 25 + Math.sin(angle) * i;
        const half = Math.max(0, 2.4 * (1 - t * t));
        for (let k = -Math.round(half); k <= Math.round(half); k++) {
          c.set(x + k, y, t > 0.9 ? 0xc98a4a : k < 0 ? leaf.light : k > 0 ? leaf.shade : leaf.base);
        }
      }
    }
    c.outline(leaf.line, 0.7);
    return c;
  });
}

function mushrooms(cap: number): Painter {
  const skin = rampOf(cap);
  const stalk = rampOf(0xe6dcc8);
  return seeded(cap, () => {
    const c = new Canvas(30, 26);
    const one = (cx: number, foot: number, tall: number, half: number): void => {
      for (let y = 0; y < tall; y++) {
        c.set(cx - 1, foot - y, stalk.light);
        c.set(cx, foot - y, stalk.base);
        c.set(cx + 1, foot - y, stalk.shade);
      }
      const top = foot - tall;
      const h = Math.round(half * 0.85);
      for (let y = 0; y <= h; y++) {
        const w = half * Math.sqrt(1 - Math.pow((h - y) / (h + 0.6), 2));
        for (let x = -Math.round(w); x <= Math.round(w); x++) {
          const s = -x / half + (h - y) / h;
          c.set(
            cx + x,
            top - h + y + 2,
            y === h
              ? skin.deep
              : s > 0.95
                ? skin.shine
                : s > 0.3
                  ? skin.light
                  : s > -0.4
                    ? skin.base
                    : skin.shade,
          );
        }
      }
      c.set(cx - 2, top - h + 4, 0xffffff);
      c.set(cx + 2, top - h + 5, 0xf0f4ff);
      if (half > 5) c.set(cx - 1, top + 0, 0xffffff);
    };
    one(9, 22, 7, 5);
    one(22, 23, 5, 4);
    one(15, 24, 11, 7);
    c.outline(skin.line, 0.6);
    return c;
  });
}

// --- Pedras ---------------------------------------------------------------------

function boulder(base: number, top?: number, crystal = false): Painter {
  const stone = rampOf(base);
  return seeded(base ^ 0x70c, (rng) => {
    const c = new Canvas(44, crystal ? 40 : 30);
    const foot = c.height - 3;
    if (crystal) {
      const gem = rampOf(0x8fb8ff);
      for (const [cx, tall, half, tilt] of [
        [13, 17, 3, -0.3],
        [31, 15, 3, 0.34],
        [20, 30, 5, -0.05],
        [26, 22, 4, 0.16],
      ] as const) {
        for (let y = 0; y < tall; y++) {
          const t = y / tall;
          const w = t > 0.72 ? half * ((1 - t) / 0.28) : half;
          for (let x = -Math.round(w); x <= Math.round(w); x++) {
            c.set(
              cx + x + tilt * y,
              foot - 3 - y,
              x < -w * 0.3 ? gem.shine : x < w * 0.35 ? gem.light : gem.shade,
            );
          }
        }
      }
    }
    const lumps = crystal
      ? ([
          [14, foot - 3, 10, 4],
          [28, foot - 3, 11, 5],
        ] as const)
      : ([
          [13, foot - 6, 10, 7],
          [30, foot - 5, 11, 6],
          [21, foot - 10, 13, 10],
        ] as const);
    for (const [cx, cy, rx, ry] of lumps) {
      for (let y = -ry; y <= ry; y++) {
        for (let x = -rx; x <= rx; x++) {
          // Superelipse: pedra tem ombro, não é bola.
          if (Math.pow(Math.abs(x / rx), 2.7) + Math.pow(Math.abs(y / ry), 2.7) > 1) continue;
          const facet = (-x / rx) * 0.55 - (y / ry) * 0.8 + (rng.next() - 0.5) * 0.34;
          c.set(
            cx + x,
            cy + y,
            facet > 0.72
              ? stone.shine
              : facet > 0.3
                ? stone.light
                : facet > -0.2
                  ? stone.base
                  : facet > -0.65
                    ? stone.shade
                    : stone.deep,
          );
        }
      }
    }
    if (top !== undefined) {
      const cover = rampOf(top);
      for (let x = 0; x < c.width; x++) {
        let y = 0;
        while (y < c.height && !c.filled(x, y)) y++;
        if (y > foot - 7) continue;
        const thick = 3 + rng.int(4);
        for (let k = 0; k < thick; k++) {
          c.set(
            x,
            y + k,
            k === thick - 1
              ? cover.shade
              : x > 28
                ? cover.base
                : rng.next() < 0.3
                  ? cover.base
                  : cover.light,
          );
        }
      }
    }
    c.outline(stone.line, 0.7);
    return c;
  });
}

/** O vento, quadro a quadro: vai, segura, volta e passa um pouco do ponto. */
export const LEAN: readonly number[] = [0, 0.7, 1, 0.5, -0.35, -0.6];

/** Todos os quadros de uma planta. O que não balança devolve um só. */
function framesOf(paint: Painter, still = false): Raster[] {
  return still ? [paint(0)] : LEAN.map((lean) => paint(lean));
}

/** Uma entrada por variante de árvore; `null` = vem da folha desenhada à mão. */
export function paintTrees(): Map<number, Raster[]> {
  return new Map([
    [TREE.birch, framesOf(birch())],
    [TREE.pine, framesOf(pine(false))],
    [TREE.snowyPine, framesOf(pine(true))],
    [TREE.cactus, framesOf(cactus(), true)],
    [TREE.palm, framesOf(palm())],
    [TREE.willow, framesOf(willow())],
    [TREE.cherry, framesOf(cherry())],
    [TREE.deadwood, framesOf(deadwood(), true)],
  ]);
}

export function paintBushes(): Map<number, Raster[]> {
  return new Map([
    [BUSH.snowy, framesOf(snowyBush())],
    [BUSH.dry, framesOf(roundBush(0xb59a5c, 30, 20, [0x8d6b3a]))],
    [BUSH.fern, framesOf(fern())],
    [BUSH.agave, framesOf(agave(), true)],
    [BUSH.blueMushroom, framesOf(mushrooms(0x5b8fe0), true)],
  ]);
}

export function paintRocks(): Map<number, Raster[]> {
  return new Map([
    [ROCK.snowy, framesOf(boulder(0x8894a8, 0xf0f6fc), true)],
    [ROCK.sandstone, framesOf(boulder(0xcf8f58), true)],
    [ROCK.mossy, framesOf(boulder(0x7d8580, 0x6b9a4a), true)],
    [ROCK.crystal, framesOf(boulder(0x7f8aa6, undefined, true), true)],
  ]);
}
