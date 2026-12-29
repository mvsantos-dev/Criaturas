import { describe, expect, it } from 'vitest';
import { playEffect, type Effect, type Toolkit } from './effects';

/** A lista é fechada: `Record` obriga quem criar um som novo a passar por aqui. */
const ALL: Record<Effect, true> = {
  whoosh: true,
  thud: true,
  crumble: true,
  scrape: true,
  kick: true,
  header: true,
  bounce: true,
  clack: true,
  splash: true,
  cheer: true,
  slap: true,
  giggle: true,
  roar: true,
  faint: true,
  rise: true,
  growl: true,
  bite: true,
  yelp: true,
  burn: true,
  hug: true,
  key: true,
  peck: true,
  robot: true,
  unlock: true,
  step: true,
  munch: true,
  sip: true,
  sob: true,
  scrub: true,
  pick: true,
  click: true,
  put: true,
  nope: true,
  music: true,
  creak: true,
  fizz: true,
  vend: true,
  warp: true,
  sneeze: true,
  queasy: true,
  fever: true,
  gulp: true,
  pluck: true,
  huff: true,
  snicker: true,
  grunt: true,
};

interface Sounded {
  at: number;
  ends: number;
  volume: number;
  hz: number[];
}

function listen(kind: Effect): Sounded[] {
  const heard: Sounded[] = [];
  const toolkit: Toolkit = {
    now: 10,
    pipe: (at, notes, volume) =>
      heard.push({
        at,
        ends: at + notes[notes.length - 1]![0],
        volume,
        hz: notes.map(([, hz]) => hz),
      }),
    rush: (at, length, volume, _type, from, to) =>
      heard.push({ at, ends: at + length, volume, hz: [from, to] }),
  };
  playEffect(kind, toolkit);
  return heard;
}

describe('os sons das coisas', () => {
  it('cada coisa tem um som, curto, audível e que não estoura', () => {
    for (const kind of Object.keys(ALL) as Effect[]) {
      for (let take = 0; take < 20; take++) {
        const heard = listen(kind);
        expect(heard.length, kind).toBeGreaterThan(0);
        for (const one of heard) {
          expect(one.at, kind).toBeGreaterThanOrEqual(10);
          expect(one.ends - 10, kind).toBeLessThan(3.2);
          expect(one.volume, kind).toBeGreaterThan(0);
          expect(one.volume, kind).toBeLessThanOrEqual(1.5);
          for (const hz of one.hz) {
            expect(hz, kind).toBeGreaterThan(15);
            expect(hz, kind).toBeLessThan(12000);
          }
        }
      }
    }
  });

  it('duas batidas iguais nunca saem iguais', () => {
    for (const kind of ['bounce', 'kick', 'thud', 'step', 'slap'] as const) {
      const takes = new Set(Array.from({ length: 8 }, () => JSON.stringify(listen(kind))));
      expect(takes.size, kind).toBeGreaterThan(1);
    }
  });
});
