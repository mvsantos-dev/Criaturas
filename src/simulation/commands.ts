import { NOUNS, POSE, WORD, WORD_TEXT, babble, clamp, clamp01, isVerb, subjects } from '@core';
import { Transform, type World } from '@engine';
import {
  Behavior,
  Carried,
  Creature,
  Emotions,
  Identity,
  Memory,
  Mind,
  Nest,
  Words,
} from '@creatures';
import { Item, SceneryResource, TerrainResource, findNearestWater } from '@world';
import { theMachine } from './computer';
import {
  ORDER,
  clearOrder,
  issueOrder,
  reluctance,
  type OrderKind,
  type Reluctance,
} from './orders';
import { Machine } from './machines';
import { dropCarried } from './routines';
import { SpeechResource, sayingOf, teachWord } from './systems/teachingSystem';
import { nameThing, wordForSpot } from './toolActions';
import { judge } from './training';
import { AT_DESK, wordText } from './vocabulary';

/**
 * FALAR COM ELAS, ESCREVENDO.
 *
 * Em *Creatures* se digitava "AMY GET FOOD" e a Amy, se soubesse as três palavras e se
 * quisesse, ia. Aqui é a mesma frase: quem, o que fazer, com o quê. E valem as mesmas
 * três condições, nesta ordem:
 *
 * 1. ela tem de OUVIR — chamada pelo nome, ou perto de onde você está;
 * 2. tem de SABER a palavra. Quem não sabe olha para você e tenta repetir;
 * 3. e tem de QUERER. Você sugere, não manda (`orders.reluctance`).
 *
 * "Sim" e "não" valem como o carinho e a bronca, de longe: falam da última coisa que
 * ela fez. E "o quê?" faz ela contar, com as palavras que tem, o que está fazendo.
 */

/** Quem está até aqui da sua mão ouve. */
const EARSHOT = 200;
const MOST = 8;
/** Um passo para o lado, quando você diz "direita". */
const STEP_ASIDE = 95;
const RUNS = 190;

/** Como mais se diz cada palavra. Só vale enquanto ela tem o nome de fábrica. */
const ALSO: Readonly<Record<number, string>> = {
  [WORD.push]: 'empurra empurre empurrem aperta aperte',
  [WORD.pull]: 'puxa puxe puxem',
  [WORD.stop]: 'para pare parem quieta quieto fica fique ficar',
  [WORD.yes]: 'isso boa bom otimo',
  [WORD.no]: 'nunca feio feia',
  [WORD.come]: 'vem venha venham vir',
  [WORD.run]: 'corre corra corram foge fuja',
  [WORD.get]: 'pega pegue peguem traz traga trazer busca busque',
  [WORD.drop]: 'larga largue solta solte soltar',
  [WORD.what]: 'oque que',
  [WORD.sleep]: 'dorme durma durmam',
  [WORD.look]: 'olha olhe olhem ve veja',
  [WORD.eat]: 'come coma comam',
  [WORD.drink]: 'bebe beba bebam',
  [WORD.play]: 'brinca brinque brinquem joga jogue jogar',
  [WORD.food]: 'frutas comida',
  [WORD.water]: 'lago rio',
  [WORD.toy]: 'bola brinquedos pipa',
  [WORD.tree]: 'arvores',
  [WORD.rock]: 'pedras',
  [WORD.home]: 'ninho',
  [WORD.machine]: 'computador maquina pc',
  [WORD.friend]: 'amiga amigos amigas',
  [WORD.baby]: 'nene filhotes ovo',
  [WORD.player]: 'eu mim mao',
  [WORD.danger]: 'fera',
};

const FILLER: ReadonlySet<string> = new Set(
  'a o as os um uma uns umas pra pro da do de na no nas nos ate com e ai aqui la ca por favor agora minha meu'.split(
    ' ',
  ),
);

const plain = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export interface Sentence {
  /** Quem você chamou pelo nome; -1 = quem estiver ouvindo. */
  who: number;
  verb: number;
  noun: number;
  /** O que ninguém aqui reconhece como palavra. */
  strange: string[];
}

