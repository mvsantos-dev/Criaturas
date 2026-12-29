import { blend, createRng, rampOf } from '@core';
import type { Raster } from '../creature/pose';
import { Canvas, LEAN } from './paintFlora';

/**
 * OS DETALHES DE CADA LUGAR — flor, tufo, osso, pétala, placa de gelo.
 *
 * É o que o olho encontra quando a câmera chega perto, e o que faz a serra ser
 * serra antes de se ler o nome dela.
 */

interface Bloom {
  petal: number;
  heart: number;
  shape: 'daisy' | 'cup' | 'spike' | 'disc' | 'bell';
  stem: number;
  leaf: number;
  /** Altura do talo, em pixels de desenho. */
  tall: number;
}

/** Na ordem de `FLOWER` em @world. A zero vem da folha desenhada à mão. */
const BLOOMS: readonly Bloom[] = [
  { petal: 0xf08ac0, heart: 0xfff0a0, shape: 'daisy', stem: 0x4b8a3a, leaf: 0x66a848, tall: 6 },
  { petal: 0xffffff, heart: 0xffcf3f, shape: 'daisy', stem: 0x4b8a3a, leaf: 0x66a848, tall: 6 },
  { petal: 0xf0584e, heart: 0xffa15c, shape: 'cup', stem: 0x3f8040, leaf: 0x5aa24e, tall: 7 },
  { petal: 0x5f7ff0, heart: 0x33409c, shape: 'daisy', stem: 0x4b8a3a, leaf: 0x66a848, tall: 7 },
  { petal: 0xffc52e, heart: 0x7a4a22, shape: 'disc', stem: 0x4f8a34, leaf: 0x6cae44, tall: 11 },
  { petal: 0xf3f8ff, heart: 0x9ad07a, shape: 'bell', stem: 0x5d9a62, leaf: 0x7ab87c, tall: 6 },
  { petal: 0xff6f91, heart: 0xffe27a, shape: 'daisy', stem: 0x8a9a4a, leaf: 0xa3b35c, tall: 4 },
  { petal: 0x7f74e8, heart: 0xb8b0ff, shape: 'bell', stem: 0x3f7a44, leaf: 0x4f8f50, tall: 8 },
  { petal: 0xb06fe0, heart: 0xffd84f, shape: 'spike', stem: 0x4f8f4a, leaf: 0x68a856, tall: 10 },
];

function bloom(kind: Bloom, lean: number): Raster {
  const c = new Canvas(17, 19);
  const petal = rampOf(kind.petal);
  const stalks = [
    [8, 0],
    [4, -3],
    [12, -2],
  ] as const;
  for (const [x0, short] of stalks) {
    const tall = kind.tall + short;
    if (tall < 3) continue;
    const foot = 17 - (short < 0 ? 1 : 0);
    let tipX = x0;
    for (let i = 0; i < tall; i++) {
      tipX = x0 + Math.round(lean * 1.2 * Math.pow(i / tall, 2));
      c.set(tipX, foot - i, kind.stem);
    }
    c.set(x0 - 1, foot - 1, kind.leaf);
    c.set(x0 - 2, foot - 2, kind.leaf);
    c.set(x0 + 1, foot - 2, kind.leaf);
    const y = foot - tall;
    const x = tipX;
    switch (kind.shape) {
      case 'daisy':
        for (const [dx, dy, rgb] of [
          [0, -1, petal.shine],
          [-1, 0, petal.light],
          [1, 0, petal.base],
          [0, 1, petal.shade],
          [-1, -1, petal.light],
          [1, 1, petal.deep],
        ] as const) {
          c.set(x + dx, y + dy, rgb);
        }
        c.set(x, y, kind.heart);
        break;
      case 'cup':
        for (const [dx, dy, rgb] of [
          [-1, -1, petal.light],
          [0, -1, petal.shade],
          [1, -1, petal.base],
          [-1, 0, petal.light],
          [0, 0, petal.base],
          [1, 0, petal.shade],
          [0, 1, petal.deep],
        ] as const) {
          c.set(x + dx, y + dy, rgb);
        }
        break;
      case 'disc':
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > 3) continue;
            c.set(
              x + dx,
              y + dy,
              dx + dy < -1 ? petal.shine : dx + dy > 1 ? petal.shade : petal.base,
            );
          }
        }
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = 0; dx <= 1; dx++) c.set(x + dx - (dy > 0 ? 1 : 0), y + dy, kind.heart);
        break;
      case 'bell':
        c.set(x + 1, y, kind.stem);
        for (const [dx, dy, rgb] of [
          [2, 1, petal.light],
          [1, 2, petal.light],
          [2, 2, petal.base],
          [3, 2, petal.shade],
          [-1, 2, petal.light],
          [-1, 3, petal.shade],
        ] as const) {
          c.set(x + dx, y + dy, rgb);
        }
        c.set(x + 2, y + 3, kind.heart);
        break;
      case 'spike':
        for (const [dx, dy, rgb] of [
          [0, -3, petal.light],
          [0, -2, petal.base],
          [-1, -1, petal.light],
          [1, -1, petal.shade],
          [0, -1, kind.heart],
          [-2, 0, petal.light],
          [2, 0, petal.base],
          [-2, 1, petal.shade],
          [2, 1, petal.deep],
          [0, 0, petal.base],
        ] as const) {
          c.set(x + dx, y + dy, rgb);
        }
        break;
    }
  }
  return c;
}

