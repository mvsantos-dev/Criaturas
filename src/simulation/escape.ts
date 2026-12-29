import { clamp } from '@core';

/**
 * PARA ONDE FUGIR QUANDO O MUNDO ACABA.
 *
 * Fugir é ir para o lado oposto do perigo, e isso bastava no meio do jardim. Na borda
 * o lado oposto é fora do mapa: ela corria CONTRA a beirada, sem sair do lugar, e quem
 * a perseguia batia até cansar. Encurralada, um bicho de verdade não empurra a parede —
 * corre ao longo dela, para o lado que tem mais chão.
 */
const EDGE = 30;

export function escapeTo(
  x: number,
  y: number,
  wantedX: number,
  wantedY: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const inside = (px: number, py: number): boolean =>
    px >= EDGE && py >= EDGE && px <= width - EDGE && py <= height - EDGE;
  if (inside(wantedX, wantedY)) return { x: wantedX, y: wantedY };
  const dx = wantedX - x;
  const dy = wantedY - y;
  // Gira a fuga aos poucos, para os dois lados, até caber no mundo: a primeira que
  // couber é a que menos se aproxima do perigo.
  for (let turn = 1; turn <= 5; turn++) {
    const angle = (turn * Math.PI) / 6;
    let best: { x: number; y: number } | null = null;
    let room = -1;
    for (const side of [angle, -angle]) {
      const px = x + dx * Math.cos(side) - dy * Math.sin(side);
      const py = y + dx * Math.sin(side) + dy * Math.cos(side);
      if (!inside(px, py)) continue;
      const free = Math.min(px, py, width - px, height - py);
      if (free > room) {
        room = free;
        best = { x: px, y: py };
      }
    }
    if (best) return best;
  }
  return { x: clamp(wantedX, EDGE, width - EDGE), y: clamp(wantedY, EDGE, height - EDGE) };
}