/** Entende a SUA frase. O que elas entendem dela é outra história. */
export function parse(world: World, text: string): Sentence {
  let rest = ` ${plain(text)} `;
  let who = -1;
  let longest = 0;
  world.store(Identity).forEach((identity, id) => {
    const name = plain(identity.name);
    if (name.length <= longest || !rest.includes(` ${name} `)) return;
    if (!world.store(Creature).has(id)) return;
    longest = name.length;
    who = id;
  });
  if (who >= 0) rest = rest.replace(` ${plain(world.store(Identity).get(who)!.name)} `, ' ');

  const said = new Map<string, number>();
  const longWords: Array<[string, number]> = [];
  for (let word = 0; word < WORD_TEXT.length; word++) {
    const now = plain(wordText(world, word));
    if (now === '') continue;
    if (now.includes(' ')) longWords.push([now, word]);
    else said.set(now, word);
    if (wordText(world, word) !== WORD_TEXT[word]) continue;
    for (const form of (ALSO[word] ?? '').split(' ')) {
      if (form !== '' && !said.has(form)) said.set(form, word);
    }
  }
  let verb = -1;
  let noun = -1;
  const take = (word: number): void => {
    if (isVerb(word)) {
      if (verb < 0) verb = word;
    } else if (noun < 0) noun = word;
  };
  for (const [form, word] of longWords) {
    if (!rest.includes(` ${form} `)) continue;
    rest = rest.replace(` ${form} `, ' ');
    take(word);
  }
  // Com os acentos que você pôs: pode ser que isto vire o nome de alguma coisa.
  const written = text.toLowerCase().split(/[^\p{L}\d]+/u);
  const strange: string[] = [];
  for (const token of rest.split(' ')) {
    if (token === '') continue;
    const word = said.get(token);
    // "Vem PARA casa": depois do verbo, "para" é só uma ponte.
    if (word === WORD.stop && verb >= 0) continue;
    if (word !== undefined) take(word);
    else if (!FILLER.has(token)) strange.push(written.find((one) => plain(one) === token) ?? token);
  }
  return { who, verb, noun, strange };
}

export type Answer =
  /** Foi fazer. */
  | 'did'
  /** Entendeu, e não quer (ou não pode). */
  | 'refused'
  /** Entendeu, e não há o que fazer: não tem fruta nenhuma por aqui. */
  | 'nothing'
  /** Não sabe essa palavra. */
  | 'puzzled'
  | 'praised'
  | 'scolded'
  /** Contou o que está fazendo. */
  | 'told'
  /** Ouviu o próprio nome, ou o nome de uma coisa. */
  | 'heard';

export interface Reply {
  id: number;
  how: Answer;
  why?: Reluctance;
  /** Para onde vai, se foi. */
  x?: number;
  y?: number;
}

export interface Heard extends Sentence {
  replies: Reply[];
  /** Você disse um nome que não existe, com uma coisa bem debaixo da mão. */
  naming: { word: number; text: string } | null;
}

/** Você disse isto, deste lugar. `near` é quem você tem no painel. */
export function speakTo(
  world: World,
  text: string,
  at: { x: number; y: number },
  near: number | null = null,
): Heard {
  const sentence = parse(world, text);
  const heard: Heard = { ...sentence, replies: [], naming: null };
  const { who, verb, noun, strange } = sentence;
  if (verb < 0 && noun < 0 && strange.length === 0 && who < 0) return heard;

  if (verb < 0 && noun < 0 && strange.length > 0) {
    // Uma palavra que não existe ainda. Se há uma coisa ali, talvez seja o nome dela.
    const thing = wordForSpot(world, at.x, at.y, false);
    if (thing && strange.length === 1) heard.naming = { word: thing.word, text: strange[0]! };
  }
  if (verb < 0 && noun >= 0 && who < 0) {
    // Só o nome de uma coisa: é uma aula. Vale se a coisa estiver mesmo ali.
    const thing = wordForSpot(world, at.x, at.y, false);
    if (thing?.word === noun) nameThing(world, at.x, at.y, noun);
  }

  for (const id of listeners(world, at, who, near)) {
    heard.replies.push(answer(world, id, verb, noun, at, who === id));
  }
  return heard;
}

