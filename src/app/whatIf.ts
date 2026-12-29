import {
  DEED,
  MACHINE,
  isMachine,
  isRemedy,
  remedyInfo,
  type RemedyId,
  machineInfo,
  type MachineId,
  MEANING_TEXT,
  POWER,
  TOOL,
  WORD,
  WORD_TEXT,
  isDeed,
  isPower,
  subjects,
} from '@core';
import type { World } from '@engine';
import { Memory } from '@creatures';
import { Item, SceneryResource, VARIANT, type ItemKind, modThing } from '@world';
import {
  CRAFT_TEXT,
  canPlantAt,
  craftOf,
  formsFor,
  DEED_TEXT,
  beastOf,
  Herb,
  readTrasgo,
  helps,
  illnessOf,
  dreadOf,
  innerVoice,
  isCaptive,
  isEgg,
  knows,
  lastDeed,
  misty,
  stockOf,
  stoneAt,
  wordForSpot,
} from '@simulation';
import type { UnderHand } from '@rendering';
import { creatureName, errandAt, itemName, machineOf } from './errands';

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
  /** Uma linha a mais: para que a coisa serve, ou o que ela está pensando. */
  note?: string;
  /** Você está com um objeto na mão, e isto é o que soltar faria. */
  drag?: boolean;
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
    : isDeed(hand.tool)
      ? deedHint(world, under, hand.tool)
      : toolHint(world, under, hand.tool, hand.selected);
  const errand = hand.selected === null ? null : errandAt(world, under, hand.selected);
  const who = hand.selected === null ? '' : creatureName(world, hand.selected);
  const order = errand ? `${who}: ${errand.text}` : undefined;
  if (hand.commanding && hand.tool === TOOL.hand && under.kind !== 'creature' && errand) {
    return { text: `mandar ${who} ${errand.text}` };
  }
  if (!main) return order ? { text: '', order } : null;
  return order ? { ...main, order } : main;
}

/**
 * PARA QUE SERVE, em meia linha.
 *
 * Um graveto no chão não diz a ninguém que derruba fruta. As criaturas descobrem
 * mexendo; você também pode, mas não deveria precisar de um manual.
 */
const LORE: Partial<Record<ItemKind, string>> = {
  stick: 'quem descobre, derruba fruta com ele',
  seed: 'pouse na terra e vira árvore',
  feather: 'elas guardam, e dão de presente',
  shell: 'elas guardam, e dão de presente',
  stone: 'elas guardam, e dão de presente',
  ball: 'jogue longe: alguém vai atrás',
  boulder: 'ninguém atravessa: serve de parede',
  gift: 'um presente seu: ela leva para casa',
};
const GIFT_LORE: Readonly<Record<number, string>> = {
  [VARIANT.bear]: 'para abraçar quando o mundo pesa',
  [VARIANT.pillow]: 'perto da cama, o sono rende mais',
};

function loreOf(world: World, id: number, who: number | null): string | undefined {
  const item = world.store(Item).get(id);
  if (!item) return undefined;
  const foreign = modThing(world, item.variant)?.about || undefined;
  if (item.kind === 'fruit') return item.toxic ? 'faz mal a quem come' : foreign;
  const craft = craftOf(world, item.variant);
  if (who !== null && craft !== undefined && knows(world, who, craft)) {
    return `${creatureName(world, who)} sabe ${CRAFT_TEXT[craft]}`;
  }
  return foreign ?? GIFT_LORE[item.variant] ?? LORE[item.kind];
}

/** Soltar depressa é arremessar; isto é o que acontece soltando com calma. */
const NEAR_COVER = 15;

/**
 * E SE EU SOLTAR AQUI?
 *
 * Arrastar era a hora em que o jogo mais podia fazer — plantar, esconder, dar na mão —
 * e a única em que ele não dizia nada.
 */
