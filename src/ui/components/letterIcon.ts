import {
  HERB_H,
  HERB_W,
  drawHerb,
  type RemedyId,
  MACHINE_H,
  MACHINE_W,
  drawMachine,
  type MachineId,
  type Put,
  DEED_PALETTE,
  POWER_ART,
  POWER_PALETTE,
  deedArt,
  isDeed,
  isPower,
  powerArt,
} from '@core';

const drawn = new Map<number | string, string>();

/**
 * O desenho em letras de um poder ou de um gesto, virado imagem uma vez só.
 *
 * É o mesmo que o renderer põe na sua mão dentro do jardim: o botão e a coisa são a
 * mesma figura.
 */
export function letterIcon(tool: number): string {
  const known = drawn.get(tool);
  if (known !== undefined) return known;
  const rows = isPower(tool) ? powerArt(tool) : isDeed(tool) ? deedArt(tool) : [];
  const palette = isPower(tool) ? POWER_PALETTE : DEED_PALETTE;
  const canvas = document.createElement('canvas');
  canvas.width = POWER_ART;
  canvas.height = POWER_ART;
  const pen = canvas.getContext('2d');
  if (pen) {
    rows.forEach((row, y) => {
      for (let x = 0; x < POWER_ART; x++) {
        const color = palette[row[x] ?? '.'];
        if (color === undefined) continue;
        pen.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        pen.fillRect(x, y, 1, 1);
      }
    });
  }
  const url = canvas.toDataURL();
  drawn.set(tool, url);
  return url;
}

/** Um desenho feito a `put`, virado imagem uma vez só. */
export function sketch(
  id: number | string,
  wide: number,
  tall: number,
  draw: (put: Put) => void,
): string {
  const known = drawn.get(id);
  if (known !== undefined) return known;
  const canvas = document.createElement('canvas');
  canvas.width = wide;
  canvas.height = tall;
  const pen = canvas.getContext('2d');
  if (pen) {
    draw((x, y, rgb) => {
      pen.fillStyle = `#${rgb.toString(16).padStart(6, '0')}`;
      pen.fillRect(x, y, 1, 1);
    });
  }
  const url = canvas.toDataURL();
  drawn.set(id, url);
  return url;
}

/** A máquina parada, igual à que fica de pé na grama. */
export const machineIcon = (id: MachineId): string =>
  sketch(id, MACHINE_W, MACHINE_H, (put) => drawMachine(put, id, 0));

/** O pé da erva, carregado. */
export const herbIcon = (id: RemedyId): string =>
  sketch(id, HERB_W, HERB_H, (put) => drawHerb(put, id, true));
