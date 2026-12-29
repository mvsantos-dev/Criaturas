import { BIOME, clamp01, createRng, makeNoise } from '@core';
import type { Raster } from '../creature/pose';

/**
 * O CHÃO DO JARDIM, pintado de uma vez só.
 *
 * Antes eram ladrilhos: um losango claro, um escuro, um claro, e a água em
 * quadradinhos por cima. De longe era um tabuleiro de xadrez com uma escada em
 * volta do lago. Um lugar não tem emenda — então aqui o mundo inteiro é UM
 * desenho, feito pixel a pixel, já na perspectiva: a margem é curva porque é
 * medida em distância e não em células; a serra vira campo em línguas de neve;
 * e onde o mundo acaba ele acaba de verdade, num penhasco sobre o céu.
 *
 * É função pura de (mundo, semente): mesmo jardim, mesmo chão. Custa meio
 * segundo na abertura e nada depois.
 */

/** Pixels de mundo por pixel de desenho — o mesmo pixel das criaturas. */
export const GROUND_PIXEL = 2;
/** Terra que sobra em volta do tabuleiro, para a borda poder ser irregular. */
const SKIRT = 58;
/** Altura máxima do penhasco, em pixels de mundo. */
const CLIFF = 190;
/** Quadros da água em movimento. */
export const WATER_FRAMES = 4;

export interface GroundPlan {
  width: number;
  height: number;
  /** A grade do terreno: 1 = água. */
  isWater: (x: number, y: number) => boolean;
  /**
   * Onde havia água quando o mundo nasceu, se alguém mexeu nela depois. As trilhas
   * são daquele tempo: um lago novo passa por cima de uma, não a entorta.
   */
  wasWater?: ((x: number, y: number) => boolean) | undefined;
  biomeAt: (x: number, y: number) => number;
  seed: number;
  /** De onde as trilhas partem: o centro do campo. */
  hub: { x: number; y: number };
}

export interface GroundArt {
  /** O leito dos lagos. Fica por baixo de tudo. */
  bed: Raster;
  /**
   * A terra — com um FURO onde há água.
   *
   * O reflexo de quem está na margem se desenha entre o leito e a terra: o que
   * cair fora d'água fica tapado pela areia, sem máscara nem recorte. É o mesmo
   * truque de um cenário de papel.
   */
  base: Raster;
  /** Brilhos e espuma, um por quadro. Transparente fora da água. */
  water: Raster[];
  /** Onde o canto superior esquerdo do desenho cai, já projetado. */
  originX: number;
  originY: number;
}

type Tones = readonly [number, number, number, number];

