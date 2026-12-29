import { MACHINE, machineInfo, type MachineId } from '@core';
import { VARIANT, Item, SceneryResource, type ItemKind, modThing } from '@world';
import { Identity } from '@creatures';
import { Transform, type World } from '@engine';
import { AT_DESK, Machine, ORDER, Trasgo, findComputer, type OrderKind } from '@simulation';
import type { UnderHand } from '@rendering';

/**
 * O QUE UM CLIQUE QUER DIZER, em ordem para alguém.
 *
 * Um lugar só, porque a pergunta é feita três vezes: quando a mão passa por cima
 * (para a etiqueta dizer o que vai acontecer), quando você clica (para acontecer)
 * e no botão do painel. Se cada um decidisse por si, a etiqueta mentiria.
 */
export interface Errand {
  kind: OrderKind;
  item: number;
  x: number;
  y: number;
  /** "ir até aqui", "trazer a pena": depois de um nome, vira frase. */
  text: string;
}

const GIFT_NAMES: Readonly<Record<number, string>> = {
  [VARIANT.bear]: 'o ursinho',
  [VARIANT.giftFlower]: 'a flor',
  [VARIANT.pillow]: 'a almofada',
  [VARIANT.shinyRock]: 'a pedra bonita',
  [VARIANT.giftFeather]: 'a pena',
};

const ITEM_NAMES: Readonly<Record<ItemKind, string>> = {
  fruit: 'a fruta',
  toy: 'o brinquedo',
  ball: 'a bola',
  gift: 'o presente',
  stick: 'o graveto',
  seed: 'a semente',
  feather: 'a pena',
  stone: 'a pedrinha',
  shell: 'a concha',
  boulder: 'a pedra grande',
};

/** O que se manda fazer com cada máquina. */
const MACHINE_ERRAND: Readonly<Record<number, string>> = {
  [MACHINE.music]: 'dar corda na vitrola',
  [MACHINE.swing]: 'subir no balanço',
  [MACHINE.fountain]: 'beber no bebedouro',
  [MACHINE.fire]: 'se esquentar na fogueira',
  [MACHINE.fruiter]: 'pedir uma fruta à máquina',
  [MACHINE.incubator]: 'olhar a chocadeira',
  [MACHINE.door]: 'entrar no portal',
};

/** A máquina com aquele número, se for uma. */
export const machineOf = (world: World, id: number): Machine | undefined =>
  world.hasComponent(Machine) ? world.store(Machine).get(id) : undefined;

export function itemName(world: World, id: number): string {
  const machine = machineOf(world, id);
  if (machine) return machineInfo(machine.kind as MachineId).the;
  const item = world.store(Item).get(id);
  if (!item) {
    const trasgo = world.hasComponent(Trasgo) ? world.store(Trasgo).get(id) : undefined;
    return trasgo?.name ?? 'isto';
  }
  const foreign = modThing(world, item.variant);
  if (foreign) return foreign.the;
  if (item.kind === 'fruit' && item.toxic) return 'o cogumelo';
  return GIFT_NAMES[item.variant] ?? ITEM_NAMES[item.kind];
}

export const creatureName = (world: World, id: number): string =>
  world.store(Identity).get(id)?.name ?? 'alguém';

/** O que mandar alguém fazer com aquilo que está debaixo da mão. */
export function errandAt(world: World, under: UnderHand, who: number): Errand | null {
  const { x, y, id } = under;
  const none = (kind: OrderKind, text: string): Errand => ({ kind, item: -1, x, y, text });
  switch (under.kind) {
    case 'creature':
      if (id === who) return null;
      return { kind: ORDER.meet, item: id, x, y, text: `ir falar com ${creatureName(world, id)}` };
    case 'item': {
      const item = world.store(Item).get(id);
      const spot = world.store(Transform).get(id);
      const machine = machineOf(world, id);
      if (machine && spot) {
        const text = MACHINE_ERRAND[machine.kind] ?? 'mexer nisso';
        return { kind: ORDER.use, item: id, x: spot.x, y: spot.y, text };
      }
      if (!item || !spot || item.kind === 'boulder') return none(ORDER.move, 'ir até aqui');
      const at = { item: id, x: spot.x, y: spot.y };
      const name = itemName(world, id);
      if (item.kind === 'fruit') return { kind: ORDER.eat, ...at, text: `comer ${name}` };
      if (item.kind === 'ball') return { kind: ORDER.play, ...at, text: 'brincar com a bola' };
      return { kind: ORDER.bring, ...at, text: `trazer ${name}` };
    }
    case 'tree': {
      const tree = world.getResource(SceneryResource)[id];
      if (!tree) return null;
      if (tree.growth < 1) return none(ORDER.move, 'ir até aqui');
      return {
        kind: ORDER.shake,
        item: -1,
        x: tree.x,
        y: tree.y + 14,
        text: 'sacudir a árvore',
      };
    }
    case 'computer': {
      const machine = world.getResource(SceneryResource)[id];
      if (!machine) return null;
      // Diante da tela, não em cima dela: quem estuda fica na casa da frente.
      return {
        kind: ORDER.learn,
        item: -1,
        x: machine.x + AT_DESK.x,
        y: machine.y + AT_DESK.y,
        text: 'estudar',
      };
    }
    case 'water':
      return none(ORDER.drink, 'beber aqui');
    case 'nothing':
      return null;
    default:
      return none(ORDER.move, 'ir até aqui');
  }
}

/** As ordens do painel: as que não precisam apontar para nada. */
export const PANEL_ORDERS = [
  { key: 'come', kind: ORDER.come, text: 'vem cá' },
  { key: 'eat', kind: ORDER.eat, text: 'come' },
  { key: 'drink', kind: ORDER.drink, text: 'bebe' },
  { key: 'sleep', kind: ORDER.sleep, text: 'dorme' },
  { key: 'play', kind: ORDER.play, text: 'brinca' },
  { key: 'learn', kind: ORDER.learn, text: 'estuda' },
  { key: 'home', kind: ORDER.home, text: 'para casa' },
  { key: 'stay', kind: ORDER.stay, text: 'fica' },
] as const;
export type PanelOrder = (typeof PANEL_ORDERS)[number]['key'];

/** Para onde uma ordem do painel aponta, já que ninguém apontou. */
export function panelErrand(world: World, who: number, key: PanelOrder): Errand | null {
  const order = PANEL_ORDERS.find((one) => one.key === key)!;
  const here = world.store(Transform).get(who);
  if (!here) return null;
  if (order.kind === ORDER.learn) {
    const machine = findComputer(world.getResource(SceneryResource));
    if (!machine) return null;
    return {
      kind: order.kind,
      item: -1,
      x: machine.x + AT_DESK.x,
      y: machine.y + AT_DESK.y,
      text: order.text,
    };
  }
  return { kind: order.kind, item: -1, x: here.x, y: here.y, text: order.text };
}
