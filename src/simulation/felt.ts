import { clamp01, type Feel } from '@core';
import type { World } from '@engine';
import { Emotions, Mind, Needs } from '@creatures';
import { TOO_HARSH, chillOf } from './climate';
import { illnessOf } from './bloodCard';
import { dreadOf } from './dread';

/**
 * O QUE ELA ESTÁ SENTINDO, EM UMA PALAVRA.
 *
 * Fome, sono, medo, tédio, solidão e dor correm ao mesmo tempo dentro dela; o
 * que você precisa saber é qual fala mais alto AGORA. É uma conta só, e é a mesma
 * que escolhe o balão em cima da cabeça, o som que ela faz e a linha na ficha —
 * três lugares contando histórias diferentes seria pior do que nenhum.
 */
export interface Felt {
  feel: Feel;
  /** 0..1: o quanto. Acima de `STRONG` ela não consegue pensar noutra coisa. */
  strength: number;
  text: string;
}

export const STRONG = 0.75;

const TEXT: Record<Feel, readonly [mild: string, strong: string]> = {
  calm: ['tranquila', 'tranquila'],
  hungry: ['com fome', 'morrendo de fome'],
  thirsty: ['com sede', 'morrendo de sede'],
  sleepy: ['com sono', 'caindo de sono'],
  afraid: ['com medo', 'apavorada'],
  hurt: ['com dor', 'com muita dor'],
  lonely: ['sentindo falta de companhia', 'muito sozinha'],
  bored: ['entediada', 'morrendo de tédio'],
  cold: ['com frio', 'congelando'],
  hot: ['com calor', 'derretendo de calor'],
  sick: ['fraca', 'muito fraca'],
  angry: ['irritada', 'furiosa'],
  sad: ['triste', 'muito triste'],
  happy: ['feliz', 'radiante'],
  loved: ['se sentindo amada', 'se sentindo amada'],
  curious: ['curiosa', 'curiosa'],
};

/** Onde um incômodo começa a aparecer, e o quanto ele passa na frente dos outros. */
const from = (value: number, floor: number, weight = 1): number =>
  value <= floor ? 0 : clamp01(0.4 + (0.6 * (value - floor)) / (1 - floor)) * weight;

export function feltBy(world: World, id: number): Felt {
  const needs = world.store(Needs).get(id);
  const emotions = world.store(Emotions).get(id);
  const mind = world.store(Mind).get(id);
  if (!needs || !emotions || !mind) return { feel: 'calm', strength: 0, text: TEXT.calm[0] };

  const loudest: { feel: Feel; strength: number } = { feel: 'calm', strength: 0 };
  const consider = (feel: Feel, strength: number): void => {
    if (strength > loudest.strength) Object.assign(loudest, { feel, strength });
  };

  // O CORPO primeiro, e com peso: ninguém está "curiosa" morrendo de sede.
  consider('hurt', from(emotions.pain, 0.3, 1.25));
  consider('afraid', from(emotions.fear, 0.45, 1.2));
  const ill = illnessOf(world, id);
  consider('sick', from(1 - needs.health, 0.6, 1.1));
  if (ill) consider('sick', from(ill.strength, 0.12, 1.1));
  consider('thirsty', from(needs.thirst, 0.6, 1.1));
  consider('hungry', from(needs.hunger, 0.6, 1.05));
  const chill = chillOf(world, id);
  consider(chill < 0 ? 'cold' : 'hot', from(Math.abs(chill), TOO_HARSH));
  consider('angry', from(emotions.anger, 0.5));

  if (mind.intent === 'sleep') {
    // Dormindo, só a dor e o pavor atravessam.
    if (loudest.feel !== 'hurt' && loudest.feel !== 'afraid')
      return { feel: 'sleepy', strength: 0.5, text: 'dormindo' };
  } else {
    consider('sleepy', from(emotions.sleepiness, 0.7, 0.95));
    // Já a caminho da água: o que ela quer está decidido, mesmo antes de apertar.
    if (mind.intent === 'seekWater') consider('thirsty', 0.45);
    if (mind.intent === 'seekFood') consider('hungry', 0.45);
    consider('lonely', from(emotions.loneliness, 0.6, 0.9));
    consider('bored', from(needs.play, 0.65, 0.85));
    if (emotions.happiness < 0.3) consider('sad', from(1 - emotions.happiness, 0.7, 0.9));
    // Os bons sentimentos só aparecem com o corpo em paz.
    if (loudest.strength < 0.5) {
      if (mind.affection > 0) consider('loved', 0.7);
      else if (mind.attention > 0 || mind.intent === 'study') consider('curious', 0.55);
      else consider('happy', from(emotions.happiness, 0.7));
    }
  }

  const { feel } = loudest;
  const strength = clamp01(loudest.strength);
  const text =
    feel === 'afraid' && dreadOf(world, id) > 0.35
      ? 'com medo de você'
      : feel === 'sick' && ill
        ? `${strength > STRONG ? 'muito ' : ''}${ill.state}`
        : TEXT[feel][strength > STRONG ? 1 : 0];
  return { feel, strength, text };
}