/** Quatro tons por lugar, do mais escuro ao mais claro. */
const GROUND: Record<number, Tones> = {
  [BIOME.meadow]: [0x5f9a3c, 0x74ae42, 0x8bc34c, 0xa2d45c],
  [BIOME.forest]: [0x2f5b36, 0x3c6f3a, 0x4b8340, 0x5f9748],
  [BIOME.snow]: [0xb4cbe6, 0xcfe0f2, 0xe6f0fa, 0xfafdff],
  [BIOME.desert]: [0xcf9f5a, 0xe0b66d, 0xedcb86, 0xf7dfa4],
  [BIOME.wetland]: [0x3d5c40, 0x4c7046, 0x5e854b, 0x769a55],
};
/** Areia, lama ou gelo da beira: molhada, seca, clara. */
const SHORE: Record<number, readonly [number, number, number]> = {
  [BIOME.meadow]: [0xb0905a, 0xd6b87c, 0xe8d29c],
  [BIOME.forest]: [0x5d4a34, 0x7c6444, 0x937a55],
  [BIOME.snow]: [0x8fb2d6, 0xb6d2ec, 0xdcecf9],
  // No deserto a beira d'água é o único lugar VERDE.
  [BIOME.desert]: [0x6f8f3e, 0x86aa48, 0xa6c25c],
  [BIOME.wetland]: [0x4a4030, 0x625440, 0x7a6a4e],
};
/** Fundo, meio, raso, beirinha. */
const WATER: Record<number, Tones> = {
  [BIOME.meadow]: [0x2f6fb0, 0x3f86c4, 0x5aa3d6, 0x86c6e6],
  [BIOME.forest]: [0x23566e, 0x2f6d80, 0x458a92, 0x6fb0a8],
  [BIOME.snow]: [0x4f8fc4, 0x6fadd9, 0x98cbe9, 0xc9e8f6],
  [BIOME.desert]: [0x1f8a9e, 0x2fa6b0, 0x55c4bf, 0x90e0d0],
  [BIOME.wetland]: [0x35574c, 0x456c56, 0x5d8763, 0x86a873],
};
const SOIL: Record<number, number> = {
  [BIOME.meadow]: 0x8a6238,
  [BIOME.forest]: 0x5e452c,
  [BIOME.snow]: 0x8fa3bd,
  [BIOME.desert]: 0xc08748,
  [BIOME.wetland]: 0x54452f,
};
/** Rocha do penhasco: sombra, meio, luz. */
const ROCK: Record<number, readonly [number, number, number]> = {
  [BIOME.meadow]: [0x5c5468, 0x7a7082, 0x9a8f9c],
  [BIOME.forest]: [0x4b4a5a, 0x656473, 0x82818d],
  [BIOME.snow]: [0x6d7d9c, 0x8fa0bc, 0xb4c3d8],
  [BIOME.desert]: [0x9a5f43, 0xbd7d52, 0xd99c68],
  [BIOME.wetland]: [0x48505a, 0x5f6a70, 0x7c868a],
};
/** A terra batida das trilhas. */
const PATH: Record<number, readonly [number, number]> = {
  [BIOME.meadow]: [0xc2a165, 0xd8bb80],
  [BIOME.forest]: [0x7a5f3d, 0x92764e],
  [BIOME.snow]: [0xa9bcd4, 0xc3d3e6],
  [BIOME.desert]: [0xc08f50, 0xd3a566],
  [BIOME.wetland]: [0x6b5a3f, 0x826f50],
};

/** Limiar ordenado 4×4: é ele que mistura dois tons sem inventar um terceiro. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const hash = (x: number, y: number, salt: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Grade auxiliar, em pixels de mundo, para distâncias. */
const FINE = 5;

interface Fields {
  cols: number;
  rows: number;
  /** Distância até a margem: positiva dentro d'água, negativa em terra. */
  shore: Float32Array;
  /** Distância até a trilha mais próxima. */
  path: Float32Array;
  /**
   * De que lugar é a água mais próxima, +1 (0 = nenhuma por perto). Um lago é de
   * UM lugar só, mesmo quando a fronteira passa por cima dele: água que troca de
   * cor numa linha reta não é água, é mapa.
   */
  pond: Uint8Array;
}

/**
 * Distância até a margem, em pixels, para todo ponto do mundo.
 *
 * O terreno é uma grade de quadrados de dez; borrada e cortada ao meio, a
 * escadinha vira curva — e a margem passa a ser um lugar onde se pode medir
 * "a três pixels da água", que é o que a areia, a espuma e o raso precisam.
 */
