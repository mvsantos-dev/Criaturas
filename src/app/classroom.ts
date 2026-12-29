import { isVerb, subjects } from '@core';
import { Transform, type World } from '@engine';
import { Creature, Identity, Memory, Words } from '@creatures';
import {
  RELUCTANCE_TEXT,
  chronicle,
  computerView,
  nameThing,
  pressKey,
  renameWord,
  speakTo,
  theMachine,
  toggleAuto,
  wordText,
  type Reply,
  type Utterance,
} from '@simulation';
import type { FeedbackKind, Renderer } from '@rendering';
import type { VoiceFeeling } from '@audio';
import type { ComputerCard, GardenActions, SpeechCard } from '@ui/store/simulationStore';

/**
 * VOCÊ NA FRENTE DA MÁQUINA, E VOCÊ FALANDO.
 *
 * Os dois jeitos de pôr palavra na cabeça delas, vistos do seu lado: a tela grande do
 * computador e a linha em que você escreve. A simulação decide o que cada uma entendeu;
 * aqui isso vira balão, som e a lista de respostas.
 */

/** Quanto tempo fica escrito embaixo do retrato o que ela disse. */
const SAID_FOR = 5;
/** De que distância a sua voz é ouvida, para saber quais palavras oferecer. */
const AROUND = 260;
/** O painel cobre a metade de cima: a máquina e as alunas ficam nesta parte de baixo. */
const LOOK_ABOVE = 0.17;
/** No celular há cartões em cima e embaixo: o meio é o meio. */
const LOOK_ABOVE_SMALL = 0.06;

export interface ClassroomOptions {
  world: World;
  renderer: () => Renderer | null;
  selected: () => number | null;
  /** Onde está a sua mão; no celular, o meio da tela. */
  hand: () => { x: number; y: number };
  show: (computer: ComputerCard | null) => void;
  speech: () => SpeechCard;
  setSpeech: (speech: Partial<SpeechCard>) => void;
  signal: (kind: FeedbackKind, id: number) => void;
  note: (id: number, text: string) => void;
  speakUp: (id: number, feeling: VoiceFeeling, gap?: number, beats?: number) => void;
  /** Alguém fez o que você disse. */
  onObeyed: () => void;
  /** Uma palavra mudou de nome: guarde o jardim. */
  onRenamed: () => void;
}

type Lent = Pick<
  GardenActions,
  | 'pressKey'
  | 'toggleScreen'
  | 'leaveComputer'
  | 'renameWord'
  | 'speak'
  | 'openSpeech'
  | 'confirmNaming'
>;

export interface ClassroomDesk extends Lent {
  sitDown(): void;
  readonly seated: boolean;
  /** Alguém disse alguma coisa: pode ter sido uma aluna. */
  hear(said: Utterance): void;
  /** Uma vez por piscada de painel. */
  refresh(dt: number): void;
}

const ANSWER: Record<Reply['how'], string> = {
  did: 'foi',
  refused: 'não quis',
  nothing: 'não achou nada disso',
  puzzled: 'não conhece essa palavra',
  praised: 'gostou do “sim”',
  scolded: 'ouviu o “não”',
  told: 'respondeu',
  heard: 'olhou para você',
};

