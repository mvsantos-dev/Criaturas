import { MEANING_TEXT, beatsOf } from '@core';
import { Transform, type World } from '@engine';
import { Identity } from '@creatures';
import { hearWord, meaningOf, wordText, type Utterance } from '@simulation';
import type { Renderer } from '@rendering';
import type { VoiceFeeling } from '@audio';

/**
 * O QUE SE OUVE DO QUE ELAS DIZEM.
 *
 * A simulação registra tudo o que foi dito; aqui se decide o que chega até você.
 * De longe, um jardim de cem criaturas conversando é um murmúrio, não cem
 * legendas — então quanto mais longe a câmera, menos balões. Chegar perto é o que
 * faz ouvir, e ouvir é o que faz entender: só conta para o seu caderno a palavra
 * que apareceu NA TELA.
 *
 * O grito, o pedido e a lição passam sempre. Um é urgente; os outros são para você.
 */

/** Segundos entre dois balões de conversa, com a câmera longe e com ela perto. */
const GAP_FAR = 2.6;
const GAP_NEAR = 1;
/** De mais longe que isto não se distingue conversa nenhuma. */
const EARSHOT = 0.06;
/** Marcha acima da qual o jardim vira um borrão de vozes. */
const TOO_FAST = 4;

export interface ConversationOptions {
  world: World;
  renderer: () => Renderer | null;
  speed: () => number;
  selected: () => number | null;
  speakUp: (id: number, feeling: VoiceFeeling, gap: number, beats: number) => void;
  /** Alguém não entendeu o que ouviu. */
  onPuzzled: (id: number) => void;
  /** Você acabou de entender uma palavra delas. */
  onUnderstood: (id: number, form: string, meaning: number) => void;
}

/** A legenda: o que você já sabe, com "…" no que ainda não sabe. */
export function subtitle(world: World, forms: readonly string[]): string | undefined {
  const known = forms.map((form) => MEANING_TEXT[meaningOf(world, form)]);
  if (known.every((text) => text === undefined)) return undefined;
  return known.map((text) => text ?? '…').join(' ');
}

export function createConversation(options: ConversationOptions): (said: Utterance) => void {
  const { world } = options;
  let lastChatter = -Infinity;

  return (said) => {
    const renderer = options.renderer();
    const where = world.store(Transform).get(said.speaker);
    if (!renderer || !where || options.speed() > TOO_FAST) return;

    const at = renderer.onScreen(where.x, where.y);
    if (Math.max(Math.abs(at.x), Math.abs(at.y)) > 1.05) return;

    const urgent = said.tone === 'plea' || said.tone === 'shout' || said.tone === 'lesson';
    const near = renderer.closeness();
    const now = performance.now() / 1000;
    if (!urgent && options.selected() !== said.speaker) {
      if (said.forms && near < EARSHOT) return;
      if (now - lastChatter < GAP_FAR + (GAP_NEAR - GAP_FAR) * Math.min(1, near * 2.5)) return;
    }
    if (!urgent) lastChatter = now;

    const forms = said.forms;
    if (!forms) {
      // A palavra como saiu — torta, se ela ainda está aprendendo —, ou a frase.
      const words = said.words ?? [said.word];
      const text =
        said.text ??
        words
          .map((word) => wordText(world, word))
          .join(' ')
          .trim();
      if (!text) return;
      renderer.say({ text }, where.x, where.y, said.speaker);
      options.speakUp(said.speaker, 'word', 0.6, beatsOf(text));
      return;
    }

    // Primeiro você ouve, depois a legenda: a palavra que se decifra AGORA já
    // aparece traduzida neste mesmo balão.
    const name = world.store(Identity).get(said.speaker)?.name ?? '?';
    forms.forEach((form, i) => {
      const meaning = said.meanings?.[i] ?? -1;
      if (meaning < 0) return;
      if (hearWord(world, form, meaning, name) === 'cracked') {
        options.onUnderstood(said.speaker, form, meaning);
      }
    });
    const text = forms.join(' ') + (said.tone === 'shout' ? '!' : '');
    renderer.say(
      {
        text,
        under: subtitle(world, forms),
        tone: said.tone === 'plea' ? 'plea' : 'creature',
        ...(said.tone === 'plea' ? { life: 5.5 } : {}),
      },
      where.x,
      where.y,
      said.speaker,
    );
    options.speakUp(said.speaker, said.tone === 'shout' ? 'afraid' : 'word', 0.6, beatsOf(text));
    if (said.puzzled !== undefined && said.puzzled >= 0 && Math.random() < 0.35) {
      options.onPuzzled(said.puzzled);
    }
  };
}
