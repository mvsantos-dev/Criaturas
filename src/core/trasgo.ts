import { blend } from './color';
import type { Put } from './figure';

/**
 * O TRASGO — o outro povo do jardim, pixel por pixel.
 *
 * O duende do folclore: não é mau, é VIZINHO. Entra sem bater, leva o que está à mão,
 * troca as coisas de lugar e ri. No jogo de 1996 esse papel era dos Grendels.
 *
 * O desenho é da mesma tinta chapada das criaturas, e o corpo é o avesso do delas: elas
 * são redondas, de olho branco e pé juntinho; ele é um saco de folhas com braço comprido,
 * orelha para os lados, olho amarelo e um dente só. De longe, e no escuro, não se
 * confunde um com o outro — e ninguém precisa explicar.
 */
export const TRASGO_W = 28;
export const TRASGO_H = 24;
/** A linha do chão, contada de cima. */
export const TRASGO_FOOT = 23;

/** O que ele é por fora: três cores, e o tamanho da orelha. */
export interface TrasgoLook {
  skin: number;
  cloak: number;
  eye: number;
  /** 0 curta, 1 comprida, 2 rasgada. */
  ears: number;
}

export const TRASGO_FRAME = {
  still: 0,
  walk: [1, 2, 3, 4],
  hit: 5,
  laugh: [6, 7],
  sleep: 8,
  cower: 9,
  eat: [10, 11],
  carry: [12, 13],
  held: [14, 15],
  fond: 16,
} as const;
export const TRASGO_FRAMES = 17;

const DARK = 0x1d1713;
const FANG = 0xfff4d8;
const BLUSH = 0xd9738a;

interface Pose {
  /** Quanto o corpo desce. */
  sink: number;
  /** Mãos: x e y de cada uma, a partir do ombro. */
  back: readonly [number, number];
  front: readonly [number, number];
  /** Pés: quanto cada um vai à frente, e quanto sai do chão. */
  feet: readonly [number, number, number, number];
  eyes: 'open' | 'shut' | 'wide' | 'glad' | 'side';
  mouth: 'fang' | 'grin' | 'gape' | 'flat' | 'smile';
  /** As orelhas: 0 para os lados, 1 para cima, 2 caídas. */
  ears: 0 | 1 | 2;
  lean: number;
}

const REST: Pose = {
  sink: 0,
  back: [-3, 9],
  front: [3, 9],
  feet: [0, 0, 0, 0],
  eyes: 'open',
  mouth: 'fang',
  ears: 0,
  lean: 0,
};
const of = (change: Partial<Pose>): Pose => ({ ...REST, ...change });

const POSES: readonly Pose[] = [
  REST,
  // Anda curvado, e a mão quase arrasta.
  of({ feet: [3, 0, -3, 0], back: [-5, 8], front: [5, 8], lean: 1 }),
  of({ sink: -1, feet: [0, 2, 0, 0], back: [-3, 9], front: [2, 9], lean: 1 }),
  of({ feet: [-3, 0, 3, 0], back: [0, 9], front: [-1, 9], lean: 1 }),
  of({ sink: -1, feet: [0, 0, 0, 2], back: [-3, 9], front: [3, 9], lean: 1 }),
  // A mão aberta, na frente de tudo.
  of({ front: [8, 1], back: [-5, 6], eyes: 'wide', mouth: 'gape', ears: 1, lean: 2 }),
  of({ eyes: 'glad', mouth: 'grin', back: [-1, 5], front: [1, 5], ears: 1 }),
  of({ eyes: 'glad', mouth: 'gape', back: [-1, 5], front: [1, 5], ears: 1, sink: -1 }),
  of({ sink: 5, eyes: 'shut', mouth: 'flat', back: [-4, 5], front: [4, 5], ears: 2 }),
  // Encolhido, com as duas mãos na cabeça.
  of({ sink: 4, eyes: 'wide', mouth: 'flat', back: [-2, -4], front: [2, -4], ears: 2 }),
  of({ sink: 2, mouth: 'gape', back: [1, 3], front: [4, 2] }),
  of({ sink: 2, mouth: 'flat', eyes: 'glad', back: [1, 3], front: [4, 3] }),
  // Carregando no alto da cabeça.
  of({ feet: [3, 0, -3, 0], back: [-2, -6], front: [2, -6], eyes: 'side', mouth: 'grin' }),
  of({
    feet: [-3, 0, 3, 0],
    sink: -1,
    back: [-2, -6],
    front: [2, -6],
    eyes: 'side',
    mouth: 'grin',
  }),
  // Pendurado na sua mão, esperneando.
  of({ feet: [3, 1, -2, 0], back: [-7, 3], front: [7, 5], eyes: 'wide', mouth: 'gape', ears: 2 }),
  of({ feet: [-2, 0, 3, 1], back: [-7, 5], front: [7, 3], eyes: 'wide', mouth: 'gape', ears: 2 }),
  of({ eyes: 'glad', mouth: 'smile', back: [-3, 9], front: [3, 7], ears: 1 }),
];