function listeners(
  world: World,
  at: { x: number; y: number },
  who: number,
  near: number | null,
): number[] {
  if (who >= 0) return [who];
  const found: Array<{ id: number; away: number }> = [];
  world.store(Creature).forEach((_tag, id) => {
    const here = world.store(Transform).get(id);
    if (!here) return;
    const away = Math.hypot(here.x - at.x, here.y - at.y);
    if (away < EARSHOT) found.push({ id, away });
  });
  found.sort((a, b) => a.away - b.away || a.id - b.id);
  const ids = found.slice(0, MOST).map((one) => one.id);
  if (near !== null && !ids.includes(near) && world.store(Creature).has(near)) ids.unshift(near);
  return ids;
}

function answer(
  world: World,
  id: number,
  verb: number,
  noun: number,
  at: { x: number; y: number },
  called: boolean,
): Reply {
  const mind = world.store(Mind).get(id)!;
  const lexicon = world.store(Words).get(id);
  const here = world.store(Transform).get(id)!;
  mind.attention = Math.max(mind.attention, 2);
  if (verb < 0) {
    // O nome dela, e mais nada: ela vem ver o que é.
    if (called && noun < 0) return obey(world, id, ORDER.come, at.x, at.y);
    if (noun >= 0) teachWord(world, id, noun, 0.03);
    return { id, how: noun >= 0 && !lexicon?.knows(noun) ? 'puzzled' : 'heard' };
  }
  if (!lexicon?.knows(verb)) {
    teachWord(world, id, verb, 0.04);
    mutter(world, id, verb);
    return { id, how: 'puzzled' };
  }

  switch (verb) {
    case WORD.yes: {
      judge(world, id, 1);
      const feel = world.store(Emotions).get(id);
      if (feel) feel.happiness = clamp01(feel.happiness + 0.06);
      world.store(Memory).get(id)?.record(subjects.player(), 0.5, 0.05);
      return { id, how: 'praised' };
    }
    case WORD.no:
      judge(world, id, -1);
      clearOrder(world, id);
      return { id, how: 'scolded' };
    case WORD.what:
      tell(world, id);
      return { id, how: 'told' };
    case WORD.stop: {
      clearOrder(world, id);
      const behavior = world.store(Behavior).get(id);
      if (behavior && behavior.pose < POSE.kick) behavior.pose = POSE.none;
      return obey(world, id, ORDER.stay, here.x, here.y);
    }
    case WORD.drop: {
      const full = world.hasComponent(Carried) && carries(world, id);
      if (!full) return { id, how: 'nothing' };
      clearOrder(world, id);
      dropCarried(world, id);
      return { id, how: 'did', x: here.x, y: here.y };
    }
    // Direita e esquerda são as da SUA tela, que o jardim vê de quina.
    case WORD.left:
      return obey(world, id, ORDER.move, here.x - STEP_ASIDE, here.y + STEP_ASIDE);
    case WORD.right:
      return obey(world, id, ORDER.move, here.x + STEP_ASIDE, here.y - STEP_ASIDE);
    case WORD.run: {
      const angle = Math.atan2(here.y - at.y, here.x - at.x);
      const x = here.x + Math.cos(angle) * RUNS;
      const y = here.y + Math.sin(angle) * RUNS;
      return obey(world, id, ORDER.run, x, y);
    }
    case WORD.sleep:
      return obey(world, id, ORDER.sleep, here.x, here.y);
  }

  // Os que pedem uma coisa: a que você disse, se ela sabe o nome; senão, a que está
  // mais perto da sua mão.
  const meant = noun >= 0 && lexicon.knows(noun) ? noun : -1;
  if (noun >= 0 && meant < 0) mutter(world, id, noun);
  let thing = meant >= 0 ? meant : pointed(world, at, verb);
  if (thing < 0 && verb !== WORD.look) thing = handiest(world, id, at);
  return act(world, id, verb, thing, at);
}

/** O que a palavra pede sozinha, quando você não disse o quê. */
function pointed(world: World, at: { x: number; y: number }, verb: number): number {
  if (verb === WORD.eat) return WORD.food;
  if (verb === WORD.drink) return WORD.water;
  if (verb === WORD.play) return WORD.toy;
  if (verb === WORD.come) return WORD.player;
  return wordForSpot(world, at.x, at.y, false)?.word ?? -1;
}

