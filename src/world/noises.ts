import { defineResource, type World } from '@engine';

/**
 * OS BARULHOS DO JARDIM.
 *
 * Quem sabe que a bola bateu numa pedra é a física; quem sabe fazer barulho é o
 * áudio, e quem sabe levantar poeira é o desenho. Nenhum dos três conhece os outros.
 * Isto é o bilhete que um deixa para os outros dois lerem: o que foi, onde, e com
 * que força. A camada do app recolhe os bilhetes a cada quadro e joga fora.
 *
 * Não se guarda no jardim salvo: barulho é do instante.
 */
export type NoiseKind =
  // Pedras
  | 'whoosh'
  | 'thud'
  | 'crumble'
  | 'scrape'
  // A bola
  | 'kick'
  | 'header'
  | 'bounce'
  | 'clack'
  | 'splash'
  | 'cheer'
  // O medo
  | 'slap'
  | 'giggle'
  | 'roar'
  | 'faint'
  | 'rise'
  | 'growl'
  | 'bite'
  | 'yelp'
  | 'burn'
  // Entre elas
  | 'hug'
  // Alguém batendo na casca
  | 'peck'
  // O computador
  | 'key'
  | 'robot'
  // As máquinas
  | 'music'
  | 'creak'
  | 'fizz'
  | 'vend'
  | 'warp'
  // Doença e remédio
  | 'sneeze'
  | 'queasy'
  | 'fever'
  | 'gulp'
  | 'pluck'
  // Cara feia: o bufo de duas rivais
  | 'huff'
  // Os trasgos
  | 'snicker'
  | 'grunt';

export interface Noise {
  kind: NoiseKind;
  x: number;
  y: number;
  /** 0..1. */
  strength: number;
}

export const NoisesResource = defineResource<Noise[]>('Noises');

/**
 * Num teste, ou com a janela escondida, ninguém recolhe. Sem teto a lista cresceria
 * para sempre; com ele, os barulhos que ninguém ouviu simplesmente não aconteceram.
 */
const MOST = 48;

export function makeNoise(world: World, kind: NoiseKind, x: number, y: number, strength = 1): void {
  if (!world.hasResource(NoisesResource)) return;
  const noises = world.getResource(NoisesResource);
  if (noises.length < MOST) noises.push({ kind, x, y, strength });
}
