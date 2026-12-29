import type { World } from '@engine';
import { Appearance } from '@creatures';

/** A raridade dela, uma de `RARE`; 0 é ninguém especial. */
export const rarityOf = (world: World, id: number): number =>
  world.store(Appearance).get(id)?.look.rare ?? 0;
