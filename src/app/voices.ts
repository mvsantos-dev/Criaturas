import { subjects, toOklch, type Feel } from '@core';
import { Appearance, Attributes, Bio, Egg, Memory, Mind } from '@creatures';
import { feltBy, lifeStage } from '@simulation';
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

/** O som de cada sentimento. */
const SOUND: Record<Feel, VoiceFeeling> = {
  calm: 'greet',
  hungry: 'hungry',
  thirsty: 'thirsty',
  sleepy: 'sleepy',
  afraid: 'afraid',
  hurt: 'hurt',
  lonely: 'lonely',
  bored: 'bored',
  cold: 'cold',
  hot: 'thirsty',
  sick: 'sad',
  angry: 'angry',
  sad: 'sad',
  happy: 'happy',
  loved: 'happy',
  curious: 'ask',
};

/**
 * O que ela diz sem palavras. `toYou` é quando quem chamou foi você: aí a
 * resposta é também sobre vocês dois, e não só sobre o dia dela.
 */
export function feelingOf(world: World, id: number, toYou = false): VoiceFeeling {
  if (!world.store(Mind).get(id)) return 'ask';
  const { feel } = feltBy(world, id);
  const bond = world.store(Memory).get(id)?.valenceOf(subjects.player()) ?? 0;
  if (toYou && bond < -0.25 && feel !== 'sleepy') return 'afraid';
  if (feel === 'calm' && toYou && bond > 0.3) return 'happy';
  return SOUND[feel];
}
