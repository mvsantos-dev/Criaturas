import {
  BIOME,
  BIOME_COUNT,
  BIOME_NAME,
  MACHINE,
  MACHINES,
  machineInfo,
  type MachineId,
} from '@core';
import { Transform, defineResource, type System, type World } from '@engine';
import { Creature, Identity, Words } from '@creatures';
import { BiomeResource, biomeIn } from '@world';
import { chronicle } from './chronicle';
import { moment } from './moments';
import { RegistryResource } from './registry';

/**
 * A NÉVOA, E O QUE HÁ DEBAIXO DELA.
 *
 * O jardim era inteiro seu desde o primeiro segundo, e o que se tem inteiro não se
 * descobre. Agora só o campo do meio está à vista. O resto existe — chove lá, tem
 * bicho lá —, mas está coberto.
 *
 * Quem abre são ELAS. A névoa recua com o tempo que alguém passa lá dentro, e duas
 * abrem no dobro da velocidade de uma. Você não pode pôr nada onde não enxerga, mas
 * pode chamar, mandar, levar o caminho até a beirada. E cada lugar que se abre deixa
 * uma máquina na sua caixa.
 *
 * Um jardim que já existia antes disto continua inteiro à vista: ninguém perde o que
 * já era seu.
 */
export interface Regions {
  /** Por bioma, de 0 (coberto) a 1 (aberto). O campo é sempre 1. */
  lifted: number[];
  /** As máquinas que já estão na caixa. */
  open: number[];
  /** Quando este jardim começou a contar; -1 = ainda não. */
  since: number;
}
export const RegionsResource = defineResource<Regions>('Regions');
export const createRegions = (): Regions => ({
  lifted: Array.from({ length: BIOME_COUNT }, (_, biome) => (biome === BIOME.meadow ? 1 : 0)),
  open: [],
  since: -1,
});

/** Segundos de uma criatura lá dentro para um lugar se abrir inteiro. */
const TO_OPEN = 75;
const EVERY = 10;
const OLD_GARDEN = 400;
const HATCHED = 8;

/** O que cada lugar deixa. */
const GIFT: Readonly<Record<number, MachineId>> = {
  [BIOME.forest]: MACHINE.swing,
  [BIOME.wetland]: MACHINE.fountain,
  [BIOME.snow]: MACHINE.fire,
  [BIOME.desert]: MACHINE.fruiter,
};

/** Ali ainda não se enxerga? */
export function misty(world: World, x: number, y: number): boolean {
  if (!world.hasResource(RegionsResource) || !world.hasResource(BiomeResource)) return false;
  return (world.getResource(RegionsResource).lifted[biomeIn(world, x, y)] ?? 1) < 1;
}

/** Aquela máquina já está na caixa? Num mundo sem névoa, todas. */
export const isOpen = (world: World, machine: number): boolean =>
  !world.hasResource(RegionsResource) || world.getResource(RegionsResource).open.includes(machine);

export const regionSystem: System = {
  name: 'region',
  update(world, dt) {
    if (!world.hasResource(RegionsResource) || !world.hasResource(BiomeResource)) return;
    if (world.tick % EVERY !== 0) return;
    const regions = world.getResource(RegionsResource);
    if (regions.since < 0) {
      regions.since = world.tick;
      if (world.tick > OLD_GARDEN) return welcome(world, regions);
    }
    if (regions.lifted.some((one) => one < 1)) {
      world.store(Creature).forEach((_tag, id) => {
        const spot = world.store(Transform).get(id);
        if (!spot) return;
        const biome = biomeIn(world, spot.x, spot.y);
        const was = regions.lifted[biome] ?? 1;
        if (was >= 1) return;
        regions.lifted[biome] = Math.min(1, was + (dt * EVERY) / TO_OPEN);
        if (regions.lifted[biome] >= 1) reveal(world, biome, id);
      });
    }
    // O que não vem de lugar nenhum: vem de elas terem vivido.
    if (!regions.open.includes(MACHINE.music) && somebodySpeaks(world)) {
      unlock(world, MACHINE.music);
    }
    if (!regions.open.includes(MACHINE.incubator) && hatched(world) >= HATCHED) {
      unlock(world, MACHINE.incubator);
    }
    if (!regions.open.includes(MACHINE.door) && regions.lifted.every((one) => one >= 1)) {
      unlock(world, MACHINE.door);
    }
  },
};

function reveal(world: World, biome: number, id: number): void {
  const name = world.store(Identity).get(id)?.name ?? 'Alguém';
  const place = BIOME_NAME[biome] ?? 'Um lugar novo';
  moment(world, {
    kind: 'unlock',
    title: place,
    text: `${name} andou por lá até a névoa ir embora. Agora dá para ver.`,
    who: id,
  });
  chronicle(world, `névoa-${biome}`, `A névoa saiu: ${name} abriu o caminho para ${place}`, true);
  const gift = GIFT[biome];
  if (gift !== undefined) unlock(world, gift);
}

function unlock(world: World, machine: MachineId, quiet = false): void {
  const { open } = world.getResource(RegionsResource);
  if (open.includes(machine)) return;
  open.push(machine);
  if (quiet) return;
  const info = machineInfo(machine);
  moment(world, {
    kind: 'unlock',
    title: `Uma novidade na caixa: ${info.name}`,
    text: `${info.hint[0]!.toUpperCase()}${info.hint.slice(1)}.`,
    who: -1,
  });
  chronicle(world, `máquina-${machine}`, `Chegou ${info.the}`, true);
}

/** Um jardim de antes da névoa: tudo à vista, e a caixa já com o que ele mereceu. */
function welcome(world: World, regions: Regions): void {
  regions.lifted.fill(1);
  for (const machine of MACHINES) {
    if (machine === MACHINE.music && !somebodySpeaks(world)) continue;
    if (machine === MACHINE.incubator && hatched(world) < HATCHED) continue;
    unlock(world, machine, true);
  }
  moment(world, {
    kind: 'unlock',
    title: 'Chegou uma caixa de máquinas',
    text: 'Balanço, bebedouro, fogueira… Está no cinto, em “dar”.',
    who: -1,
  });
}

function somebodySpeaks(world: World): boolean {
  let speaks = false;
  world.store(Creature).forEach((_tag, id) => {
    speaks ||= (world.store(Words).get(id)?.known().length ?? 0) > 0;
  });
  return speaks;
}

function hatched(world: World): number {
  if (!world.hasResource(RegistryResource)) return 0;
  let count = 0;
  for (const person of world.getResource(RegistryResource).people.values()) {
    if (person.hatched) count += 1;
  }
  return count;
}

export interface RegionCard {
  biome: number;
  name: string;
  /** 0 a 1. */
  lifted: number;
  gift: string;
}

/** Para a caixa: cada lugar, e quanto falta. */
export function readRegions(world: World): RegionCard[] {
  if (!world.hasResource(RegionsResource)) return [];
  return world.getResource(RegionsResource).lifted.flatMap((lifted, biome) => {
    const gift = GIFT[biome];
    return gift === undefined
      ? []
      : [{ biome, name: BIOME_NAME[biome] ?? '', lifted, gift: machineInfo(gift).name }];
  });
}