/** A cara, em onze colunas: `y` o amarelo do olho, `K` pupila e traço, `f` dente, `b` rubor. */
const EYES: Record<Pose['eyes'], readonly string[]> = {
  open: ['KK.......KK', '.yKK...KKy.', '.yyK...Kyy.'],
  wide: ['.yyy...yyy.', '.yKy...yKy.', '.yyy...yyy.'],
  side: ['KK.......KK', '.yyK...yyK.', '.yyK...yyK.'],
  shut: ['...........', '.KKK...KKK.', '...........'],
  glad: ['..K.....K..', '.K.K...K.K.', '...........'],
};
const MOUTHS: Record<Pose['mouth'], readonly string[]> = {
  fang: ['..KKKKKKK..', '...f.......'],
  grin: ['.K.......K.', '..KfKKKfK..'],
  gape: ['...KKKKK...', '...KfKfK...'],
  flat: ['...KKKKK...', '...........'],
  smile: ['b..K...K..b', '....KKK....'],
};

/** Uma orelha, vista de quem está à esquerda; a outra é o espelho. */
const EARS: Record<number, readonly string[]> = {
  0: ['o....', 'ooo..', '.oioo', '..ooo'],
  1: ['oo.....', 'ooooo..', '.oiiooo', '...oooo'],
  2: ['oo.....', '.o.oo..', '.oooioo', '...oooo'],
};