/** Um tufo de lâminas. `tip` é a cor da ponta: geada, sol, ou a própria folha. */
function tuft(
  seed: number,
  dark: number,
  light: number,
  tip: number,
  tall: number,
  lean: number,
): Raster {
  const rng = createRng(seed * 71 + 5);
  const c = new Canvas(16, 14);
  for (let i = 0; i < 7; i++) {
    const x0 = 3 + i * 1.6 + rng.range(-0.5, 0.5);
    const h = tall * rng.range(0.55, 1);
    const fall = (i - 3) * 0.42 + rng.range(-0.4, 0.4);
    const rgb = rng.chance(0.5) ? dark : light;
    for (let j = 0; j < h; j++) {
      const t = j / h;
      c.set(x0 + fall * t * t * 2.4 + lean * t * t * 1.3, 12 - j, t > 0.68 ? tip : rgb);
    }
  }
  return c;
}

function smallFern(seed: number, lean: number): Raster {
  const c = new Canvas(22, 15);
  const leaf = rampOf(seed % 2 ? 0x3f8a48 : 0x559c46);
  for (const [dir, lift] of [
    [-1, 0.7],
    [1, 0.65],
    [-0.45, 1.15],
    [0.5, 1.2],
  ] as const) {
    let x = 11;
    let y = 13;
    for (let i = 0; i < 10; i++) {
      const t = i / 10;
      x += dir + lean * t * 0.12;
      y -= lift * (1 - t * 1.4);
      c.set(x, y, leaf.shade);
      if (i > 1 && i < 9) {
        c.set(x, y - 1, leaf.light);
        c.set(x, y + 1, leaf.deep);
        if (i % 2 === 0) c.set(x, y - 2, leaf.shine);
      }
    }
  }
  return c;
}

function toadstool(seed: number): Raster {
  const c = new Canvas(9, 9);
  const cap = rampOf([0xd9493f, 0xe0a24a, 0xc77fd0][seed % 3]!);
  for (let y = 5; y < 8; y++) {
    c.set(3, y, 0xf4ecd8);
    c.set(4, y, 0xdccfb2);
  }
  for (const [y, from, to] of [
    [2, 2, 5],
    [3, 1, 6],
    [4, 0, 7],
  ] as const) {
    for (let x = from; x <= to; x++) c.set(x, y, x < 3 ? cap.light : x > 5 ? cap.shade : cap.base);
  }
  c.set(2, 3, 0xffffff);
  c.set(5, 3, 0xffffff);
  c.set(4, 2, 0xffffff);
  return c;
}

function bones(seed: number): Raster {
  const c = new Canvas(26, 15);
  const bone = rampOf(0xe9dfc6);
  if (seed % 2 === 0) {
    // Costelas saindo da areia.
    for (let i = 0; i < 5; i++) {
      const x = 4 + i * 4;
      const h = 9 - Math.abs(i - 2) * 1.6;
      for (let j = 0; j < h; j++) {
        const bend = Math.round(Math.sin((j / h) * 1.7) * 2.4);
        c.set(x + bend, 13 - j, j > h - 2 ? bone.shine : bone.base);
        c.set(x + bend + 1, 13 - j, bone.shade);
      }
    }
  } else {
    for (let y = 0; y < 8; y++) {
      const half = y < 5 ? 5 : 3;
      for (let x = -half; x <= half; x++)
        c.set(12 + x, 4 + y, x < -1 ? bone.light : x > 2 ? bone.shade : bone.base);
    }
    for (const x of [9, 10, 14, 15]) for (const y of [7, 8]) c.set(x, y, 0x5a4a44);
    c.set(12, 10, 0x5a4a44);
    for (const [dx, dy] of [
      [-6, -1],
      [-7, -2],
      [-8, -4],
      [6, -1],
      [7, -2],
      [8, -4],
      [-8, -3],
      [8, -3],
    ] as const) {
      c.set(12 + dx, 6 + dy, bone.light);
    }
  }
  c.outline(bone.line, 0.45);
  return c;
}

