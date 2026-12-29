import { blend } from './color';
import { FACE } from './faces';
import { STAGE, STANDING_STANCE, drawFigure, type Put } from './figure';
import type { Look } from './look';

/**
 * O OVO DE CADA UM.
 *
 * A casca é a primeira coisa que o jogador vê de uma criatura, e ela já conta:
 * a cor vem do corpo que está lá dentro, as pintas vêm da cor das manchas. Quem
 * presta atenção aprende a adivinhar — e errar também é bom.
 *
 * Seis quadros: inteiro, três de rachadura, a tampa levantando e, por fim, ela
 * espiando da casca aberta — já com as próprias orelhas.
 *
 * Mora no kernel ao lado da figura, e pelo mesmo motivo: o jardim e o retrato
 * mostram o MESMO ovo.
 */

/**
 * Fração da espera em que a casca começa a rachar.
 *
 * Até os últimos vinte por cento o ovo é só um ovo. A rachadura tem de ser
 * NOTÍCIA: um ovo que racha desde o primeiro segundo não avisa nada.
 *
 * O RELÓGIO é da simulação e a ANIMAÇÃO é de quem desenha; este número é o que
 * as duas precisam saber juntas. Duas cópias dele seriam uma delas esperando
 * para ficar errada.
 */
export const EGG_CRACK_AT = 0.8;

export const EGG_W = 20;
export const EGG_H = 24;
export const EGG_FRAMES = 6;

/** Largura de cada linha da casca, de cima para baixo. É ela que dá o ovo. */
const ROWS = [4, 6, 8, 10, 10, 12, 12, 12, 14, 14, 14, 14, 14, 12, 12, 10, 6];
const TOP = 5;
const SPLIT = TOP + 7;

/** O risco da rachadura: a altura dele em cada coluna, em ziguezague. */
const CRACK = [0, 1, 1, 0, -1, -1, 0, 1, 2, 1, 0, -1, 0, 1];
const crackAt = (x: number): number => SPLIT + CRACK[(x - 3 + CRACK.length) % CRACK.length]!;

const GAP = 0x241a12;
const CREAM = 0xfff3dc;

export function drawEgg(put: Put, look: Look, frame: number): void {
  const shell = blend(look.body, CREAM, 0.58);
  const shade = blend(shell, look.body, 0.45);
  const shine = blend(shell, 0xffffff, 0.75);
  const spot = blend(look.mark, CREAM, 0.12);
  const crack = blend(look.body, GAP, 0.7);

  // As pintas são sorteadas pela cor, não por um gerador: a mesma criatura tem
  // sempre a mesma casca, e irmãos de cores vizinhas têm cascas parecidas.
  let seed = (look.body ^ (look.mark << 3) ^ (look.cloth << 1)) >>> 0;
  const next = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return (seed >>> 16) / 65536;
  };
  const spots = Array.from({ length: 6 }, (_, i) => ({
    x: 4 + next() * 12,
    y: TOP + 2 + i * 2.4 + next() * 1.5,
    r: 0.9 + next() * 1.2,
  }));

  // Quem vai nascer rara já brilha na casca. Só um pouco: é para desconfiar.
  const glints = look.rare
    ? [
        [6, TOP + 4],
        [12, TOP + 7],
        [8, TOP + 12],
      ]
    : [];

  const open = frame === 5;
  const lifted = frame === 4 ? 2 : 0;

  if (open) {
    // Ela, da testa para cima, atrás da borda quebrada.
    const dx = 4 - STANDING_STANCE.headX;
    const dy = SPLIT - 4 - STANDING_STANCE.headY;
    drawFigure(
      (x, y, rgb) => {
        if (y + dy < crackAt(x + dx) || x + dx < 3 || x + dx > 16) put(x + dx, y + dy, rgb);
      },
      { ...STANDING_STANCE, height: STANDING_STANCE.headY + 6 },
      { look: { ...look, tail: 0 }, stage: STAGE.baby, frame: 0, face: FACE.surprised },
    );
  }

  ROWS.forEach((width, row) => {
    const x0 = (EGG_W - width) / 2;
    for (let i = 0; i < width; i++) {
      const x = x0 + i;
      const y = TOP + row;
      const above = y < crackAt(x);
      if (open && above) continue;
      let rgb = shell;
      // Uma sombra só, na beira de baixo, e dois pixels de brilho em cima.
      if (row >= ROWS.length - 2 || i >= width - 2) rgb = shade;
      if (spots.some((s) => Math.hypot(x - s.x, y - s.y) < s.r)) rgb = spot;
      if ((row === 3 || row === 4) && i === 2) rgb = shine;
      if (glints.some(([gx, gy]) => Math.abs(x - gx!) + Math.abs(y - gy!) <= 1)) rgb = 0xffffff;
      put(x, y - (above ? lifted : 0), rgb);
    }
  });
  if (open) return;

  // A rachadura cresce de um quadro para o outro, a partir do meio.
  const reach = frame === 1 ? 3 : frame === 2 ? 5 : frame >= 3 ? 7 : 0;
  if (reach === 0) return;
  for (let x = 3; x < EGG_W - 3; x++) {
    if (Math.abs(x - 9.5) > reach) continue;
    put(x, crackAt(x), frame === 4 ? GAP : crack);
    if (frame === 4) put(x, crackAt(x) - 1, GAP);
  }
  if (frame >= 3) {
    put(9, SPLIT + 2, crack);
    put(10, SPLIT + 3, crack);
    put(6, SPLIT - 2 - lifted, crack);
  }
  // Dois olhos no escuro da fresta.
  if (frame === 4) for (const x of [7, 12]) put(x, crackAt(x) - 1, 0xffffff);
}

/** Qual quadro mostrar, dado o quanto falta para romper. */
export function eggFrameAt(progress: number, crackAt = EGG_CRACK_AT): number {
  if (progress < crackAt) return 0;
  const t = (progress - crackAt) / (1 - crackAt);
  return 1 + Math.min(EGG_FRAMES - 2, Math.floor(t * (EGG_FRAMES - 1)));
}
