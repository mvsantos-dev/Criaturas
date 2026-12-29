import {
  BIOME,
  BUSH,
  ROCK,
  TREE,
  createRng,
  tileCenterX,
  tileCenterY,
  tileColOf,
  tileCols,
  tileRowOf,
  tileRows,
  TILE,
  type Rng,
} from '@core';
import { defineResource } from '@engine';
import { biomeAt, type BiomeMap } from './biomes';
import { isWaterAt, type Terrain } from './terrain';

/**
 * O que pode ocupar uma casa do tabuleiro.
 *
 * O computador é o único item ARTIFICIAL do jardim — a máquina que ensina
 * palavras. Ele entra aqui, junto das árvores e pedras, porque no tabuleiro ele
 * é a mesma coisa que elas: ocupa uma casa, tem sombra, e o jogador pode pegá-lo
 * e mudá-lo de lugar. Onde ele fica é decisão de quem joga — perto do lago, no
 * meio do ninho, longe de tudo — e isso muda quem aprende a falar.
 */
export type SceneryKind = 'tree' | 'rock' | 'bush' | 'computer';

export interface SceneryPiece {
  kind: SceneryKind;
  /**
   * A casa do tabuleiro. É ela que manda — `x`/`y` são sempre o centro dela.
   * Guardar as duas coisas é redundância proposital: o resto do jogo (frutas
   * caindo, sombra, memória de lugar) pensa em pixels, e converter a cada
   * consulta só espalharia a mesma conta por quinze arquivos.
   */
  col: number;
  row: number;
  x: number;
  y: number;
  /** Só árvores: tempo até soltar a próxima fruta madura. */
  fruitTimer: number;
  /** Só o computador: a palavra que está na tela agora. */
  word: number;
  /** Só o computador: segundos até a tela apagar. */
  wordTimer: number;
  /** Só o computador, e só depois de usado (ver `simulation/computer`). */
  auto?: boolean;
  /** Segundos em que a palavra escolhida por você não é trocada. */
  pinned?: number;
  /** Segundos até alguém apertar de novo; e até a máquina acabar de falar. */
  turn?: number;
  hush?: number;
  /** Quantas vezes já disse esta palavra. */
  times?: number;
  /** Variante visual: árvore comum, florida, frutífera ou com ninho. */
  variant: number;
  /**
   * 0 a 1. Nasce em 1 — o jardim já começa crescido. Só o que o JOGADOR planta
   * começa pequeno, e é isso que dá sentido a plantar: a muda demora, e quem
   * plantou volta para ver.
   */
  growth: number;
}

/**
 * Cenário do mundo. Deixou de ser enfeite do renderer para virar conteúdo do
 * mundo: árvores precisam existir de verdade para produzirem frutas.
 */
export const SceneryResource = defineResource<SceneryPiece[]>('Scenery');

/**
 * Fração das casas com alguma coisa em cima.
 *
 * Num tabuleiro, densidade se escreve assim — "uma casa em cada cinco" — e não
 * como uma contagem por área. A conta passa a valer para qualquer tamanho de
 * mundo sem nenhuma regra de três.
 */
const OCCUPANCY = 0.28;
/** Chance de uma casa de margem receber árvore ou moita (o reflexo mora aí). */
const SHORE_CHANCE = 0.5;

/** Uma casa serve se estiver dentro do mundo e inteira em terra firme. */
export function tileOnLand(terrain: Terrain, col: number, row: number): boolean {
  const x0 = col * TILE;
  const y0 = row * TILE;
  // A última fila pode passar da borda (as casas arredondam para cima). Uma
  // árvore com o pé fora do mundo não existe para ninguém: fica de fora.
  if (
    tileCenterX(col) >= terrain.cols * terrain.cellSize ||
    tileCenterY(row) >= terrain.rows * terrain.cellSize
  ) {
    return false;
  }
  // Amostra 3×3 dentro da casa: a grade do terreno é de 10px, então cinco
  // pontos deixariam passar uma língua de água entrando pelo canto.
  for (let sy = 0; sy < 3; sy++) {
    for (let sx = 0; sx < 3; sx++) {
      const x = x0 + ((sx + 0.5) / 3) * TILE;
      const y = y0 + ((sy + 0.5) / 3) * TILE;
      if (isWaterAt(terrain, x, y)) return false;
    }
  }
  return true;
}