/** "Empurra!", sem dizer o quê nem apontar: ela empurra a primeira coisa que tiver. */
const HANDY: readonly number[] = [WORD.toy, WORD.food, WORD.tree, WORD.rock, WORD.machine];
function handiest(world: World, id: number, at: { x: number; y: number }): number {
  const here = world.store(Transform).get(id)!;
  let best = -1;
  let nearest = 240;
  for (const word of HANDY) {
    const thing = find(world, id, word, at);
    const away = thing ? Math.hypot(thing.x - here.x, thing.y - here.y) : Infinity;
    if (away < nearest) {
      nearest = away;
      best = word;
    }
  }
  return best;
}

function act(
  world: World,
  id: number,
  verb: number,
  noun: number,
  at: { x: number; y: number },
): Reply {
  const here = world.store(Transform).get(id)!;
  const thing = noun >= 0 ? find(world, id, noun, at) : null;
  if (noun >= 0 && !thing) return { id, how: 'nothing' };
  const to = thing ?? { x: at.x, y: at.y, item: -1 };

  if (verb === WORD.look) return obey(world, id, ORDER.look, to.x, to.y);
  if (verb === WORD.come) {
    if (noun === WORD.home) return obey(world, id, ORDER.home, to.x, to.y);
    if (noun === WORD.machine) return goTo(world, id, to);
    if (noun === WORD.player || noun < 0) return obey(world, id, ORDER.come, at.x, at.y);
    return obey(world, id, ORDER.move, to.x, to.y);
  }
  if (verb === WORD.get) {
    if (to.item >= 0 && world.store(Item).has(to.item)) {
      return obey(world, id, ORDER.bring, at.x, at.y, to.item);
    }
    return { id, how: 'nothing' };
  }

  // EMPURRAR E PUXAR são "faz com isso o que se faz com isso" — como no original, onde
  // empurrar a comida era comer.
  switch (noun) {
    case WORD.food:
      return obey(world, id, ORDER.eat, to.x, to.y, to.item);
    case WORD.water:
      return obey(world, id, ORDER.drink, here.x, here.y);
    case WORD.toy:
      return obey(world, id, ORDER.play, to.x, to.y);
    case WORD.tree:
      return obey(world, id, ORDER.shake, to.x, to.y);
    case WORD.rock:
      return obey(world, id, ORDER.shove, to.x, to.y);
    case WORD.machine:
      return goTo(world, id, to);
    case WORD.friend:
    case WORD.baby:
      return obey(world, id, ORDER.meet, to.x, to.y, to.item);
    case WORD.home:
      return obey(world, id, ORDER.home, to.x, to.y);
    case WORD.player:
      return obey(world, id, ORDER.come, at.x, at.y);
    default:
      return { id, how: 'nothing' };
  }
}

/** O computador se estuda; as outras se apertam. */
function goTo(world: World, id: number, to: { x: number; y: number; item: number }): Reply {
  return to.item >= 0
    ? obey(world, id, ORDER.use, to.x, to.y, to.item)
    : obey(world, id, ORDER.learn, to.x + AT_DESK.x, to.y + AT_DESK.y);
}

function obey(world: World, id: number, kind: OrderKind, x: number, y: number, item = -1): Reply {
  const { width, height } = world.config;
  const why = reluctance(world, id, kind, item);
  const toX = clamp(x, 8, width - 8);
  const toY = clamp(y, 8, height - 8);
  const reply = issueOrder(world, id, kind, toX, toY, item);
  if (reply === 'accepted') return { id, how: 'did', x: toX, y: toY };
  return reply === 'refused' && why ? { id, how: 'refused', why } : { id, how: 'nothing' };
}

