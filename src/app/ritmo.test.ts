import { describe, it, expect } from 'vitest';
import { Creature, Egg, Mind, Needs } from '@creatures';
import { hatchNow } from '@simulation';
import type { World } from '@engine';
import { createGarden, FIXED_DT } from './garden';

/**
 * ELA TERMINA O QUE COMEÇA?
 *
 * A queixa, nas palavras do jogador: *"bug, ele trocando entre várias tarefas o
 * tempo todo, não parece vivo"*. `vivacidade.test.ts` mede o contrário — uma
 * criatura presa num desenho só —, e passava com folga enquanto isto acontecia:
 * um bicho que muda de ideia a cada dois segundos tem um repertório enorme.
 *
 * Aqui se mede a DURAÇÃO das coisas, no jardim inteiro, do ovo em diante. Antes
 * da correção, nas mesmas sementes:
 *
 *     32 trocas por minuto na semente 21 · sono de 2,0 s na mediana
 *     brincadeira de 0,7 s · a mesma pena guardada 88 vezes em doze minutos
 *
 * Os limites abaixo têm folga dos dois lados: eles pegam a volta do defeito, não
 * a variação de um jardim para outro.
 */

interface Trecho {
  intent: string;
  seconds: number;
  /** Energia ao começar — para saber se o sono tinha motivo. */
  energy: number;
}

function vive(seed: number, minutes: number): { trechos: Trecho[]; trocasPorMinuto: number } {
  const { world, scheduler } = createGarden(seed);
  const step = (): void => {
    scheduler.update(world, FIXED_DT);
    world.tick += 1;
  };
  let egg = -1;
  world.store(Egg).forEach((_egg, id) => (egg = id));
  for (let i = 0; i < 20; i++) step();
  hatchNow(world, egg);

  const now = new Map<number, Trecho>();
  const trechos: Trecho[] = [];
  let lived = 0;
  for (let i = 0; i < minutes * 1200; i++) {
    step();
    follow(world, now, trechos);
    lived += now.size * FIXED_DT;
  }
  return { trechos, trocasPorMinuto: trechos.length / (lived / 60) };
}

function follow(world: World, now: Map<number, Trecho>, done: Trecho[]): void {
  const minds = world.store(Mind);
  const needs = world.store(Needs);
  world.store(Creature).forEach((_tag, id) => {
    const intent = minds.get(id)!.intent;
    const current = now.get(id);
    if (current && current.intent === intent) {
      current.seconds += FIXED_DT;
      return;
    }
    if (current) done.push(current);
    now.set(id, { intent, seconds: FIXED_DT, energy: needs.get(id)!.energy });
  });
}

const mediana = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1] ?? 0;
};

describe('ela termina o que começa', () => {
  it('trocar de tarefa é um acontecimento, não um tique', () => {
    for (const seed of [1337, 21]) {
      const { trechos, trocasPorMinuto } = vive(seed, 8);
      const de = (intent: string): number[] =>
        trechos.filter((t) => t.intent === intent).map((t) => t.seconds);
      console.log(
        `semente ${seed}: ${trocasPorMinuto.toFixed(1)} trocas/min · ` +
          ['sleep', 'study', 'play', 'socialize', 'follow', 'watch']
            .map((i) => `${i} ${mediana(de(i)).toFixed(1)}s (${de(i).length}×)`)
            .join(' · '),
      );

      expect(trocasPorMinuto, 'ela não para quieta').toBeLessThan(9);
      // Um sono é um sono. Fome, sede e susto ainda acordam — por isso a mediana.
      expect(mediana(de('sleep')), 'cochilo de piscada').toBeGreaterThan(7);
      // O que ela faz por gosto dura o tempo de ser visto.
      const gosto = [...de('study'), ...de('play'), ...de('socialize')];
      expect(gosto.length).toBeGreaterThan(5);
      expect(mediana(gosto), 'brinca, estuda e conversa aos soluços').toBeGreaterThan(6);
    }
  });
});