function petal(seed: number): Raster {
  const c = new Canvas(3, 2);
  const tones = [0xffc6da, 0xf7a3c1, 0xffe3ec];
  c.set(0, 1, tones[seed % 3]!);
  c.set(1, 0, tones[(seed + 2) % 3]!);
  if (seed !== 1) c.set(1, 1, tones[seed % 3]!);
  return c;
}

function iceFloe(seed: number): Raster {
  const rng = createRng(seed + 900);
  const c = new Canvas(20, 10);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 20; x++) {
      const d = Math.pow(Math.abs((x - 9.5) / 9.5), 1.7) + Math.pow(Math.abs((y - 3.5) / 3.8), 1.7);
      if (d > 1 - rng.next() * 0.12) continue;
      c.set(x, y, y > 5 ? 0x9cc4e4 : x + y * 2 < 10 ? 0xffffff : 0xdcebf8);
    }
  }
  for (let i = 0; i < 5; i++) c.set(7 + i, 2 + Math.round(i * 0.6), 0xb4d2ec);
  return c;
}

const windy = (draw: (lean: number) => Raster): Raster[] => LEAN.map(draw);
const times = (count: number, make: (seed: number) => Raster[]): Raster[][] =>
  Array.from({ length: count }, (_unused, i) => make(i));

export interface DetailArt {
  flowers: Raster[][];
  frostTuft: Raster[][];
  dryTuft: Raster[][];
  fern: Raster[][];
  toadstool: Raster[][];
  bones: Raster[][];
  petal: Raster[][];
  iceFloe: Raster[][];
}

/** Cada peça é uma lista de variantes, e cada variante uma lista de quadros. */
export function paintDetails(): DetailArt {
  return {
    flowers: BLOOMS.map((kind) => windy((lean) => bloom(kind, lean))),
    frostTuft: times(3, (s) => windy((lean) => tuft(s, 0x7f9fa6, 0xa3bfc2, 0xffffff, 9, lean))),
    dryTuft: times(3, (s) => windy((lean) => tuft(s + 9, 0xa9843e, 0xc9a552, 0xf0d58c, 10, lean))),
    fern: times(2, (s) => windy((lean) => smallFern(s, lean))),
    toadstool: times(3, (s) => [toadstool(s)]),
    bones: times(2, (s) => [bones(s)]),
    petal: times(3, (s) => [petal(s)]),
    iceFloe: times(3, (s) => [iceFloe(s)]),
  };
}

// --- O AR DE CADA LUGAR ---------------------------------------------------------

/** O que cai do céu em cada bioma: pétala, folha seca, floco, areia, pólen. */
export function paintAir(): Raster[][] {
  const speck = (rows: readonly string[], ink: Record<string, number>): Raster => {
    const c = new Canvas(rows[0]!.length, rows.length);
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => ink[ch] !== undefined && c.set(x, y, ink[ch])),
    );
    return c;
  };
  const pink = { a: 0xffd3e2, b: 0xf39ab9 };
  const leaf = (rgb: number): Record<string, number> => ({ a: blend(rgb, 0xffffff, 0.25), b: rgb });
  return [
    [speck(['ab', 'b.'], pink), speck(['.a', 'ab'], pink), speck(['aa'], pink)],
    [
      speck(['.ab', 'abb', 'b..'], leaf(0xc9863a)),
      speck(['ab.', '.bb'], leaf(0x8fa63c)),
      speck(['.a', 'bb', 'b.'], leaf(0xb0552f)),
    ],
    [
      speck(['a'], { a: 0xffffff }),
      speck(['.a.', 'aba', '.a.'], { a: 0xffffff, b: 0xdcecfb }),
      speck(['aa', 'aa'], { a: 0xf4faff }),
    ],
    [
      speck(['aab'], { a: 0xf4dca4, b: 0xe2bd78 }),
      speck(['a'], { a: 0xf4dca4 }),
      speck(['aa'], { a: 0xe8c98a }),
    ],
    [
      speck(['a'], { a: 0xe6f0a8 }),
      speck(['a', 'b'], { a: 0xe6f0a8, b: 0xa8c070 }),
      speck(['a'], { a: 0xc7e08a }),
    ],
  ];
}
