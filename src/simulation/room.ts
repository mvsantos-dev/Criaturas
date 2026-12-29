import { clamp01 } from '@core';
import type { World } from '@engine';
import { Creature, Egg } from '@creatures';
import { countIn } from '@world';

/** Teto de população num mundo 1000×1000 — o jardim tem limite de espaço. */
const MAX_POPULATION_BASE = 60;

/**
 * QUANTO DO JARDIM ESTÁ OCUPADO, 0..1.
 *
 * Os OVOS contam. O teto olhava só quem já tinha nascido, e uma ninhada inteira
 * cabia por baixo dele: medido, um jardim que parava em 60 passou a chegar a 100
 * quando elas ficaram mais felizes — e bicho feliz põe ovo.
 */
export function crowding(world: World): number {
  const eggs = world.hasComponent(Egg) ? world.store(Egg).size : 0;
  const most = countIn(MAX_POPULATION_BASE, world.config, 24);
  return clamp01((world.store(Creature).size + eggs) / most);
}

/**
 * Não cabe mais ninguém. É o mesmo teto para o ovo delas e para o seu.
 *
 * O da mão parava em 40, e um jardim adulto tem oitenta: o ovo de fora — que é o sangue
 * novo — estava trancado justamente quando a família já tinha se fechado.
 */
export const isFull = (world: World): boolean => crowding(world) >= 1;

/**
 * E O QUANTO ISSO DÁ VONTADE DE ESPERAR: 1 num jardim vazio, 4 num cheio.
 *
 * Um teto seco faz a população bater numa parede e ficar. Um descanso que cresce
 * com o aperto faz ela chegar devagar perto do que o jardim aguenta — e cada ovo,
 * num jardim cheio, volta a ser um acontecimento.
 */
export const reluctance = (world: World): number => 1 + 3 * crowding(world) ** 2;
