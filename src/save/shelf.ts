import { openDB, type DBSchema } from 'idb';
import type { Look } from '@core';
import type { GardenRecord } from './record';

/**
 * A ESTANTE, onde ficam os jardins.
 *
 * Mais de um, de propósito. Começar de novo não pode custar as criaturas que
 * você batizou: o jardim antigo fica na estante, parado no instante em que você
 * saiu, e dá para voltar.
 *
 * A capa mora separada do conteúdo porque a lista só precisa da capa, e o
 * conteúdo passa de meio megabyte.
 */
export interface GardenCover {
  id: string;
  version: number;
  /** Última visita, em milissegundos. O jardim aberto é sempre o mais recente. */
  touched: number;
  tick: number;
  population: number;
  eggs: number;
  lineages: number;
  /** O rosto de alguém que mora lá. */
  look: Look | null;
}

interface ShelfSchema extends DBSchema {
  covers: { key: string; value: GardenCover };
  gardens: { key: string; value: GardenRecord };
}

export interface Shelf {
  covers(): Promise<GardenCover[]>;
  open(id: string): Promise<GardenRecord | null>;
  keep(cover: GardenCover, record: GardenRecord): Promise<void>;
  /** Passa um jardim para a frente da fila: é ele que abre da próxima vez. */
  touch(id: string, now: number): Promise<void>;
  forget(id: string): Promise<void>;
}

/** `null` quando o navegador não deixa guardar nada (janela anônima, por exemplo). */
export async function openShelf(): Promise<Shelf | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDB<ShelfSchema>('criaturas', 1, {
      upgrade(fresh) {
        fresh.createObjectStore('covers', { keyPath: 'id' });
        fresh.createObjectStore('gardens');
      },
    });
    return {
      async covers() {
        const all = await db.getAll('covers');
        return all.sort((a, b) => b.touched - a.touched);
      },
      async open(id) {
        return (await db.get('gardens', id)) ?? null;
      },
      async keep(cover, record) {
        // Os dois na mesma transação: ou a capa e o jardim mudam juntos, ou
        // nenhum muda. E sem `await` antes dos `put`: é na chamada que o banco
        // copia o mundo, e um passo da simulação no meio daria um jardim com
        // metade de um instante e metade do seguinte.
        const tx = db.transaction(['covers', 'gardens'], 'readwrite');
        const written = [
          tx.objectStore('gardens').put(record, cover.id),
          tx.objectStore('covers').put(cover),
          tx.done,
        ];
        // Fecha já, sem esperar resposta. A hora em que mais se guarda é a de a
        // página ir embora, e uma transação aberta morre com ela.
        tx.commit();
        await Promise.all(written);
      },
      async touch(id, now) {
        const cover = await db.get('covers', id);
        if (cover) await db.put('covers', { ...cover, touched: now });
      },
      async forget(id) {
        const tx = db.transaction(['covers', 'gardens'], 'readwrite');
        await Promise.all([
          tx.objectStore('gardens').delete(id),
          tx.objectStore('covers').delete(id),
          tx.done,
        ]);
      },
    };
  } catch {
    return null;
  }
}
