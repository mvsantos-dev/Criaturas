import {
  MomentsResource,
  PlayerResource,
  SpeechResource,
  noteBefore,
  readNews,
  spareEveryone,
  type News,
} from '@simulation';
import { NoisesResource } from '@world';
import { FIXED_DT, type Garden } from './garden';

/**
 * O TEMPO QUE PASSA SEM NINGUÉM OLHANDO.
 *
 * É o mesmo jardim, com as mesmas regras, passo por passo — só que em silêncio e em
 * fatias, para a tela não travar enquanto você espera. O que se disse e o que fez
 * barulho nesse meio-tempo não foi ouvido por ninguém, e vai embora sem tocar.
 */
export interface Alone {
  /** Vive durante no máximo tantos milissegundos do seu relógio; devolve o quanto já foi, 0..1. */
  advance(budget: number): number;
  /** Chega de esperar: o que passou, passou. */
  stop(): void;
  /** Segundos que ele viveu de verdade. */
  readonly lived: number;
  news(): News[];
}

/** Quantos passos entre duas olhadas no relógio. */
const AT_ONCE = 8;

export function liveAlone({ world, scheduler }: Garden, seconds: number): Alone {
  const before = noteBefore(world);
  const { present } = world.getResource(PlayerResource);
  world.getResource(PlayerResource).present = false;
  let wanted = Math.round(seconds / FIXED_DT);
  let steps = 0;
  const step = (): void => {
    scheduler.update(world, FIXED_DT);
    world.tick += 1;
    steps += 1;
    spareEveryone(world);
    world.getResource(SpeechResource).length = 0;
    world.getResource(NoisesResource).length = 0;
    world.getResource(MomentsResource).length = 0;
  };
  return {
    advance(budget) {
      const until = performance.now() + budget;
      while (steps < wanted) {
        for (let i = 0; i < AT_ONCE && steps < wanted; i++) step();
        if (performance.now() >= until) break;
      }
      if (steps >= wanted) world.getResource(PlayerResource).present = present;
      return wanted === 0 ? 1 : steps / wanted;
    },
    stop() {
      wanted = steps;
      world.getResource(PlayerResource).present = present;
    },
    get lived() {
      return steps * FIXED_DT;
    },
    news: () => readNews(world, before),
  };
}