function measure(
  plan: GroundPlan,
  paths: ReadonlyArray<ReadonlyArray<readonly [number, number]>>,
): Fields {
  const cols = Math.ceil(plan.width / FINE) + 1;
  const rows = Math.ceil(plan.height / FINE) + 1;
  let wet = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      wet[r * cols + c] = plan.isWater(c * FINE + FINE / 2, r * FINE + FINE / 2) ? 1 : 0;
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let sum = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const rr = Math.min(rows - 1, Math.max(0, r + dr));
            const cc = Math.min(cols - 1, Math.max(0, c + dc));
            sum += wet[rr * cols + cc]!;
          }
        }
        next[r * cols + c] = sum / 9;
      }
    }
    wet = next;
  }

  const FAR = 1e4;
  const spread = (seeds: (i: number) => number): Float32Array => {
    const field = new Float32Array(cols * rows);
    for (let i = 0; i < field.length; i++) field[i] = seeds(i);
    const relax = (i: number, c: number, r: number, dc: number, dr: number, cost: number): void => {
      const cc = c + dc;
      const rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) return;
      field[i] = Math.min(field[i]!, field[rr * cols + cc]! + cost);
    };
    const D = Math.SQRT2 * FINE;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        relax(i, c, r, -1, 0, FINE);
        relax(i, c, r, 0, -1, FINE);
        relax(i, c, r, -1, -1, D);
        relax(i, c, r, 1, -1, D);
      }
    }
    for (let r = rows - 1; r >= 0; r--) {
      for (let c = cols - 1; c >= 0; c--) {
        const i = r * cols + c;
        relax(i, c, r, 1, 0, FINE);
        relax(i, c, r, 0, 1, FINE);
        relax(i, c, r, 1, 1, D);
        relax(i, c, r, -1, 1, D);
      }
    }
    return field;
  };
  // O valor borrado diz a que fração de célula a margem está: sem ele a
  // distância andaria de cinco em cinco pixels.
  const toDry = spread((i) => (wet[i]! < 0.5 ? (wet[i]! > 0 ? (0.5 - wet[i]!) * -FINE : 0) : FAR));
  const toWet = spread((i) => (wet[i]! >= 0.5 ? (wet[i]! < 1 ? (wet[i]! - 0.5) * -FINE : 0) : FAR));
  const shore = new Float32Array(cols * rows);
  for (let i = 0; i < shore.length; i++) shore[i] = wet[i]! >= 0.5 ? toDry[i]! : -toWet[i]!;

  const pond = claimPonds(plan, wet, cols, rows);

  const onPath = new Uint8Array(cols * rows);
  for (const path of paths) {
    for (const [x, y] of path) {
      const c = Math.round(x / FINE);
      const r = Math.round(y / FINE);
      if (c >= 0 && r >= 0 && c < cols && r < rows) onPath[r * cols + c] = 1;
    }
  }
  return { cols, rows, shore, pond, path: spread((i) => (onPath[i] ? 0 : FAR)) };
}

/** Dá a cada lago o lugar onde está a maior parte dele, e estende isso à margem. */
function claimPonds(plan: GroundPlan, wet: Float32Array, cols: number, rows: number): Uint8Array {
  const pond = new Uint8Array(cols * rows);
  const seen = new Uint8Array(cols * rows);
  for (let start = 0; start < wet.length; start++) {
    if (wet[start]! < 0.5 || seen[start]) continue;
    const members = [start];
    const votes = new Map<number, number>();
    seen[start] = 1;
    for (let head = 0; head < members.length; head++) {
      const i = members[head]!;
      const c = i % cols;
      const r = (i - c) / cols;
      const biome = plan.biomeAt(c * FINE, r * FINE);
      votes.set(biome, (votes.get(biome) ?? 0) + 1);
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const next = rr * cols + cc;
        if (wet[next]! < 0.5 || seen[next]) continue;
        seen[next] = 1;
        members.push(next);
      }
    }
    const [owner] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]!;
    for (const i of members) pond[i] = owner + 1;
  }
  // A margem herda do lago dela, seis células para fora.
  for (let ring = 0; ring < 6; ring++) {
    const before = pond.slice();
    for (let i = 0; i < pond.length; i++) {
      if (before[i]) continue;
      const c = i % cols;
      pond[i] =
        (c > 0 ? before[i - 1] : 0) ||
        (c < cols - 1 ? before[i + 1] : 0) ||
        before[i - cols] ||
        before[i + cols] ||
        0;
    }
  }
  return pond;
}

/** Uma trilha que serpenteia do meio do campo até o coração de cada lugar. */
function walkPaths(plan: GroundPlan): Array<Array<readonly [number, number]>> {
  const rng = createRng(plan.seed ^ 0x7a11);
  const { width: w, height: h } = plan;
  return [
    [0.16, 0.16],
    [0.84, 0.16],
    [0.16, 0.84],
    [0.84, 0.84],
  ].map(([tx, ty]) => {
    const points: Array<readonly [number, number]> = [];
    let x = plan.hub.x;
    let y = plan.hub.y;
    let angle = Math.atan2(ty! * h - y, tx! * w - x) + rng.range(-0.5, 0.5);
    for (let i = 0; i < 900; i++) {
      const goal = Math.atan2(ty! * h - y, tx! * w - x);
      let turn = goal - angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      angle += turn * 0.05 + rng.range(-0.16, 0.16);
      // Trilha não atravessa lago: quem a fez foram pés. Desvia para o lado
      // que estiver seco.
      const wet = plan.wasWater ?? plan.isWater;
      const ahead = (a: number): boolean => wet(x + Math.cos(a) * 34, y + Math.sin(a) * 34);
      for (let tries = 0; tries < 12 && ahead(angle); tries++) {
        angle += (tries % 2 === 0 ? 1 : -1) * 0.28 * (tries + 1);
      }
      x += Math.cos(angle) * 4;
      y += Math.sin(angle) * 4;
      if (x < 20 || y < 20 || x > w - 20 || y > h - 20) break;
      points.push([x, y]);
      if (Math.hypot(tx! * w - x, ty! * h - y) < 95) break;
    }
    return points;
  });
}

