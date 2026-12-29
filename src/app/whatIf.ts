import { MEANING_TEXT, POWER, TOOL, WORD, WORD_TEXT, isPower } from '@core';
import type { World } from '@engine';
import { SceneryResource } from '@world';
import { formsFor, isEgg, wordForSpot } from '@simulation';
import type { UnderHand } from '@rendering';
import { creatureName, errandAt, itemName } from './errands';

/**
 * O QUE VAI ACONTECER SE EU CLICAR?
 *
 * O jogo é só gesto, e gesto não tem legenda: o mesmo dedo no mesmo lugar afaga,
 * arranca, manda ou incendeia, conforme o que está na mão. Descobrir era metade da
 * graça e metade da raiva. Esta é a etiqueta que acompanha a mão — curta, e só
 * quando há o que dizer.
 */
export interface Hint {
  /** O que o clique faz. */
  text: string;
  /** O que o botão direito faz, quando você tem alguém escolhido. */
  order?: string;
  /** Isto machuca, ou não vai dar. */
  tone?: 'harm' | 'idle';
}

export interface HandState {
  tool: number;
  voiceWord: number;
  /** Quem recebe ordens agora. */
  selected: number | null;
  /** Um grupo recém-escolhido: aí até o toque esquerdo no chão é ordem. */
  commanding: boolean;
}

export function whatIf(world: World, under: UnderHand, hand: HandState): Hint | null {
  if (under.kind === 'nothing') return null;
  const main = isPower(hand.tool)
    ? powerHint(world, under, hand)
    : toolHint(world, under, hand.tool);
  const errand = hand.selected === null ? null : errandAt(world, under, hand.selected);
  const who = hand.selected === null ? '' : creatureName(world, hand.selected);
  const order = errand ? `${who}: ${errand.text}` : undefined;
  if (hand.commanding && hand.tool === TOOL.hand && under.kind !== 'creature' && errand) {
    return { text: `mandar ${who} ${errand.text}` };
  }
  if (!main) return order ? { text: '', order } : null;
  return order ? { ...main, order } : main;
}

function toolHint(world: World, under: UnderHand, tool: number): Hint | null {
  const { kind, id } = under;
  const egg = kind === 'creature' && isEgg(world, id);
  const name = kind === 'creature' ? creatureName(world, id) : '';
  switch (tool) {
    case TOOL.food:
      if (kind === 'creature')
        return egg
          ? { text: 'o ovo não come', tone: 'idle' }
          : { text: `dar uma fruta para ${name}` };
      if (kind === 'tree') return { text: 'derrubar uma fruta' };
      if (kind === 'item') return { text: `pegar ${itemName(world, id)}` };
      return null;
    case TOOL.ball:
      return { text: kind === 'creature' ? `largar a bola para ${name}` : 'largar a bola aqui' };
    case TOOL.gift:
      return {
        text: kind === 'creature' ? `deixar um presente para ${name}` : 'deixar um presente aqui',
      };
    case TOOL.egg:
      return { text: 'pôr um ovo aqui' };
    case TOOL.bath:
      if (kind === 'creature') return egg ? null : { text: `segure e esfregue ${name}` };
      return null;
    case TOOL.book: {
      if (kind === 'creature') return { text: `ensinar “${WORD_TEXT[WORD.friend]}”` };
      const piece = world.getResource(SceneryResource)[id];
      const named =
        kind === 'tree' || kind === 'rock' || kind === 'bush'
          ? wordForSpot(world, piece?.x ?? under.x, piece?.y ?? under.y, false)
          : kind === 'item'
            ? null
            : wordForSpot(world, under.x, under.y, kind === 'water');
      return named ? { text: `ensinar “${WORD_TEXT[named.word]}”` } : null;
    }
    case TOOL.heart:
      if (kind !== 'creature') return null;
      return { text: egg ? 'segure para aquecer o ovo' : `segure para fazer carinho em ${name}` };
    default:
      break;
  }
  switch (kind) {
    case 'creature':
      return { text: egg ? 'segure para aquecer o ovo' : `${name} · segure para afagar` };
    case 'item':
      return { text: `pegar ${itemName(world, id)}` };
    case 'tree':
      return { text: 'sacudir · segure para arrancar' };
    case 'rock':
      return { text: 'virar a pedra · segure para mover' };
    case 'bush':
      return { text: 'mexer na moita' };
    case 'computer':
      return { text: 'ligar o computador' };
    default:
      return null;
  }
}

function powerHint(world: World, under: UnderHand, hand: HandState): Hint | null {
  const { kind, id } = under;
  switch (hand.tool) {
    case POWER.rain:
      return { text: 'segure para chover aqui' };
    case POWER.sun:
      return { text: 'segure para abrir o sol aqui' };
    case POWER.bolt:
      if (kind === 'creature') {
        return { text: `acertar ${creatureName(world, id)} com um raio`, tone: 'harm' };
      }
      if (kind === 'tree' || kind === 'bush') return { text: 'pôr fogo', tone: 'harm' };
      if (kind === 'rock') return { text: 'rachar a pedra' };
      return { text: 'cair um raio aqui' };
    case POWER.wind:
      return { text: 'arraste depressa para soprar' };
    case POWER.life:
      return kind === 'water'
        ? { text: 'na água não brota', tone: 'idle' }
        : { text: 'fazer brotar' };
    case POWER.water:
      if (kind === 'water') return { text: 'aqui já é água', tone: 'idle' };
      return kind === 'ground' || kind === 'item'
        ? { text: 'cavar um lago' }
        : { text: 'debaixo disto a terra não abre', tone: 'idle' };
    case POWER.land:
      return kind === 'water'
        ? { text: 'fazer terra firme' }
        : { text: 'aqui já é terra', tone: 'idle' };
    case POWER.bless:
      if (kind !== 'creature') return { text: 'toque uma criatura ou um ovo', tone: 'idle' };
      return {
        text: isEgg(world, id) ? 'apressar o ovo' : `curar ${creatureName(world, id)}`,
      };
    case POWER.sky:
      return { text: 'virar o céu' };
    case POWER.voice: {
      const mine = formsFor(world, hand.voiceWord)[0];
      const word = MEANING_TEXT[hand.voiceWord] ?? '';
      return { text: mine ? `dizer “${mine}” (${word})` : `dizer “${word}”` };
    }
    default:
      return null;
  }
}
