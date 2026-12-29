import { INTENT, INTENT_NAMES, clamp01, subjects, type Intent } from '@core';
import type { World } from '@engine';
import { Emotions, Habits, Identity, Memory, Mind } from '@creatures';
import { chronicle } from './chronicle';
import { praiseCraft } from './crafts';

/**
 * ENSINAR O QUE É BOM.
 *
 * Elas já aprendiam sozinhas: o que faz se sentir melhor, repetem. Isto põe a SUA
 * mão na mesma conta. O carinho logo depois de uma coisa diz "isso"; a repreensão
 * diz "isso não". Não é uma barra que você enche: é o mesmo número que a vida
 * enche, e por isso ele também se perde — se dormir é bom, uma bronca não ensina
 * ninguém a não dormir para sempre.
 *
 * Vale para QUALQUER COISA que ela esteja fazendo, inclusive o que você não queria
 * elogiar. Afagar um bicho que acabou de bater no outro ensina a bater.
 */

/** O que dá para aprender que é bom ou ruim. Fugir e olhar não são escolhas. */
const TEACHABLE: ReadonlySet<Intent> = new Set<Intent>([
  'seekFood',
  'seekWater',
  'sleep',
  'approachPlayer',
  'socialize',
  'play',
  'attack',
  'share',
  'sunbathe',
  'search',
  'follow',
  'study',
]);

const LESSON = 0.16;
/** O que ela fez há tão pouco tempo que ainda sabe do que você está falando. */
const JUST_NOW = 6;

export const DEED_TEXT: Partial<Record<Intent, string>> = {
  seekFood: 'procurar comida',
  seekWater: 'ir beber',
  sleep: 'dormir',
  approachPlayer: 'vir até você',
  socialize: 'conversar',
  play: 'brincar',
  attack: 'brigar',
  share: 'dividir',
  sunbathe: 'tomar sol',
  search: 'fuçar o jardim',
  follow: 'andar junto',
  study: 'estudar',
};

export interface Lesson {
  intent: Intent;
  text: string;
  /** O quanto ela agora gosta disso, 0..1; meio é indiferença. */
  value: number;
}

/** `sign` 1 elogia, -1 repreende. Devolve o que ela aprendeu, ou nada. */
export function judge(world: World, id: number, sign: 1 | -1, weight = 1): Lesson | null {
  if (!world.hasComponent(Habits)) return null;
  const habits = world.store(Habits).get(id);
  const mind = world.store(Mind).get(id);
  const memory = world.store(Memory).get(id);
  if (!habits || !mind || !memory) return null;

  // Acabou de fazer uma coisa difícil? É disso que o carinho está falando.
  const trust = 0.45 + Math.max(0, memory.valenceOf(subjects.player())) * 0.55;
  const craft = praiseCraft(world, id, sign, weight * trust);
  if (craft) return { intent: mind.intent, ...craft };

  const doing = deedOf(mind, habits);
  if (!doing) return null;
  // Bronca de quem ela não conhece é só barulho; elogio de estranho, também.
  const listens = 0.45 + Math.max(0, memory.valenceOf(subjects.player())) * 0.55;
  const index = INTENT[doing];
  const before = habits.value[index] ?? 0.5;
  const after = clamp01(before + sign * LESSON * listens * weight);
  habits.value[index] = after;
  habits.tries[index] = (habits.tries[index] ?? 0) + 1;

  const emotions = world.store(Emotions).get(id);
  if (emotions && sign < 0) emotions.stress = clamp01(emotions.stress + 0.05);
  if (sign < 0) mind.commitment = 0;

  if (Math.abs(before - 0.5) < 0.22 && Math.abs(after - 0.5) >= 0.22) {
    const name = world.store(Identity).get(id)?.name ?? '?';
    chronicle(
      world,
      `ensinou-${id}-${index}-${sign}`,
      sign > 0
        ? `${name} aprendeu com você que ${DEED_TEXT[doing]} é bom`
        : `${name} aprendeu com você a não ${DEED_TEXT[doing]}`,
    );
  }
  return { intent: doing, text: DEED_TEXT[doing]!, value: after };
}

/**
 * De que ela acha que você está falando.
 *
 * Do que está fazendo; e se acabou de parar — a mão no meio da cena a interrompe —,
 * do que fazia até agora há pouco. `habits.judging` é essa memória: a intenção cuja
 * consequência ela ainda está medindo.
 */
function deedOf(mind: Mind, habits: Habits): Intent | null {
  if (TEACHABLE.has(mind.intent) && mind.intent !== 'approachPlayer') return mind.intent;
  const judged = habits.judging >= 0 ? INTENT_NAMES[habits.judging] : undefined;
  if (judged && TEACHABLE.has(judged) && (mind.since ?? 0) < JUST_NOW) return judged;
  return TEACHABLE.has(mind.intent) ? mind.intent : null;
}

/** De que o seu próximo gesto falaria, para a etiqueta da mão poder avisar antes. */
export function lastDeed(world: World, id: number): Intent | null {
  if (!world.hasComponent(Habits)) return null;
  const habits = world.store(Habits).get(id);
  const mind = world.store(Mind).get(id);
  return habits && mind ? deedOf(mind, habits) : null;
}