/** A coisa com esse nome mais perto da sua mão, ou dela. */
function find(
  world: World,
  id: number,
  noun: number,
  at: { x: number; y: number },
): { x: number; y: number; item: number } | null {
  const here = world.store(Transform).get(id)!;
  let best: { x: number; y: number; item: number } | null = null;
  let score = Infinity;
  const offer = (x: number, y: number, item: number, most = 460): void => {
    const hers = Math.hypot(x - here.x, y - here.y);
    if (hers > most) return;
    const value = Math.min(hers, Math.hypot(x - at.x, y - at.y) * 0.7);
    if (value < score) {
      score = value;
      best = { x, y, item };
    }
  };
  const items = (fits: (kind: Item['kind']) => boolean): void => {
    world.store(Item).forEach((item, one) => {
      if (!fits(item.kind) || item.held || item.hidden || item.carriedBy >= 0) return;
      const spot = world.store(Transform).get(one);
      if (spot) offer(spot.x, spot.y, one);
    });
  };
  const pieces = (kind: 'tree' | 'rock'): void => {
    for (const piece of world.getResource(SceneryResource)) {
      if (piece.kind === kind) offer(piece.x, piece.y, -1);
    }
  };
  switch (noun) {
    case WORD.food:
      items((kind) => kind === 'fruit');
      break;
    case WORD.toy:
      items((kind) => kind === 'ball' || kind === 'toy' || kind === 'gift');
      break;
    case WORD.tree:
      pieces('tree');
      break;
    case WORD.rock:
      pieces('rock');
      items((kind) => kind === 'boulder' || kind === 'stone');
      break;
    case WORD.water: {
      const water = findNearestWater(world.getResource(TerrainResource), here.x, here.y, 900);
      return water ? { x: water.x, y: water.y, item: -1 } : null;
    }
    case WORD.machine: {
      const desk = theMachine(world);
      if (desk) offer(desk.x, desk.y, -1, 900);
      if (world.hasComponent(Machine)) {
        world.store(Machine).forEach((one, machine) => {
          const spot = world.store(Transform).get(machine);
          if (spot && !one.held) offer(spot.x, spot.y, machine);
        });
      }
      break;
    }
    case WORD.home: {
      const nest = world.hasComponent(Nest) ? world.store(Nest).get(id) : undefined;
      return nest ? { x: nest.x, y: nest.y, item: -1 } : null;
    }
    case WORD.friend:
    case WORD.baby:
      world.store(Creature).forEach((_tag, other) => {
        const spot = world.store(Transform).get(other);
        if (other !== id && spot) offer(spot.x, spot.y, other);
      });
      break;
    case WORD.player:
      return { x: at.x, y: at.y, item: -1 };
  }
  return best;
}

const carries = (world: World, id: number): boolean => {
  let full = false;
  world.store(Item).forEach((item) => {
    if (item.carriedBy === id) full = true;
  });
  return full;
};

/** Tenta repetir o que você disse. */
function mutter(world: World, id: number, word: number): void {
  if (!world.hasResource(SpeechResource)) return;
  const grasp = world.store(Words).get(id)?.graspOf(word) ?? 0;
  const text = babble(wordText(world, word), grasp, world.rng.next());
  if (text === '') return;
  world.getResource(SpeechResource).push({ speaker: id, word, to: -1, text, tone: 'lesson' });
}

/** "O quê?" — e ela conta, com as palavras que tem. */
function tell(world: World, id: number): void {
  if (!world.hasResource(SpeechResource)) return;
  const lexicon = world.store(Words).get(id)!;
  const words = sayingOf(lexicon, world.store(Mind).get(id)!.intent);
  const said = world.getResource(SpeechResource);
  if (words.length > 0) said.push({ speaker: id, word: words[0]!, to: -1, words, tone: 'lesson' });
  else said.push({ speaker: id, word: WORD.what, to: -1, text: '...', tone: 'lesson' });
}

/** O que ela sabe dizer, para a ficha: os verbos da máquina e os nomes que você ensinou. */
export function vocabularyOf(world: World, id: number): { verbs: string[]; nouns: string[] } {
  const lexicon = world.store(Words).get(id);
  if (!lexicon) return { verbs: [], nouns: [] };
  const text = (word: number): string => wordText(world, word);
  return {
    verbs: lexicon.known().filter(isVerb).map(text).filter(Boolean),
    nouns: NOUNS.filter((word) => lexicon.knows(word))
      .map(text)
      .filter(Boolean),
  };
}