export function whatIfDropped(world: World, itemId: number, under: UnderHand): Hint | null {
  const machine = machineOf(world, itemId);
  if (machine) {
    if (under.kind === 'nothing') return null;
    return misty(world, under.x, under.y)
      ? { text: 'na névoa não dá', tone: 'idle', drag: true }
      : { text: `pôr ${itemName(world, itemId)} aqui`, drag: true };
  }
  const item = world.store(Item).get(itemId);
  if (!item || under.kind === 'nothing') return null;
  const drag = true;
  const name = itemName(world, itemId);
  if (under.kind === 'creature') {
    if (isEgg(world, under.id)) return { text: 'soltar aqui', drag };
    const who = creatureName(world, under.id);
    if (item.kind === 'boulder') return { text: 'cuidado com ela', tone: 'harm', drag };
    const memory = world.store(Memory).get(under.id);
    if (item.kind === 'fruit') {
      const taste = memory?.valenceOf(subjects.food(item.variant)) ?? 0;
      const note =
        taste > 0.3 ? 'ela adora isto' : taste < -0.2 ? 'ela já passou mal com isto' : undefined;
      return { text: `dar ${name} para ${who}`, drag, ...(note ? { note } : {}) };
    }
    const liking = memory?.valenceOf(subjects.thing(item.variant)) ?? 0;
    return {
      text: `mostrar ${name} para ${who}`,
      drag,
      ...(liking > 0.3 ? { note: 'ela gosta destas' } : {}),
    };
  }
  if (item.kind === 'boulder') return { text: 'largar a pedra aqui', drag };
  if (item.kind === 'seed') {
    return canPlantAt(world, under.x, under.y)
      ? { text: 'pousar: nasce uma árvore', note: 'quem estiver vendo aprende', drag }
      : { text: 'aqui não pega', tone: 'idle', drag };
  }
  const cover = world
    .getResource(SceneryResource)
    .some(
      (piece) =>
        piece.kind !== 'tree' && Math.hypot(piece.x - under.x, piece.y - under.y) < NEAR_COVER,
    );
  if (cover) return { text: `esconder ${name} aqui`, note: 'uma curiosa vai achar', drag };
  return item.kind === 'ball'
    ? { text: 'solte no embalo para jogar', drag }
    : { text: `soltar ${name}`, note: 'no embalo, arremessa', drag };
}

const MACHINE_LORE: Readonly<Record<number, string>> = {
  [MACHINE.music]: 'quem estiver perto vem dançar',
  [MACHINE.swing]: 'tira o tédio',
  [MACHINE.fountain]: 'água longe do lago',
  [MACHINE.fire]: 'esquenta, e a fera não chega perto',
  [MACHINE.fruiter]: 'uma fruta por vez, e depois demora',
  [MACHINE.incubator]: 'ovos por perto chocam no dobro da velocidade',
  [MACHINE.door]: 'quem entra num sai no outro',
};
const STILL: ReadonlySet<number> = new Set([MACHINE.fire, MACHINE.incubator]);

/** Uma máquina na mão: aqui dá? */
function machineHint(world: World, under: UnderHand, tool: MachineId): Hint {
  const { the } = machineInfo(tool);
  const there = under.kind === 'item' ? machineOf(world, under.id) : undefined;
  if (there) {
    return there.kind === tool
      ? { text: `guardar ${the} na caixa` }
      : { text: 'aqui já tem uma máquina', tone: 'idle' };
  }
  if (misty(world, under.x, under.y)) return IN_THE_MIST;
  if (under.kind === 'water') return { text: 'na água não dá', tone: 'idle' };
  const { have, most } = stockOf(world)[tool]!;
  return have >= most
    ? {
        text: `${the} já está no jardim ${most} vezes`,
        tone: 'idle',
        note: 'toque numa para guardar',
      }
    : { text: `pôr ${the} aqui` };
}

const IN_THE_MIST: Hint = {
  text: 'só névoa',
  tone: 'idle',
  note: 'ela sai com o tempo que alguém passa lá dentro',
};
/** O que se larga no chão. Na névoa, nada se larga. */
const PLACES: ReadonlySet<number> = new Set([TOOL.ball, TOOL.gift, TOOL.egg]);

/** O que a mão faria com ele agora — e se é hora de ensinar. */
function trasgoHint(world: World, id: number, tool: number): Hint | null {
  const card = readTrasgo(world, id);
  if (!card) return null;
  const { name, friend, fresh } = card;
  const lesson = fresh ? { note: `acabou de ${fresh}` } : {};
  if (tool === DEED.slap) return { text: `dar um tapa em ${name}`, tone: 'harm', ...lesson };
  if (tool === TOOL.food) return { text: `dar comida a ${name}`, ...lesson };
  if (tool === TOOL.heart) return { text: `fazer um agrado em ${name}`, ...lesson };
  return {
    text: friend ? `${name}, seu amigo` : `${name}, o trasgo`,
    note: fresh ? `acabou de ${fresh}: um tapa agora ensina` : card.text,
  };
}

function herbHint(world: World, id: number): Hint | null {
  const herb = world.hasComponent(Herb) ? world.store(Herb).get(id) : undefined;
  if (!herb) return null;
  const { name, heals } = remedyInfo(herb.kind as RemedyId);
  return herb.rest > 0
    ? { text: `${name}, sem folha`, tone: 'idle', note: 'volta em pouco tempo' }
    : { text: `colher ${name}`, note: `cura ${heals}` };
}