export function createClassroomDesk(options: ClassroomOptions): ClassroomDesk {
  const { world } = options;
  let seated = false;
  let lastCard = '';
  let lastWords = '';
  const said = new Map<number, { text: string; left: number }>();

  const push = (): void => {
    if (!seated) return;
    const view = computerView(world);
    if (!view) {
      leave();
      return;
    }
    const card: ComputerCard = {
      ...view,
      said: Object.fromEntries([...said].map(([id, one]) => [id, one.text])),
    };
    const signature = JSON.stringify(card, (key, value: unknown) =>
      key === 'look' ? undefined : typeof value === 'number' ? Math.round(value * 50) / 50 : value,
    );
    if (signature === lastCard) return;
    lastCard = signature;
    options.show(card);
  };
  const leave = (): void => {
    seated = false;
    lastCard = '';
    said.clear();
    options.show(null);
  };

  /** O que se entende por aqui: os botões da frase. */
  const offerWords = (): void => {
    if (!options.speech().open) return;
    const at = options.hand();
    const chosen = options.selected();
    const known = new Set<number>();
    world.store(Creature).forEach((_tag, id) => {
      const here = world.store(Transform).get(id);
      if (!here) return;
      if (chosen !== null ? id !== chosen : Math.hypot(here.x - at.x, here.y - at.y) > AROUND)
        return;
      for (const word of world.store(Words).get(id)?.known() ?? []) known.add(word);
    });
    const text = (list: number[]): string[] =>
      list.map((word) => wordText(world, word)).filter((one) => one !== '');
    const all = [...known].sort((a, b) => a - b);
    const verbs = text(all.filter(isVerb));
    const nouns = text(all.filter((word) => !isVerb(word)));
    const signature = `${verbs.join()}|${nouns.join()}`;
    if (signature === lastWords) return;
    lastWords = signature;
    options.setSpeech({ verbs, nouns });
  };

  const respond = (reply: Reply): SpeechCard['answers'][number] => {
    const { id, how, why } = reply;
    const name = world.store(Identity).get(id)?.name ?? '?';
    let text = ANSWER[how];
    if (how === 'did') {
      if (reply.x !== undefined && reply.y !== undefined) {
        options.renderer()?.mark(reply.x, reply.y, 0xf5d010);
      }
      options.speakUp(id, 'greet', 0.3);
      options.onObeyed();
    } else if (how === 'refused' && why) {
      text = `não quis: ${RELUCTANCE_TEXT[why]}`;
      options.note(id, RELUCTANCE_TEXT[why]);
      options.speakUp(id, 'sad', 0.3);
    } else if (how === 'nothing') {
      options.note(id, 'não tem isso por aqui');
      options.signal('question', id);
    } else if (how === 'puzzled') {
      options.signal('question', id);
    } else if (how === 'praised') {
      options.signal('heart', id);
      options.speakUp(id, 'happy', 0.3);
    } else if (how === 'scolded') {
      options.speakUp(id, 'sad', 0.3);
    }
    return { id, name, text, went: how === 'did' || how === 'praised' };
  };

  return {
    get seated() {
      return seated;
    },
    sitDown() {
      const machine = theMachine(world);
      if (!machine) return;
      seated = true;
      const renderer = options.renderer();
      if (renderer) {
        const up =
          renderer.viewport().height * (window.innerWidth > 640 ? LOOK_ABOVE : LOOK_ABOVE_SMALL);
        renderer.lookAt(machine.x - up, machine.y - up);
      }
      push();
    },
    leaveComputer: leave,
    pressKey(key) {
      pressKey(world, key);
      push();
    },
    toggleScreen() {
      toggleAuto(world);
      push();
    },
    renameWord(word, text) {
      const was = wordText(world, word);
      if (text.trim().toLowerCase() === was) return true;
      if (!renameWord(world, word, text)) return false;
      const now = wordText(world, word);
      if (now !== '') {
        chronicle(
          world,
          `palavra-nova-${word}`,
          `Neste jardim, "${was}" passou a se dizer "${now}"`,
        );
      }
      options.onRenamed();
      push();
      return true;
    },

    openSpeech(open) {
      options.setSpeech({ open, answers: [], naming: null });
      lastWords = '-';
      offerWords();
    },
    speak(text) {
      const at = options.hand();
      const heard = speakTo(world, text, at, options.selected());
      options.renderer()?.say({ text: text.trim(), tone: 'god' }, at.x, at.y);
      const { naming } = heard;
      options.setSpeech({
        answers: heard.replies.map(respond),
        naming: naming && { ...naming, was: wordText(world, naming.word) },
      });
      // Ser chamada pelo nome e atendida é um jeito de se conhecer.
      for (const reply of heard.replies) {
        if (reply.how === 'did' && heard.who === reply.id) {
          world.store(Memory).get(reply.id)?.record(subjects.player(), 0.3, 0.02);
        }
      }
    },
    confirmNaming(yes) {
      const { naming } = options.speech();
      options.setSpeech({ naming: null });
      if (!naming || !yes) return;
      const at = options.hand();
      if (!this.renameWord(naming.word, naming.text)) return;
      nameThing(world, at.x, at.y, naming.word);
      lastWords = '-';
      offerWords();
    },

    hear(utterance) {
      if (!seated) return;
      const text = utterance.text ?? wordText(world, utterance.word);
      if (text !== '') said.set(utterance.speaker, { text, left: SAID_FOR });
    },
    refresh(dt) {
      for (const [id, one] of said) {
        one.left -= dt;
        if (one.left <= 0) said.delete(id);
      }
      push();
      offerWords();
    },
  };
}
