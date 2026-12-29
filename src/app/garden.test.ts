import { describe, it, expect } from 'vitest';
import type { World } from '@engine';
import { Creature, Identity, Memory, Words } from '@creatures';
import { ChronicleResource, RegistryResource, renameCreature } from '@simulation';
import { createGarden, packGarden, reopenGarden, FIXED_DT, type Garden } from './garden';

/**
 * GUARDAR É NÃO MUDAR NADA.
 *
 * A prova não é o jardim reaberto se parecer com o fechado: é os dois VIVEREM a
 * mesma vida depois. Se faltar qualquer coisa — um id livre, o estado do acaso,
 * uma opinião na cabeça de alguém —, em poucos minutos são dois jardins.
 */
const live = ({ world, scheduler }: Garden, minutes: number): void => {
  for (let i = 0; i < minutes * 1200; i++) {
    scheduler.update(world, FIXED_DT);
    world.tick += 1;
  }
};
const portrait = (world: World): string => JSON.stringify(packGarden(world), plain);
const plain = (_key: string, value: unknown): unknown => {
  if (value instanceof Map || value instanceof Set) return [...value];
  if (ArrayBuffer.isView(value)) return Array.from(value as Float32Array);
  return value;
};

describe('o jardim guardado', () => {
  const garden = createGarden(1337);
  live(garden, 9);
  let someone = -1;
  garden.world.store(Creature).forEach((_tag, id) => {
    if (someone < 0) someone = id;
  });
  // Um nome que não está na lista delas: o jogo recusa nome repetido, e com razão.
  renameCreature(garden.world, someone, 'Zuleica');
  // O banco do navegador faz exatamente esta cópia.
  const again = reopenGarden(structuredClone(packGarden(garden.world)));

  it('volta igual', () => {
    expect(garden.world.store(Creature).size).toBeGreaterThan(3);
    expect(portrait(again.world) === portrait(garden.world)).toBe(true);
  });

  it('a que você batizou continua sendo ela, com tudo o que sabe', () => {
    const { world } = again;
    expect(world.store(Identity).get(someone)?.name).toBe('Zuleica');
    expect(world.store(Memory).get(someone)?.episodes).toEqual(
      garden.world.store(Memory).get(someone)?.episodes,
    );
    expect(world.store(Words).get(someone)?.known()).toEqual(
      garden.world.store(Words).get(someone)?.known(),
    );
    expect(world.getResource(RegistryResource).people.size).toBe(
      garden.world.getResource(RegistryResource).people.size,
    );
    expect(world.getResource(ChronicleResource).entries.length).toBeGreaterThan(3);
  });

  it('e continua a mesma história de onde parou', () => {
    live(garden, 2);
    live(again, 2);
    expect(portrait(again.world) === portrait(garden.world)).toBe(true);
  });
});