function toolHint(world: World, under: UnderHand, tool: number, who: number | null): Hint | null {
  const { kind, id } = under;
  if (isMachine(tool)) return machineHint(world, under, tool);
  if (isRemedy(tool)) {
    const { name: leaf, heals } = remedyInfo(tool);
    if (kind !== 'creature') {
      const herb = kind === 'item' ? herbHint(world, id) : null;
      return herb ?? { text: 'toque uma criatura', tone: 'idle', note: `${leaf}: para ${heals}` };
    }
    if (isEgg(world, id)) return { text: 'o ovo não come', tone: 'idle' };
    const ill = illnessOf(world, id);
    return {
      text: `dar ${leaf} para ${creatureName(world, id)}`,
      note: helps(world, id, tool)
        ? 'é disso que ela precisa'
        : ill
          ? `ela está ${ill.state}: isto é para ${heals}`
          : 'ela não parece precisar',
    };
  }
  if (kind !== 'creature' && misty(world, under.x, under.y)) {
    if (PLACES.has(tool)) return IN_THE_MIST;
    if (tool === TOOL.hand && kind === 'ground') return { ...IN_THE_MIST, text: '' };
  }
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
      return egg
        ? { text: 'segure para aquecer o ovo' }
        : { text: `toque: cócegas · segure: carinho em ${name}`, ...lessonOf(world, id, 'isso') };
    default:
      break;
  }
  switch (kind) {
    case 'creature':
      if (egg) return { text: 'segure para aquecer o ovo' };
      return { text: `${name} · segure para afagar`, note: innerVoice(world, id).text };
    case 'item': {
      const herb = herbHint(world, id) ?? trasgoHint(world, id, tool);
      if (herb) return herb;
      const machine = machineOf(world, id);
      if (machine) {
        const { the } = machineInfo(machine.kind as MachineId);
        const verb = STILL.has(machine.kind)
          ? `${the} · segure para mover`
          : `apertar ${the} · segure para mover`;
        return { text: verb, note: MACHINE_LORE[machine.kind] ?? '' };
      }
      const note = loreOf(world, id, who);
      return { text: `pegar ${itemName(world, id)}`, ...(note ? { note } : {}) };
    }
    case 'tree':
      return { text: 'sacudir · segure para arrancar' };
    case 'rock':
      return { text: 'virar a pedra · segure para mover' };
    case 'bush':
      return { text: 'mexer na moita' };
    case 'computer':
      return { text: 'usar o computador', note: 'é aqui que elas aprendem a falar' };
    default:
      return null;
  }
}

/** O que ela acabou de fazer: é disso que o seu gesto vai falar. */
function lessonOf(world: World, id: number, verdict: string): { note?: string } {
  const deed = lastDeed(world, id);
  const text = deed === null ? undefined : DEED_TEXT[deed];
  return text ? { note: `“${verdict}”: ${text}` } : {};
}

const STONE_REACH = 17;
const BEAST_REACH = 30;

function deedHint(world: World, under: UnderHand, deed: number): Hint | null {
  const { kind, id, x, y } = under;
  const person = kind === 'creature' && !isEgg(world, id);
  const name = kind === 'creature' ? creatureName(world, id) : '';
  const beast = beastOf(world);
  const onBeast = beast !== null && Math.hypot(beast.x - x, beast.y - y) < BEAST_REACH;
  switch (deed) {
    case DEED.stone:
      if (kind === 'creature') {
        return isCaptive(world, id)
          ? { text: `${name} está presa`, note: 'toque uma pedra para abrir', tone: 'harm' }
          : {
              text: `cercar ${name} com pedras`,
              note: 'lá dentro não há comida nem água',
              tone: 'harm',
            };
      }
      if (stoneAt(world, x, y, STONE_REACH) >= 0) return { text: 'desfazer a pedra' };
      if (kind === 'water') return { text: 'na água ela afunda', tone: 'idle' };
      return { text: 'cair uma pedra aqui', note: 'arraste para erguer um muro' };
    case DEED.slap:
      if (kind === 'item') {
        const trasgo = trasgoHint(world, id, deed);
        if (trasgo) return trasgo;
      }
      if (onBeast) return { text: 'bater na fera', note: 'três tapas e ela some' };
      if (!person) return { text: 'toque uma criatura', tone: 'idle' };
      return {
        text: `dar um tapa em ${name}`,
        tone: 'harm',
        ...(dreadOf(world, id) > 0.6
          ? { note: 'ela já tem pavor de você' }
          : lessonOf(world, id, 'isso não')),
      };
    case DEED.roar:
      return { text: 'rugir', note: 'quem estiver no círculo vai sentir', tone: 'harm' };
    case DEED.beast:
      if (onBeast) return { text: 'mandar a fera embora' };
      if (beast) return { text: 'já há uma solta', tone: 'idle' };
      if (kind === 'water') return { text: 'na água ela não entra', tone: 'idle' };
      return { text: 'soltar uma fera aqui', note: 'pedra e água a seguram', tone: 'harm' };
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