/** O que está naquela casa, se houver algo. */
export function pieceAtTile(
  scenery: readonly SceneryPiece[],
  col: number,
  row: number,
): SceneryPiece | null {
  for (const piece of scenery) if (piece.col === col && piece.row === row) return piece;
  return null;
}

/** Casa de um ponto qualquer do mundo. */
export const tileAt = (x: number, y: number): { col: number; row: number } => ({
  col: tileColOf(x),
  row: tileRowOf(y),
});

/** Planta a peça numa casa: posição e casa andam sempre juntas. */
export function placeOnTile(piece: SceneryPiece, col: number, row: number): void {
  piece.col = col;
  piece.row = row;
  piece.x = tileCenterX(col);
  piece.y = tileCenterY(row);
}

/** Cria uma peça já plantada na casa indicada. */
export function makePiece(
  kind: SceneryKind,
  col: number,
  row: number,
  variant: number,
  fruitTimer: number,
  growth = 1,
): SceneryPiece {
  return {
    kind,
    col,
    row,
    x: tileCenterX(col),
    y: tileCenterY(row),
    fruitTimer,
    variant,
    growth,
    word: 0,
    wordTimer: 0,
  };
}

/**
 * Põe o computador no jardim.
 *
 * Uma máquina só, e no MEIO do mundo — não porque o centro seja bonito, mas
 * porque ele é o lugar que toda criatura acaba atravessando. Se a máquina
 * nascesse num canto, a espécie inteira poderia viver e morrer sem nunca
 * esbarrar nela, e a linguagem seria um sistema que existe e nunca acontece.
 *
 * A partir daí quem manda é o jogador: o computador se arrasta como qualquer
 * peça, e mudá-lo de lugar é decidir quem vai aprender a falar.
 */
export function placeComputer(
  pieces: SceneryPiece[],
  terrain: Terrain,
  width: number,
  height: number,
  /** Casas em volta do meio que são de outra coisa — a cerejeira, por exemplo. */
  keepOut = 0,
): SceneryPiece | null {
  const cols = tileCols(width);
  const rows = tileRows(height);
  const midCol = (cols - 1) / 2;
  const midRow = (rows - 1) / 2;

  // A mesma regra de vizinhança do resto do tabuleiro: nada encosta em nada.
  // A máquina não é exceção — encostada numa árvore ela vira parede, e ainda
  // por cima uma parede onde as criaturas precisam parar para ler.
  const free = (col: number, row: number): boolean =>
    tileOnLand(terrain, col, row) && !pieceAtTile(pieces, col, row);
  const isolated = (col: number, row: number): boolean =>
    !pieceAtTile(pieces, col - 1, row) &&
    !pieceAtTile(pieces, col + 1, row) &&
    !pieceAtTile(pieces, col, row - 1) &&
    !pieceAtTile(pieces, col, row + 1);

  // O mundo é visto de quina: o que está nas casas de baixo tampa as de cima. Uma
  // árvore na frente da máquina a esconderia inteira, e ninguém clica no que não vê.
  const hiddenBy = (col: number, row: number): number =>
    pieces.filter(
      (piece) =>
        piece.kind === 'tree' &&
        piece.col >= col &&
        piece.row >= row &&
        piece.col + piece.row - col - row <= 6 &&
        Math.abs(piece.col - col - (piece.row - row)) <= 2,
    ).length;

  /**
   * A casa livre mais próxima do centro, exigindo ou não vizinhança limpa — e, das
   * que servem, a que se vê de longe e fica do lado onde o primeiro ovo está.
   */
  const search = (demanding: boolean): { col: number; row: number } | null => {
    let best: { col: number; row: number; score: number } | null = null;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (!free(col, row)) continue;
        if (demanding && !isolated(col, row)) continue;
        const distance = Math.hypot(col - midCol, row - midRow);
        if (distance < keepOut) continue;
        const score =
          distance + hiddenBy(col, row) * 4 + Math.hypot(col - midCol - 1, row - midRow - 1) * 0.6;
        if (!best || score < best.score) best = { col, row, score };
      }
    }
    return best;
  };

  // Duas passadas: a casa ideal é livre E isolada; se o jardim estiver cheio
  // demais para isso, aceita-se qualquer casa livre — melhor uma máquina
  // apertada entre duas árvores que um mundo sem linguagem nenhuma.
  const best = search(true) ?? search(false);
  if (!best) return null;

  const machine = makePiece('computer', best.col, best.row, 0, 0);
  pieces.push(machine);
  return machine;
}

