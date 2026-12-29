import { MACHINES, MACHINE_FRAMES, MACHINE_H, MACHINE_W, drawMachine, type MachineId } from '@core';
import type { Texture } from 'pixi.js';
import { rasterTexture } from '../pixel/rasterTexture';

/** Pixels de mundo por pixel do desenho: uma criatura cabe no balanço. */
export const MACHINE_PIXEL = 1.05;

/** Os quadros de cada máquina. O primeiro é ela parada. */
export function machineTextures(): Map<number, Texture[]> {
  return new Map(
    MACHINES.map((id) => [
      id,
      Array.from({ length: MACHINE_FRAMES }, (_unused, frame) => paint(id, frame)),
    ]),
  );
}

function paint(id: MachineId, frame: number): Texture {
  const data = new Uint8ClampedArray(MACHINE_W * MACHINE_H * 4);
  drawMachine(
    (x, y, rgb) => {
      const at = (y * MACHINE_W + x) * 4;
      data[at] = (rgb >> 16) & 0xff;
      data[at + 1] = (rgb >> 8) & 0xff;
      data[at + 2] = rgb & 0xff;
      data[at + 3] = 255;
    },
    id,
    frame,
  );
  return rasterTexture({ width: MACHINE_W, height: MACHINE_H, data });
}
