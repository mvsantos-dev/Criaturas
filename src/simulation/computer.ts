import { CONCEPTS, KNOWN, babble, type Lexicon, type Look } from '@core';
import { Transform, type System, type World } from '@engine';
import {
  Appearance,
  Carried,
  Creature,
  Emotions,
  Identity,
  Mind,
  Needs,
  Personality,
  Words,
} from '@creatures';
import { SceneryResource, makeNoise, type SceneryPiece } from '@world';
import { Company } from './company';
import { inTheCage } from './captivity';
import { orderOf } from './orders';
import { PLEA, Plea, pleaOf } from './pleas';
import { SpeechResource, canLearn, findComputer, teachWord } from './systems/teachingSystem';
import { AT_DESK, ClassroomResource, wordText } from './vocabulary';

/**
 * O COMPUTADOR.
 *
 * O jeito dele é o do computador de *Creatures* (1996), que era como se ensinava uma
 * criatura a falar. Uma tela verde mostra o desenho de uma ação e a palavra embaixo, e
 * há quatro botões:
 *
 * - o da esquerda REPETE: a máquina diz a palavra em voz alta, e quem está na frente
 *   tenta dizer também. Sai torto. Você repete até sair certo;
 * - as duas setas trocam de palavra, para trás e para a frente;
 * - o do lado deixa você ESCREVER outra palavra para aquele desenho. A partir daí é
 *   assim que se diz — e quem já sabia vai ter de aprender de novo.
 *
 * Tocar na tela deixa a máquina passando as palavras sozinha. E qualquer botão faz
 * barulho: é o barulho que chama quem está por perto.
 *
 * Só ensina verbos. Nome de coisa é com você, apontando.
 *
 * E ELAS TAMBÉM APERTAM. Quem já sabe uma ou duas palavras entendeu para que serve
 * aquilo, e continua sozinha; quem não sabe nenhuma aperta de vez em quando, por
 * curiosidade. Foi assim no original, e é por isso que o jardim aprende sem você.
 */

/** Até onde a tela é legível. */
const SCREEN_RANGE = 78;
/** De que perto se alcança um botão. */
const BUTTON_RANGE = 48;
/** Até onde o barulho de um botão seu chama alguém. */
const CALLS = 260;
/** E até onde se procura uma aluna, quando ninguém perto veio. */
const SOMEONE = 900;
/** Quanto a tela fica acesa depois de um botão. */
const LIT = 7;
/** A máquina ainda está falando: apertar de novo não adianta. */
const SPEAKING = 0.7;
/** Quanto entra em cada repetição, para quem veio aprender e para quem só passava. */
const LESSON = 0.2;
const GLANCE = 0.1;
/** Você escolheu a palavra: por este tempo elas não a trocam. */
const YOURS = 45;
/** Sozinha, a máquina diz cada palavra três vezes e passa. */
const TIMES = 3;
const BETWEEN = 2.4;
/** De quanto em quanto tempo uma criatura aperta, sabendo e não sabendo para que serve. */
const PRACTICED = 3.4;
const CURIOUS = 8;
export const theMachine = (world: World): SceneryPiece | null =>
  world.hasResource(SceneryResource) ? findComputer(world.getResource(SceneryResource)) : null;

/** Um jardim de antes dos verbos pode ter a máquina parada num nome. */
function conceptOn(machine: SceneryPiece): number {
  if (!CONCEPTS.includes(machine.word)) machine.word = CONCEPTS[0]!;
  return machine.word;
}

/** Quem está na frente da tela, com a cabeça livre para aprender. */
function classOf(world: World, machine: SceneryPiece): number[] {
  const pupils: number[] = [];
  world.store(Creature).forEach((_tag, id) => {
    const here = world.store(Transform).get(id);
    if (!here || Math.hypot(here.x - machine.x, here.y - machine.y) > SCREEN_RANGE) return;
    const needs = world.store(Needs).get(id);
    const emotions = world.store(Emotions).get(id);
    const mind = world.store(Mind).get(id);
    if (needs && emotions && mind && canLearn(needs, emotions, mind)) pupils.push(id);
  });
  return pupils;
}

export type Key = 'repeat' | 'back' | 'next';

/** VOCÊ aperta um botão. `false`: a máquina ainda estava falando. */
export function pressKey(world: World, key: Key): boolean {
  const machine = theMachine(world);
  if (!machine) return false;
  machine.pinned = YOURS;
  machine.auto = false;
  makeNoise(world, 'key', machine.x, machine.y);
  if (key !== 'repeat') {
    turnPage(machine, key === 'next' ? 1 : -1);
    summon(world, machine);
    return true;
  }
  const spoke = pronounce(world, machine, true);
  summon(world, machine);
  return spoke;
}

/** Tocar na tela: ela passa sozinha, até você tocar de novo. */
export function toggleAuto(world: World): boolean {
  const machine = theMachine(world);
  if (!machine) return false;
  machine.auto = !machine.auto;
  machine.turn = 0.3;
  machine.times = 0;
  makeNoise(world, 'key', machine.x, machine.y);
  if (machine.auto) summon(world, machine);
  return machine.auto;
}