/**
 * O QUE NASCE EM CADA LUGAR.
 *
 * Pesos, não receitas: a mata é cheia e o deserto é quase vazio, mas nos dois
 * há árvore — porque é das árvores que cai fruta, e um lugar sem fruta não é
 * difícil, é morto.
 */
interface Flora {
  /** Fração das casas ocupadas. */
  occupancy: number;
  tree: readonly number[];
  bush: readonly number[];
  rock: readonly number[];
  /** Sorteio do que a casa recebe. */
  kinds: readonly SceneryKind[];
}
const FLORA: Record<number, Flora> = {
  [BIOME.meadow]: {
    occupancy: 0.2,
    tree: [TREE.oak, TREE.fruitOak, TREE.fruitOak, TREE.birch],
    bush: [BUSH.green, BUSH.green, BUSH.redMushroom],
    rock: [ROCK.gray],
    kinds: ['tree', 'tree', 'bush', 'bush', 'rock'],
  },
  [BIOME.forest]: {
    occupancy: 0.8,
    tree: [TREE.oak, TREE.oak, TREE.fruitOak, TREE.pine, TREE.pine, TREE.birch],
    bush: [BUSH.fern, BUSH.fern, BUSH.redMushroom, BUSH.blueMushroom],
    rock: [ROCK.mossy],
    kinds: ['tree', 'tree', 'tree', 'bush', 'bush', 'rock'],
  },
  [BIOME.snow]: {
    occupancy: 0.4,
    tree: [TREE.snowyPine, TREE.snowyPine, TREE.snowyPine, TREE.deadwood],
    bush: [BUSH.snowy],
    rock: [ROCK.snowy, ROCK.snowy, ROCK.crystal],
    kinds: ['tree', 'tree', 'tree', 'rock', 'bush'],
  },
  [BIOME.desert]: {
    occupancy: 0.27,
    tree: [TREE.cactus, TREE.cactus, TREE.cactus, TREE.deadwood],
    bush: [BUSH.agave, BUSH.dry],
    rock: [ROCK.sandstone],
    kinds: ['tree', 'tree', 'rock', 'bush', 'bush'],
  },
  [BIOME.wetland]: {
    occupancy: 0.44,
    tree: [TREE.willow, TREE.willow, TREE.willow, TREE.deadwood],
    bush: [BUSH.fern, BUSH.blueMushroom, BUSH.green],
    rock: [ROCK.mossy],
    kinds: ['tree', 'tree', 'bush', 'bush', 'rock'],
  },
};
/** À beira d'água do deserto só há uma árvore possível. */
const OASIS_TREE = TREE.palm;
/** Casas em volta da cerejeira que ficam vazias: ela é para ser vista de longe. */
export const LANDMARK_CLEARING = 2;

/** O que se planta neste ponto — a semente que o jogador enterra pergunta isto. */
export function treeVariantFor(
  biomes: BiomeMap | null,
  x: number,
  y: number,
  dice: number,
): number {
  if (!biomes) return TREE.fruitOak + 1;
  const { tree } = FLORA[biomeAt(biomes, x, y)]!;
  // Ninguém planta uma árvore morta.
  const alive = tree.filter((variant) => variant !== TREE.deadwood);
  return alive[Math.floor(dice * alive.length) % alive.length]!;
}