export function drawTrasgo(put: Put, look: TrasgoLook, frame: number): void {
  const pose = POSES[frame] ?? REST;
  const skin = look.skin;
  const deep = blend(skin, DARK, 0.3);
  const cloak = look.cloak;
  const fold = blend(cloak, DARK, 0.32);
  const cx = 14;
  const floor = TRASGO_FOOT;
  const top = 5 + pose.sink;
  const dot = (x: number, y: number, rgb: number): void => {
    if (x >= 0 && x < TRASGO_W && y >= 0 && y < TRASGO_H) put(x, y, rgb);
  };
  const box = (x: number, y: number, w: number, h: number, rgb: number): void => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(x + i, y + j, rgb);
  };
  const lean = pose.lean;

  // O braço de trás.
  arm(dot, cx - 4, top + 10, pose.back, deep);

  // Os pés: grandes, descalços, de três dedos.
  const [ax, ay, bx, by] = pose.feet;
  box(cx - 5 + ax, floor - 2 - ay, 4, 2, deep);
  dot(cx - 2 + ax, floor - 1 - ay, skin);
  box(cx + 1 + bx, floor - 2 - by, 4, 2, skin);
  dot(cx + 5 + bx, floor - 1 - by, skin);

  // O saco de folhas: alarga para baixo e acaba em pontas.
  const waist = top + 9;
  const hem = floor - 2;
  for (let y = waist; y < hem; y++) {
    const half = Math.min(6, 4 + Math.floor((y - waist) / 2));
    box(cx - half, y, half * 2, 1, cloak);
    if (y === hem - 1) {
      for (let x = cx - half; x < cx + half; x += 3) dot(x, y, fold);
    } else if ((y - waist) % 3 === 1) {
      dot(cx - 2, y, fold);
      dot(cx + 2, y, fold);
    }
  }

  // As orelhas saem de trás da cabeça.
  const art = EARS[look.ears] ?? EARS[1]!;
  const raise = pose.ears === 1 ? -2 : pose.ears === 2 ? 3 : 0;
  art.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const letter = line[col]!;
      if (letter === '.') continue;
      const out = line.length - 1 - col;
      const bend = Math.round((raise * out) / 5);
      const rgb = letter === 'i' ? blend(skin, BLUSH, 0.6) : skin;
      dot(cx - 7 - out + lean, top + 2 + row + bend, rgb);
      dot(cx + 6 + out + lean, top + 2 + row + bend, rgb);
    }
  });

  // A cabeça: larga em cima, queixo curto. Três fios de cabelo.
  box(cx - 5 + lean, top, 10, 1, skin);
  box(cx - 6 + lean, top + 1, 12, 7, skin);
  box(cx - 5 + lean, top + 8, 10, 1, skin);
  for (const [x, y] of [
    [-2, -1],
    [0, -2],
    [0, -1],
    [2, -1],
    [3, -2],
  ] as const) {
    dot(cx + x + lean, top + y, fold);
  }

  const face = (rows: readonly string[], y: number): void =>
    rows.forEach((line, row) => {
      for (let col = 0; col < line.length; col++) {
        const letter = line[col]!;
        if (letter === '.') continue;
        dot(
          cx - 5 + lean + col,
          y + row,
          letter === 'y' ? look.eye : letter === 'f' ? FANG : letter === 'b' ? BLUSH : DARK,
        );
      }
    });
  face(EYES[pose.eyes], top + 1);
  face(MOUTHS[pose.mouth], top + 6);
  // O nariz: a única coisa redonda nele.
  box(cx - 1 + lean, top + 3, 3, 2, deep);
  dot(cx + lean, top + 5, deep);

  arm(dot, cx + 4, top + 10, pose.front, skin);
}

/** Do ombro à mão, com dois pixels de largura e três de mão. */
function arm(
  dot: (x: number, y: number, rgb: number) => void,
  x: number,
  y: number,
  [dx, dy]: readonly [number, number],
  rgb: number,
): void {
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= steps; i++) {
    const px = x + Math.round((dx * i) / steps);
    const py = y + Math.round((dy * i) / steps);
    dot(px, py, rgb);
    dot(px + 1, py, rgb);
  }
  dot(x + dx - 1, y + dy, rgb);
  dot(x + dx + 2, y + dy, rgb);
  dot(x + dx, y + dy + (dy >= 0 ? 1 : -1), rgb);
}

const SKINS = [0x93a83a, 0x6b7f8e, 0xa8743c, 0x8a5f86, 0x5f8f6a] as const;
const CLOAKS = [0x7a4a26, 0x4c5a2a, 0x7d3b34, 0x3f4a63] as const;
const EYES_OF = [0xffd23f, 0xff9a3a, 0xb8f04a] as const;
const pick = <T>(list: readonly T[], gene: number): T =>
  list[Math.min(list.length - 1, Math.floor(gene * list.length))]!;

/** Os genes dele, 0..1: pele, capa, olho, orelha. */
export const trasgoLook = (genes: readonly number[]): TrasgoLook => ({
  skin: pick(SKINS, genes[0] ?? 0),
  cloak: pick(CLOAKS, genes[1] ?? 0),
  eye: pick(EYES_OF, genes[2] ?? 0),
  ears: Math.min(2, Math.floor((genes[3] ?? 0.5) * 3)),
});
