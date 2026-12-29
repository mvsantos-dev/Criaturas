import { subjects, toOklch } from '@core';
import { Appearance, Attributes, Bio, Egg, Emotions, Memory, Mind } from '@creatures';
import { lifeStage } from '@simulation';
import type { World } from '@engine';
import type { Throat, VoiceFeeling } from '@audio';

/**
 * DA CRIATURA PARA A VOZ.
 *
 * O timbre sai da cor do corpo, que é herdada: irmãs soam parecidas, e uma
 * linhagem inteira acaba tendo sotaque. O tom vem da idade e do tamanho.
 */
export function throatOf(world: World, id: number): Throat | null {
  const appearance = world.store(Appearance).get(id);
  const bio = world.store(Bio).get(id);
  const body = world.store(Attributes).get(id);
  if (!appearance || !bio || !body || world.store(Egg).get(id)) return null;
  const [, , hue] = toOklch(appearance.look.body);
  return { stage: lifeStage(bio), size: body.size, tone: hue };
}

/**
 * O que ela diz sem palavras. `toYou` é quando quem chamou foi você: aí a
 * resposta é também sobre vocês dois, e não só sobre o dia dela.
 */
export function feelingOf(world: World, id: number, toYou = false): VoiceFeeling {
  const mind = world.store(Mind).get(id);
  const feel = world.store(Emotions).get(id);
  if (!mind || !feel) return 'ask';
  if (mind.intent === 'sleep') return 'sleepy';
  const bond = world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0;
  if (toYou && bond < -0.25) return 'afraid';
  switch (mind.mood) {
    case 'angry':
      return 'angry';
    case 'afraid':
    case 'surprised':
      return 'afraid';
    case 'sad':
    case 'needy':
      return 'sad';
    case 'sleepy':
      return 'sleepy';
    case 'happy':
    case 'playful':
    case 'loved':
      return 'happy';
    case 'hungry':
    case 'thirsty':
    case 'curious':
      return 'ask';
    default:
      return toYou && bond > 0.3 ? 'happy' : 'greet';
  }
}
