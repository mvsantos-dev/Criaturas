import { FACE, type FaceId, type Mood } from '@core';

/**
 * DO QUE ELA SENTE PARA A CARA QUE ELA FAZ.
 *
 * Só leitura: nada aqui decide coisa alguma. O corpo fala primeiro — sono, dor,
 * doença —, depois a sua mão, e o humor por último: ninguém sorri com febre.
 */
export interface Feeling {
  mood: Mood;
  intent: string;
  happiness: number;
  fear: number;
  pain: number;
  sleepiness: number;
  energy: number;
  health: number;
  affection: number;
  bond: number;
  scar: number;
  dirt: number;
}

export function faceOf(feeling: Feeling): FaceId {
  const { mood, intent, happiness, pain, affection, bond } = feeling;
  if (intent === 'sleep' && feeling.energy < 0.97) return FACE.asleep;
  if (pain > 0.6) return FACE.hurt;
  if (feeling.health < 0.3) return FACE.sick;
  if (affection > 0.6) return bond > 0.4 ? FACE.loved : FACE.laugh;
  if (affection > 0.25) return FACE.happy;
  switch (mood) {
    case 'loved':
      return FACE.loved;
    case 'happy':
      return happiness > 0.8 ? FACE.happy : FACE.content;
    case 'playful':
      return FACE.playful;
    case 'needy':
      return FACE.needy;
    case 'sleepy':
      return FACE.sleepy;
    case 'surprised':
      return FACE.surprised;
    case 'angry':
      return FACE.angry;
    case 'sad':
      return happiness < 0.2 || pain > 0.35 ? FACE.crying : FACE.sad;
    case 'afraid':
      return FACE.afraid;
    case 'bored':
      return FACE.bored;
    case 'hurt':
      return FACE.hurt;
    case 'curious':
      return FACE.curious;
    case 'hungry':
    case 'thirsty':
      return FACE.hungry;
    default:
      // Neutra, mas com alguém de quem gosta por perto: um sorriso maior.
      return happiness > 0.6 && bond > 0.3 ? FACE.content : FACE.calm;
  }
}