function turnPage(machine: SceneryPiece, step: 1 | -1): void {
  const at = CONCEPTS.indexOf(conceptOn(machine));
  machine.word = CONCEPTS[(at + step + CONCEPTS.length) % CONCEPTS.length]!;
  machine.wordTimer = LIT;
  machine.times = 0;
}

/** A máquina diz a palavra, e quem está na frente tenta dizer também. */
function pronounce(world: World, machine: SceneryPiece, asked: boolean): boolean {
  if ((machine.hush ?? 0) > 0) return false;
  const word = conceptOn(machine);
  machine.hush = SPEAKING;
  machine.wordTimer = LIT;
  machine.times = (machine.times ?? 0) + 1;
  // Sem palavra escrita não há o que dizer: a tela mostra o desenho, muda.
  if (wordText(world, word) === '') return true;
  makeNoise(world, 'robot', machine.x, machine.y);
  const room = world.hasResource(ClassroomResource) ? world.getResource(ClassroomResource) : null;
  for (const id of classOf(world, machine)) {
    const deliberate = world.store(Mind).get(id)!.intent === 'study';
    // Quem acabou de aprender já diz a palavra na hora, dentro de `teachWord`.
    if (teachWord(world, id, word, deliberate ? LESSON : GLANCE)) continue;
    if (!room || !(deliberate || asked) || room.echoes.length > 8) continue;
    if (room.echoes.some((one) => one.id === id)) continue;
    room.echoes.push({ id, word, wait: 0.7 + world.rng.next() * 0.8, asked });
  }
  return true;
}

/** O barulho do botão chama quem está à toa por ali. */
function summon(world: World, machine: SceneryPiece): void {
  let here = 0;
  let nearest = -1;
  let away = SOMEONE;
  world.store(Creature).forEach((_tag, id) => {
    const spot = world.store(Transform).get(id);
    const mind = world.store(Mind).get(id);
    const needs = world.store(Needs).get(id);
    const emotions = world.store(Emotions).get(id);
    if (!spot || !mind || !needs || !emotions || !canLearn(needs, emotions, mind)) return;
    const distance = Math.hypot(spot.x - machine.x, spot.y - machine.y);
    if (distance > SOMEONE) return;
    if (mind.intent === 'study') {
      // Já está aqui, e você continua ensinando: ela fica.
      mind.commitment = Math.max(mind.commitment, 6);
      here += 1;
      return;
    }
    if (busy(world, id)) return;
    if (distance < away) {
      away = distance;
      nearest = id;
    }
    if (distance > CALLS) return;
    mind.attention = Math.max(mind.attention, 1.2);
    const curious = (world.store(Personality).get(id)?.curiosity ?? 0.5) + emotions.curiosity;
    if (!world.rng.chance(0.25 + curious * 0.35)) return;
    come(world, id, machine);
    here += 1;
  });
  // Ninguém? Então a que está mais perto vem, de onde estiver. Num jardim de uma
  // criatura só, apertar um botão e nada acontecer parecia defeito.
  if (here === 0 && nearest >= 0) come(world, nearest, machine);
}

function come(world: World, id: number, machine: SceneryPiece): void {
  const mind = world.store(Mind).get(id)!;
  const spot = world.store(Transform).get(id)!;
  const away = Math.hypot(spot.x - machine.x, spot.y - machine.y);
  // Pedia companhia, e você chamou: era isso.
  if (world.hasComponent(Plea)) world.store(Plea).remove(id);
  mind.intent = 'study';
  mind.targetEntity = -1;
  mind.targetX = machine.x + AT_DESK.x + world.rng.range(-14, 14);
  mind.targetY = machine.y + AT_DESK.y;
  mind.commitment = Math.max(9, away / 24);
  mind.pause = 0.25;
}

/** O que ela larga para vir: queria brincar, queria companhia, trazia um presente. */
const IDLE_PLEAS: ReadonlySet<number> = new Set([PLEA.none, PLEA.play, PLEA.company, PLEA.thanks]);

const busy = (world: World, id: number): boolean =>
  inTheCage(world, id) ||
  orderOf(world, id) !== 0 ||
  !IDLE_PLEAS.has(pleaOf(world, id)) ||
  (world.hasComponent(Company) && world.store(Company).has(id)) ||
  (world.hasComponent(Carried) && world.store(Carried).has(id));