export function generateScenery(
  terrain: Terrain,
  width: number,
  height: number,
  seed: number,
  biomes?: BiomeMap,
): SceneryPiece[] {
  const rng: Rng = createRng(seed ^ 0x51ce7e);
  const cols = tileCols(width);
  const rows = tileRows(height);
  const taken = new Uint8Array(cols * rows);
  const pieces: SceneryPiece[] = [];

  /**
   * O que há na casa. Fora do tabuleiro não há NADA — e é importante que seja
   * assim: se o lado de fora contasse como ocupado, a fila inteira de casas da
   * borda seria descartada pela regra de vizinhança abaixo, e o jardim
   * nasceria com uma moldura vazia de dois metros em volta.
   */
  const occupied = (col: number, row: number): boolean =>
    col >= 0 && row >= 0 && col < cols && row < rows && taken[row * cols + col] === 1;

  /**
   * Nada encosta em nada.
   *
   * Sem esta regra o sorteio junta três árvores em L e o jardim ganha um muro
   * de mata onde ninguém passa nem enxerga. Vizinhança livre é o que faz o
   * tabuleiro parecer plantado e não derramado.
   */
  const isolated = (col: number, row: number): boolean =>
    !occupied(col - 1, row) &&
    !occupied(col + 1, row) &&
    !occupied(col, row - 1) &&
    !occupied(col, row + 1);

  const place = (kind: SceneryKind, col: number, row: number, shore = false): void => {
    let variant = rng.int(4);
    if (biomes && kind !== 'computer') {
      const biome = biomeAt(biomes, tileCenterX(col), tileCenterY(row));
      variant =
        shore && kind === 'tree' && biome === BIOME.desert
          ? OASIS_TREE
          : rng.pick(FLORA[biome]![kind]);
    }
    pieces.push(makePiece(kind, col, row, variant, rng.range(8, 40)));
    taken[row * cols + col] = 1;
  };
  /** O que o lugar daquela casa costuma receber; sem biomas, vale a regra antiga. */
  const floraOf = (col: number, row: number): Flora | null =>
    biomes ? FLORA[biomeAt(biomes, tileCenterX(col), tileCenterY(row))]! : null;

  // ---- A cerejeira --------------------------------------------------------
  // Uma só, no meio do campo, sozinha. Todo lugar de que se tem saudade tem uma
  // árvore que é DAQUELE lugar; esta é a deste. A primeira nasce à sombra dela.
  if (biomes) {
    const col = Math.floor(cols / 2);
    const row = Math.floor(rows / 2);
    if (tileOnLand(terrain, col, row)) {
      pieces.push(makePiece('tree', col, row, TREE.cherry, 20));
      for (let r = row - LANDMARK_CLEARING; r <= row + LANDMARK_CLEARING; r++) {
        for (let c = col - LANDMARK_CLEARING; c <= col + LANDMARK_CLEARING; c++) {
          if (c >= 0 && r >= 0 && c < cols && r < rows) taken[r * cols + c] = 1;
        }
      }
    }
  }

  // ---- Primeiro a margem -----------------------------------------------
  // A copa debruçada sobre a água é o que aparece de cabeça para baixo nela.
  // Deixar isso ao acaso quase nunca acontece: o lago fica cercado de nada e o
  // reflexo não tem o que refletir. Por isso a margem escolhe antes.
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols; col++) {
      if (occupied(col, row) || !tileOnLand(terrain, col, row)) continue;
      if (tileOnLand(terrain, col, row + 1)) continue; // a casa da frente não é água
      if (!isolated(col, row)) continue;
      if (!rng.chance(SHORE_CHANCE)) continue;
      place(rng.chance(0.65) ? 'tree' : 'bush', col, row, true);
    }
  }

  // ---- Depois o resto do jardim ----------------------------------------
  const kinds: SceneryKind[] = ['tree', 'tree', 'tree', 'rock', 'bush'];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (occupied(col, row) || !tileOnLand(terrain, col, row)) continue;
      if (!isolated(col, row)) continue;
      const flora = floraOf(col, row);
      if (!rng.chance(flora?.occupancy ?? OCCUPANCY)) continue;
      place(rng.pick(flora?.kinds ?? kinds), col, row);
    }
  }

  return pieces;
}