/** Um retângulo do MUNDO que mudou. */
export interface GroundPatch {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** O pedaço do desenho que foi refeito, em pixels dele. */
export interface PaintedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GroundPainter {
  readonly art: GroundArt;
  /**
   * REFAZ SÓ O PEDAÇO QUE MUDOU.
   *
   * O chão inteiro custa meio segundo, e meio segundo de tela parada a cada
   * pá de terra não é cavar um lago, é esperar um lago. Só a vizinhança do
   * buraco muda: a margem, a areia, a espuma. O resto do mundo já está pintado.
   */
  repaint(patch: GroundPatch): PaintedRect;
}

export const paintGround = (plan: GroundPlan): GroundArt => createGroundPainter(plan).art;

/** Até onde uma margem nova muda o desenho em volta dela, em pixels de mundo. */
const RIPPLE_OUT = 46;

export function createGroundPainter(plan: GroundPlan): GroundPainter {
  const { width: W, height: H } = plan;
  const S = GROUND_PIXEL;
  const originX = -(H + SKIRT * 2);
  const originY = -SKIRT - 4;
  const cw = Math.ceil((W + H + SKIRT * 4) / S);
  const ch = Math.ceil(((W + H) / 2 + SKIRT * 2 + CLIFF + 10) / S);
  const base: Raster = { width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) };
  const bed: Raster = { width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) };
  const water = Array.from({ length: WATER_FRAMES }, () => ({
    width: cw,
    height: ch,
    data: new Uint8ClampedArray(cw * ch * 4),
  }));

  // As trilhas são de quando o mundo nasceu. Refeitas a cada cavada, elas
  // mudariam de lugar do outro lado do jardim.
  const paths = walkPaths(plan);
  let fields = measure(plan, paths);
  const noise = makeNoise(plan.seed ^ 0x60a1);
  const rough = makeNoise(plan.seed ^ 0x1dea);

  const sample = (field: Float32Array, x: number, y: number): number => {
    const fx = Math.min(fields.cols - 1.001, Math.max(0, x / FINE - 0.5));
    const fy = Math.min(fields.rows - 1.001, Math.max(0, y / FINE - 0.5));
    const c = Math.floor(fx);
    const r = Math.floor(fy);
    const tx = fx - c;
    const ty = fy - r;
    const i = r * fields.cols + c;
    const top = field[i]! + (field[i + 1]! - field[i]!) * tx;
    const bottom =
      field[i + fields.cols]! + (field[i + fields.cols + 1]! - field[i + fields.cols]!) * tx;
    return top + (bottom - top) * ty;
  };

  const put = (target: Raster, i: number, rgb: number, alpha = 255): void => {
    target.data[i] = (rgb >> 16) & 255;
    target.data[i + 1] = (rgb >> 8) & 255;
    target.data[i + 2] = rgb & 255;
    target.data[i + 3] = alpha;
  };
  const mix = (a: number, b: number, t: number): number => {
    const k = clamp01(t);
    const m = (s: number): number =>
      Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
    return (m(16) << 16) | (m(8) << 8) | m(0);
  };
  /** Escolhe um dos quatro tons com pontilhado na passagem de um para o outro. */
  const tone = (tones: Tones, value: number, X: number, Y: number): number => {
    const v = clamp01(value) * 3;
    const low = Math.floor(v);
    // Só pontilha na PASSAGEM. Pontilhando o caminho inteiro, o chão todo vira
    // uma tela de xadrez miúdo e nenhum tom chega a existir sozinho.
    const blend = (v - low - 0.5) * 2.6 + 0.5;
    return tones[Math.min(3, low + (blend > BAYER[(Y & 3) * 4 + (X & 3)]! ? 1 : 0))]!;
  };

  /** Última linha de terra de cada coluna, e de que lugar ela era. */
  const edgeY = new Int32Array(cw).fill(-1);
  const edgeBiome = new Uint8Array(cw);

  const TAU = Math.PI * 2;
  const paint = (fromX: number, fromY: number, toX: number, toY: number, again: boolean): void => {
    for (let Y = fromY; Y < toY; Y++) {
      const isoY = originY + (Y + 0.5) * S;
      for (let X = fromX; X < toX; X++) {
        const isoX = originX + (X + 0.5) * S;
        const x = isoY + isoX / 2;
        const y = isoY - isoX / 2;
        const i = (Y * cw + X) * 4;

        // --- A borda do mundo ---------------------------------------------
        const qx = Math.max(-x, x - W, 0);
        const qy = Math.max(-y, y - H, 0);
        const out = Math.hypot(qx, qy);
        if (out > SKIRT) continue;
        if (out > 0 && out > 27 + noise(x * 0.018, y * 0.018) * 20 + rough(x * 0.07, y * 0.07) * 9)
          continue;

        edgeY[X] = Y;
        if (again) {
          // Onde era terra pode ser água agora: o que havia ali sai antes.
          base.data.fill(0, i, i + 4);
          bed.data.fill(0, i, i + 4);
          for (const frame of water) frame.data.fill(0, i, i + 4);
        }
        const jitter = 26;
        const bx = x + rough(x * 0.035 + 9, y * 0.035) * jitter + (hash(X, Y, 3) - 0.5) * 12;
        const by = y + rough(x * 0.035, y * 0.035 + 21) * jitter + (hash(X, Y, 4) - 0.5) * 12;
        const biome = plan.biomeAt(bx, by);
        edgeBiome[X] = biome;

        const shore = out > 0 ? -40 : sample(fields.shore, x, y);
        const claimed =
          out > 0
            ? 0
            : fields.pond[
                Math.min(fields.rows - 1, Math.round(y / FINE)) * fields.cols +
                  Math.min(fields.cols - 1, Math.round(x / FINE))
              ]!;
        const lake = claimed > 0 ? claimed - 1 : biome;

        // --- Água ----------------------------------------------------------
        if (shore > 0) {
          const tones = WATER[lake]!;
          // O barranco do lado de lá: a terra é mais alta que a água, e de quem
          // olha de frente só se vê a parede do fundo.
          const bankY = y - 5;
          const bankX = x - 5;
          if (sample(fields.shore, bankX, bankY) <= 0) {
            const soil = SOIL[lake]!;
            const deep = sample(fields.shore, x - 2.5, y - 2.5) > 0;
            put(base, i, mix(soil, 0x1d1a2c, deep ? 0.45 : 0.16));
            continue;
          }
          const shade = sample(fields.shore, x - 10, y - 10) <= 0 ? 0.24 : 0;
          const swell = noise(x * 0.03, y * 0.03) * 7;
          const depth = 1 - clamp01((shore + swell * 0.5 - 2) / 34);
          put(bed, i, mix(tone(tones, depth, X, Y), 0x16284a, shade));

          for (let f = 0; f < WATER_FRAMES; f++) {
            const phase = (f / WATER_FRAMES) * TAU;
            const drift = rough(x * 0.05, y * 0.05) * TAU;
            if (shore < 2.6 + Math.sin(phase + drift) * 1.7) {
              put(water[f]!, i, 0xffffff, 150);
              continue;
            }
            // Risquinhos deitados, cada trecho no seu tempo. Um lago que pisca
            // inteiro junto é uma bandeira.
            const row = Math.floor(isoY / 7);
            const cell = Math.floor((isoX + row * 13) / 16);
            const own = hash(cell, row, 11);
            if (own > 0.42) continue;
            const lit = (Math.floor(own * 97) + f) % WATER_FRAMES;
            if (lit > 1) continue;
            const local = (isoX + row * 13) / 16 - cell;
            const start = hash(cell, row, 12) * 0.5;
            const long = lit === 0 ? 0.44 : 0.22;
            const line = Math.floor((isoY - row * 7) / S);
            if (line === 1 && local > start && local < start + long) {
              put(water[f]!, i, tones[3], lit === 0 ? 170 : 105);
            }
          }
          continue;
        }

        // --- Terra ----------------------------------------------------------
        const tones = GROUND[biome]!;
        const land = -shore;
        const broad = noise(x * 0.0085, y * 0.0085);
        const patch = rough(x * 0.028, y * 0.028);
        const grain = hash(X, Y, 1);
        let value = 0.5 + broad * 0.62 + patch * 0.3;

        if (biome === BIOME.desert) {
          // Ondas de areia: o vento passou, e passou numa direção só.
          const wave = Math.sin((x * 0.35 + y) * 0.13 + noise(x * 0.012, y * 0.012) * 9);
          value = 0.55 + broad * 0.35 + (wave > 0.72 ? 0.34 : wave < -0.8 ? -0.3 : 0);
        } else if (biome === BIOME.snow) {
          value = 0.72 + broad * 0.45 + rough(x * 0.014, y * 0.05) * 0.36;
        } else if (biome === BIOME.wetland) {
          value = 0.45 + broad * 0.5 + patch * 0.5;
        }
        let rgb = tone(tones, value, X, Y);

        // O grão de cada lugar: pontinhos que o olho não lê um a um, e sente falta
        // quando não estão.
        if (biome === BIOME.meadow) {
          if (grain < 0.03) rgb = tones[Math.min(3, Math.floor(clamp01(value) * 3) + 1)]!;
          else if (grain > 0.972) rgb = tones[Math.max(0, Math.floor(clamp01(value) * 3) - 1)]!;
          if (grain > 0.4992 && grain < 0.5)
            rgb = [0xffffff, 0xffe27a, 0xf3a6c4][Math.floor(hash(X, Y, 8) * 3)]!;
        } else if (biome === BIOME.forest) {
          const litter = rough(x * 0.05 + 40, y * 0.05);
          if (litter > 0.3) rgb = mix(rgb, grain < 0.5 ? 0x6b5230 : 0x54492c, 0.55);
          if (litter > 0.22 && grain < 0.1) rgb = grain < 0.04 ? 0x9a6a38 : 0x7d5a30;
          else if (grain > 0.97) rgb = tones[3];
        } else if (biome === BIOME.snow) {
          if (grain > 0.9965) rgb = 0xffffff;
          else if (grain < 0.004) rgb = 0x9ab6d8;
        } else if (biome === BIOME.desert) {
          if (grain < 0.006) rgb = 0xb98548;
          else if (grain > 0.994) rgb = 0xfff0c4;
        } else {
          const mud = rough(x * 0.032 + 70, y * 0.032);
          if (mud > 0.2) rgb = mix(rgb, mud > 0.34 ? 0x4d4532 : 0x5c5238, grain < 0.8 ? 0.72 : 0.3);
          if (grain > 0.985) rgb = 0x9bb868;
        }

        // --- Trilha ----------------------------------------------------------
        const path = out > 0 ? 99 : sample(fields.path, x, y) + patch * 7 + (grain - 0.5) * 3;
        if (path < 11 && land > 12) {
          const [dark, light] = PATH[biome]!;
          rgb =
            path > 8.4
              ? mix(rgb, dark, 0.55)
              : tone([dark, dark, light, light], 0.5 + patch * 0.9, X, Y);
          if (path < 8 && grain > 0.985) rgb = mix(light, 0xffffff, 0.35);
        }

        // --- Beira d'água ------------------------------------------------------
        const reach = 15 + patch * 9 + broad * 6;
        if (land < reach) {
          const [wet, dry, pale] = SHORE[lake]!;
          rgb = land < 4.5 ? wet : land < 7 && (X + Y) % 2 === 0 ? wet : dry;
          if (land > reach - 3.4)
            rgb =
              lake === BIOME.snow
                ? mix(dry, 0xffffff, 0.5)
                : mix(tones[0], dry, grain < 0.4 ? 0.7 : 0.15);
          else if (grain > 0.9) rgb = pale;
        } else if (land < reach + 3 && biome !== BIOME.snow && biome !== BIOME.desert) {
          rgb = tones[0];
        }

        // A quina: o último palmo de terra escurece antes do abismo.
        if (out > 0) rgb = mix(rgb, tones[0], clamp01((out - 12) / 26) * 0.6);
        put(base, i, rgb);
      }
    }
  };
  paint(0, 0, cw, ch, false);

  // --- O PENHASCO -------------------------------------------------------------
  // Só existe na frente: os dois lados de cima da ilha são vistos de topo.
  const half = cw / 2;
  for (let X = 0; X < cw; X++) {
    const top = edgeY[X]!;
    if (top < 0) continue;
    const biome = edgeBiome[X]!;
    // A costa é irregular, e às vezes uma coluna sai da terra e volta. Esse vão
    // é barranco, não céu.
    let started = false;
    for (let Y = 0; Y < top; Y++) {
      const i = (Y * cw + X) * 4;
      if (base.data[i + 3]! > 0 || bed.data[i + 3]! > 0) started = true;
      else if (started) put(base, i, mix(SOIL[biome]!, 0x241a24, 0.3));
    }
    const middle = 1 - Math.abs(X - half) / half;
    const jag = noise(X * 0.045, 3) * 0.5 + rough(X * 0.16, 9) * 0.32;
    const tall = Math.max(5, ((26 + Math.pow(middle, 0.75) * 128) * (1 + jag * 0.62)) / S);
    const [dark, mid, light] = ROCK[biome]!;
    const lit = X < half;
    const vine = hash(X, 1, 21) > 0.86 ? 4 + hash(X, 2, 21) * 15 : hash(X, 1, 22) * 3.4;
    const grass = GROUND[biome]!;
    for (let t = 1; t < tall; t++) {
      const Y = top + t;
      if (Y >= ch) break;
      const i = (Y * cw + X) * 4;
      let rgb: number;
      if (t <= vine) rgb = t < vine - 1.5 ? grass[0] : mix(grass[0], 0x1c2a2a, 0.35);
      else if (t < 7 + rough(X * 0.09, 40) * 3) {
        rgb = mix(SOIL[biome]!, 0x241a24, (hash(X, Y, 23) < 0.2 ? 0.32 : 0.14) + (lit ? 0 : 0.18));
      } else {
        // Facetas: a rocha é cortada em planos verticais, cada um com a sua luz.
        const facet = rough(X * 0.075 + t * 0.016, 60 + t * 0.03);
        const strata = rough(X * 0.02, t * 0.2 + 90);
        const v = facet + strata * 0.35 + (lit ? 0.16 : -0.2);
        rgb = v > 0.16 ? light : v > -0.14 ? mid : dark;
        if (Math.abs(facet) < 0.018) rgb = mix(dark, 0x1c1828, 0.4);
        // Quanto mais fundo, mais do céu ela pega.
        rgb = mix(rgb, 0x6c86b4, clamp01(t / tall - 0.35) * 0.62);
      }
      put(base, i, rgb);
    }
  }

  return {
    art: { bed, base, water, originX, originY },
    repaint({ x1, y1, x2, y2 }) {
      fields = measure(plan, paths);
      // O retângulo do mundo vira um losango no desenho; repinta-se a caixa dele.
      const left = x1 - RIPPLE_OUT - (y2 + RIPPLE_OUT);
      const right = x2 + RIPPLE_OUT - (y1 - RIPPLE_OUT);
      const top = (x1 + y1) / 2 - RIPPLE_OUT;
      const bottom = (x2 + y2) / 2 + RIPPLE_OUT;
      const fromX = Math.max(0, Math.floor((left - originX) / S));
      const fromY = Math.max(0, Math.floor((top - originY) / S));
      const toX = Math.min(cw, Math.ceil((right - originX) / S));
      const toY = Math.min(ch, Math.ceil((bottom - originY) / S));
      paint(fromX, fromY, toX, toY, true);
      return { x: fromX, y: fromY, width: toX - fromX, height: toY - fromY };
    },
  };
}
