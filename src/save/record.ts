import { CreatureMemory, Lexicon, type MemoryRecord } from '@core';
import type { World, WorldRecord } from '@engine';

/**
 * O JARDIM EM DADOS.
 *
 * O banco do navegador guarda mapas, conjuntos e listas de números sem ajuda. O
 * que ele não guarda é uma classe: a memória e o vocabulário voltariam como
 * caixas sem métodos. São as duas únicas, e são desmontadas e remontadas aqui.
 */
export interface GardenRecord {
  version: number;
  world: WorldRecord;
  /** Quais armazéns guardam classes, e qual. */
  minds: Record<string, 'memory' | 'words'>;
}

/** Sobe quando um registro antigo deixa de fazer sentido para o jogo novo. */
export const RECORD_VERSION = 1;

export function pack(world: World, except: ReadonlyArray<{ readonly name: string }>): GardenRecord {
  const record = world.capture(except);
  const minds: GardenRecord['minds'] = {};
  for (const store of record.stores) {
    const first = store.values[0];
    if (first instanceof CreatureMemory) {
      minds[store.name] = 'memory';
      store.values = (store.values as CreatureMemory[]).map((memory) => memory.toRecord());
    } else if (first instanceof Lexicon) {
      minds[store.name] = 'words';
      store.values = (store.values as Lexicon[]).map((words) => words.toRecord());
    }
  }
  return { version: RECORD_VERSION, world: record, minds };
}

/** O registro passa a pertencer ao mundo: não o use depois. */
export function unpack(record: GardenRecord, world: World): void {
  const stores = record.world.stores.map((store) => {
    const mind = record.minds[store.name];
    if (mind === 'memory') {
      return {
        ...store,
        values: (store.values as MemoryRecord[]).map((one) => CreatureMemory.fromRecord(one)),
      };
    }
    if (mind === 'words') {
      return {
        ...store,
        values: (store.values as number[][]).map((one) => Lexicon.fromRecord(one)),
      };
    }
    return store;
  });
  world.restore({ ...record.world, stores });
}
