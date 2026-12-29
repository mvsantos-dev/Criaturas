import { WORD_TEXT, isRude, washMouth } from '@core';
import type { World } from '@engine';
import { Tongue } from '@creatures';
import { ChronicleResource } from './chronicle';

/**
 * LAVA A BOCA DE UM JARDIM GUARDADO.
 *
 * O filtro das palavras inventadas já foi pior do que é. Quem guardou um jardim naquela
 * época pode ter uma palavra feia passando de mãe para filha, e escrita no livro.
 */
export function washGarden(world: World): void {
  if (world.hasComponent(Tongue)) world.store(Tongue).forEach(washMouth);
  if (!world.hasResource(ChronicleResource)) return;
  for (const entry of world.getResource(ChronicleResource).entries) {
    entry.text = entry.text.replace(/“([^”\s]+)”/g, (whole, said: string) =>
      isRude(said) && !WORD_TEXT.includes(said) ? '“…”' : whole,
    );
  }
}