export const computerSystem: System = {
  name: 'computer',
  update(world, dt) {
    const machine = theMachine(world);
    if (!machine) return;
    conceptOn(machine);
    machine.hush = Math.max(0, (machine.hush ?? 0) - dt);
    machine.wordTimer = Math.max(0, machine.wordTimer - dt);
    machine.pinned = Math.max(0, (machine.pinned ?? 0) - dt);
    machine.turn = Math.max(0, (machine.turn ?? 0) - dt);
    repeatAfter(world, dt);
    if (machine.turn > 0) return;

    if (machine.auto) {
      if ((machine.times ?? 0) >= TIMES) turnPage(machine, 1);
      pronounce(world, machine, true);
      machine.turn = BETWEEN;
      return;
    }

    // Alguém ao alcance dos botões, que veio aqui para isso.
    const pupils = classOf(world, machine);
    const presser = pupils.find((id) => {
      if (world.store(Mind).get(id)!.intent !== 'study') return false;
      const here = world.store(Transform).get(id)!;
      return Math.hypot(here.x - machine.x, here.y - machine.y) < BUTTON_RANGE;
    });
    if (presser === undefined) {
      machine.turn = 0.4;
      return;
    }
    const learned = knowsVerb(world.store(Words).get(presser));
    makeNoise(world, 'key', machine.x, machine.y, 0.5);
    const lesson = machine.pinned > 0 ? machine.word : nextLesson(world, pupils, machine.word);
    if (lesson !== machine.word) {
      // Passa página por página, como quem procura.
      turnPage(machine, 1);
      machine.turn = 0.5;
      return;
    }
    pronounce(world, machine, false);
    machine.turn = (learned ? PRACTICED : CURIOUS) * (0.8 + world.rng.next() * 0.5);
  },
};

const knowsVerb = (lexicon: Lexicon | undefined): boolean =>
  !!lexicon && CONCEPTS.some((word) => lexicon.knows(word));

/** Quem ouviu a máquina tenta dizer, cada uma no seu tempo. */
function repeatAfter(world: World, dt: number): void {
  if (!world.hasResource(ClassroomResource)) return;
  const room = world.getResource(ClassroomResource);
  if (room.echoes.length === 0) return;
  room.echoes = room.echoes.filter((echo) => {
    echo.wait -= dt;
    if (echo.wait > 0) return true;
    const grasp = world.store(Words).get(echo.id)?.graspOf(echo.word);
    if (grasp === undefined || !world.store(Creature).has(echo.id)) return false;
    if (!world.hasResource(SpeechResource)) return false;
    const said = world.getResource(SpeechResource);
    if (said.length < 24) {
      said.push({
        speaker: echo.id,
        word: echo.word,
        to: -1,
        text: babble(wordText(world, echo.word), grasp, world.rng.next()),
        ...(echo.asked ? { tone: 'lesson' as const } : {}),
      });
    }
    return false;
  });
}

/**
 * QUAL PALAVRA ELAS ESTUDAM AGORA.
 *
 * Terminam o que começaram. Enquanto a turma presente não dominar a palavra da tela,
 * ela não muda. A primeira versão mostrava sempre a menos sabida: parecia justo e era
 * desastroso — vinte e cinco mil lições dadas, zero palavras aprendidas. Ensinar é
 * insistir.
 */
function nextLesson(world: World, pupils: readonly number[], current: number): number {
  const average = (word: number): number => {
    if (wordText(world, word) === '') return 1;
    let total = 0;
    for (const id of pupils) total += world.store(Words).get(id)?.graspOf(word) ?? 0;
    return total / pupils.length;
  };
  if (average(current) < KNOWN) return current;
  let best = current;
  let highest = -1;
  for (const word of CONCEPTS) {
    const grasp = average(word);
    if (grasp < KNOWN && grasp > highest) {
      highest = grasp;
      best = word;
    }
  }
  return best;
}

// --- O QUE A TELA GRANDE MOSTRA -----------------------------------------------

export interface PupilView {
  id: number;
  name: string;
  look: Look;
  /** 0..1 — 1 é sabida de cor. */
  grasp: number;
  knows: boolean;
}

export interface ComputerView {
  x: number;
  y: number;
  word: number;
  text: string;
  at: number;
  auto: boolean;
  speaking: boolean;
  /** Quem está na frente, e o quanto cada uma já sabe desta. */
  pupils: PupilView[];
  /** De cada conceito, o quanto a melhor da turma já sabe — as luzinhas. */
  lights: number[];
}

export function computerView(world: World): ComputerView | null {
  const machine = theMachine(world);
  if (!machine) return null;
  const word = conceptOn(machine);
  const ids = classOf(world, machine);
  return {
    x: machine.x,
    y: machine.y,
    word,
    text: wordText(world, word),
    at: CONCEPTS.indexOf(word),
    auto: machine.auto ?? false,
    speaking: (machine.hush ?? 0) > 0,
    pupils: ids.slice(0, 6).flatMap((id) => {
      const look = world.store(Appearance).get(id)?.look;
      const lexicon = world.store(Words).get(id);
      if (!look || !lexicon) return [];
      return [
        {
          id,
          name: world.store(Identity).get(id)?.name ?? '?',
          look,
          grasp: Math.min(1, lexicon.graspOf(word) / KNOWN),
          knows: lexicon.knows(word),
        },
      ];
    }),
    lights: CONCEPTS.map((concept) =>
      ids.reduce(
        (most, id) => Math.max(most, world.store(Words).get(id)?.graspOf(concept) ?? 0),
        0,
      ),
    ),
  };
}
