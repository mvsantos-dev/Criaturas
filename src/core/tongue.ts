import { WORD_TEXT } from './language';
import type { Rng } from './rng';
import { isRude } from './rude';

/**
 * A LÍNGUA DELAS.
 *
 * As palavras do computador são SUAS: "fruta", "água", "casa". Uma criatura pode
 * aprendê-las, mas nunca as inventou. Aqui mora o contrário — a língua que
 * ninguém ensinou, nem você, nem quem escreveu o jogo.
 *
 * O mecanismo é o "jogo de nomear", e cabe em três linhas:
 *
 * 1. quem precisa falar de uma coisa e não tem palavra INVENTA uma;
 * 2. quem escuta GUARDA, e se já conhecia, aposta mais naquela;
 * 3. o que ninguém repete, SOME.
 *
 * Não há dicionário, não há votação e não há língua certa. Uma dúzia de nomes
 * para "água" nascem, competem de boca em boca, e em algum momento quase todo
 * mundo está dizendo o mesmo — sem que ninguém tenha decidido. E quando um grupo
 * se muda para longe, a palavra dele vai mudando sozinha até os dois lados não se
 * entenderem mais.
 *
 * Tudo aqui é dado simples, porque a língua de um jardim é parte do que se
 * guarda.
 */

/**
 * DO QUE DÁ PARA FALAR.
 *
 * As dez primeiras são as mesmas do vocabulário humano, com os mesmos números —
 * é o que permite traduzir. As outras são coisas que elas precisam dizer e que
 * uma tela não ensina: querer, recusar, agradecer.
 */
export const MEANING = {
  food: 0,
  water: 1,
  tree: 2,
  rock: 3,
  /** VOCÊ. O nome que elas dão a quem mexe no mundo. */
  player: 4,
  friend: 5,
  sleep: 6,
  danger: 7,
  baby: 8,
  home: 9,
  want: 10,
  no: 11,
  good: 12,
  rain: 13,
  thunder: 14,
  play: 15,
  thanks: 16,
  gift: 17,
  look: 18,
} as const;

export type MeaningId = (typeof MEANING)[keyof typeof MEANING];

/** A tradução de cada uma, para quando você já a decifrou. */
export const MEANING_TEXT: readonly string[] = [
  // Só os nomes de sempre: os verbos da máquina não são da língua delas.
  ...WORD_TEXT.slice(0, 10),
  'quero',
  'não',
  'bom',
  'chuva',
  'trovão',
  'brincar',
  'valeu',
  'presente',
  'olha',
];

export const MEANING_COUNT = MEANING_TEXT.length;

/**
 * O SOTAQUE: de que sons uma boca é capaz.
 *
 * Cada família tem poucos, e é por isso que ela soa como ela mesma: um grupo que
 * só tem `m`, `b` e `u` nunca vai dizer nada parecido com quem tem `k`, `t` e `i`.
 * Passa dos pais para os filhos com um desvio pequeno, e é nesse desvio que mora
 * o dialeto.
 */
export interface Sounds {
  /** Consoantes que abrem sílaba. */
  open: string;
  vowels: string;
  /** Como uma palavra pode terminar. Vazio = só em vogal. */
  close: string;
}

export interface Saying {
  form: string;
  /** O quanto ela aposta nesta palavra, 0..1. */
  weight: number;
}

/** O que UMA criatura sabe da língua do seu povo. */
export interface TongueState {
  sounds: Sounds;
  /** Para cada significado, as formas que ela conhece. */
  words: Saying[][];
  /** Segundos até ter o que dizer de novo. */
  next: number;
  /** De que ela vai falar quando for a vez dela numa conversa, ou -1. */
  reply: number;
  /** A segunda palavra da frase, quando ela já sabe as duas que quer dizer. */
  also?: number | undefined;
  /** Quantas palavras saíram da cabeça dela, e de mais ninguém. */
  coined: number;
  /** Segundos até ela poder dar o alarme (de novo, ou depois de ouvir um). */
  hush: number;
}

const CONSONANTS = 'mnbpdtkglrvzsfxj';
const VOWELS = 'aeiou';
const ENDINGS = 'nmrlsx';
/** Mais que isto na cabeça para a mesma coisa é ruído. */
const MAX_SAYINGS = 4;
/** Abaixo disto a palavra some. */
const FORGOTTEN = 0.06;
/** A aposta inicial de quem inventou, e de quem acabou de ouvir. */
const COINED = 0.5;
const HEARD = 0.34;
/** O que cada uso bem-sucedido acrescenta, e o que tira das rivais. */
const REWARD = 0.18;
const RIVALRY = 0.15;
/** A chance de um filhote dobrar a sílaba em vez de juntar duas. */
const BABBLE = 0.5;

const pickLetters = (from: string, count: number, rng: Rng): string => {
  const pool = [...from];
  let picked = '';
  while (picked.length < count && pool.length > 0) {
    picked += pool.splice(rng.int(pool.length), 1)[0];
  }
  return picked;
};

/** Os sons de uma família que ainda não existe. */
export function freshSounds(rng: Rng): Sounds {
  return {
    open: pickLetters(CONSONANTS, 5, rng),
    vowels: pickLetters(VOWELS, 3, rng),
    close: rng.chance(0.55) ? pickLetters(ENDINGS, 1, rng) : '',
  };
}

/** O sotaque do filho: o dos pais, com uma letra fora do lugar de vez em quando. */
export function inheritSounds(sounds: Sounds, rng: Rng, drift = 0.22): Sounds {
  const child = { ...sounds };
  if (rng.chance(drift)) {
    const outside = [...CONSONANTS].filter((letter) => !child.open.includes(letter));
    const at = rng.int(child.open.length);
    child.open = child.open.slice(0, at) + rng.pick(outside) + child.open.slice(at + 1);
  }
  if (rng.chance(drift * 0.5)) {
    const outside = [...VOWELS].filter((letter) => !child.vowels.includes(letter));
    const at = rng.int(child.vowels.length);
    child.vowels = child.vowels.slice(0, at) + rng.pick(outside) + child.vowels.slice(at + 1);
  }
  if (rng.chance(drift * 0.4)) child.close = child.close ? '' : pickLetters(ENDINGS, 1, rng);
  return child;
}

export function createTongue(sounds: Sounds): TongueState {
  return {
    sounds,
    words: Array.from({ length: MEANING_COUNT }, () => []),
    next: 6,
    reply: -1,
    coined: 0,
    hush: 0,
  };
}

const vowelish = (letter: string): boolean => VOWELS.includes(letter);

/**
 * INVENTA UMA PALAVRA.
 *
 * Filhote muitas vezes dobra a sílaba — "bobo", "nini" —, que é o que filhote de
 * gente também faz: é o mais fácil de dizer. Adulto junta duas ou três diferentes.
 */
export function coin(sounds: Sounds, baby: boolean, rng: Rng): string {
  for (let tries = 0; tries < 24; tries++) {
    const syllable = (): string => rng.pick([...sounds.open]) + rng.pick([...sounds.vowels]);
    let form = syllable();
    if (baby && rng.chance(BABBLE)) form += form;
    else {
      const more = rng.chance(0.28) ? 2 : 1;
      for (let i = 0; i < more; i++) form += syllable();
    }
    if (sounds.close && rng.chance(0.4)) form += rng.pick([...sounds.close]);
    if (!isRude(form)) return form;
  }
  // Uma família de sons infelizes demais: pede emprestado o que qualquer boca sabe.
  const soft = (): string => rng.pick(['la', 'le', 'lo', 'ma', 'mo', 'na', 'no', 'nu', 'lu']);
  return soft() + soft() + soft();
}

/**
 * OUVIR ERRADO.
 *
 * É daqui que vem toda mudança: uma vogal que escorrega, uma consoante trocada
 * por uma que a boca dela sabe fazer. Uma vez só não é nada; mil vezes, é outra
 * língua.
 */
export function mishear(form: string, sounds: Sounds, rng: Rng): string {
  for (let tries = 0; tries < 8; tries++) {
    const at = rng.int(form.length);
    const letter = form[at]!;
    const pool = [...(vowelish(letter) ? sounds.vowels : sounds.open)].filter((l) => l !== letter);
    if (pool.length === 0) continue;
    const changed = form.slice(0, at) + rng.pick(pool) + form.slice(at + 1);
    if (!isRude(changed)) return changed;
  }
  return form;
}

/** A palavra em que ela mais aposta para aquilo, ou `null` se não tem nenhuma. */
export function favourite(tongue: TongueState, meaning: number): Saying | null {
  let best: Saying | null = null;
  for (const saying of tongue.words[meaning] ?? []) {
    if (!best || saying.weight > best.weight) best = saying;
  }
  return best;
}

/**
 * O que ela entende por aquele som. `-1` = nunca ouviu.
 *
 * Um som pode querer dizer duas coisas para a mesma criatura; vale a que pesa
 * mais.
 */
export function understand(tongue: TongueState, form: string): number {
  let meaning = -1;
  let weight = 0;
  for (let i = 0; i < tongue.words.length; i++) {
    for (const saying of tongue.words[i]!) {
      if (saying.form === form && saying.weight > weight) {
        weight = saying.weight;
        meaning = i;
      }
    }
  }
  return meaning;
}

export const knowsSaying = (tongue: TongueState, meaning: number, form: string): boolean =>
  (tongue.words[meaning] ?? []).some((saying) => saying.form === form);

function keep(tongue: TongueState, meaning: number, form: string, weight: number): void {
  const sayings = tongue.words[meaning]!;
  sayings.push({ form, weight });
  if (sayings.length <= MAX_SAYINGS) return;
  let weakest = 0;
  for (let i = 1; i < sayings.length; i++) {
    if (sayings[i]!.weight < sayings[weakest]!.weight) weakest = i;
  }
  sayings.splice(weakest, 1);
}

/** Inventa e guarda. Devolve a palavra nova. */
export function invent(tongue: TongueState, meaning: number, baby: boolean, rng: Rng): string {
  let form = coin(tongue.sounds, baby, rng);
  // O mesmo som para duas coisas seria uma língua com defeito de fábrica.
  for (let tries = 0; tries < 6 && understand(tongue, form) >= 0; tries++) {
    form = coin(tongue.sounds, baby, rng);
  }
  keep(tongue, meaning, form, COINED);
  tongue.coined += 1;
  return form;
}

/** Aprende uma palavra alheia sem conversa: o que se traz de casa. */
export function adopt(tongue: TongueState, meaning: number, form: string, weight: number): void {
  if (!knowsSaying(tongue, meaning, form)) keep(tongue, meaning, form, weight);
}

/** Usou e deu certo: aposta mais nesta, menos nas rivais. */
export function settle(tongue: TongueState, meaning: number, form: string, strength = 1): void {
  const sayings = tongue.words[meaning]!;
  for (let i = sayings.length - 1; i >= 0; i--) {
    const saying = sayings[i]!;
    if (saying.form === form) {
      saying.weight = Math.min(1, saying.weight + REWARD * strength);
    } else {
      saying.weight -= RIVALRY * strength;
      if (saying.weight < FORGOTTEN) sayings.splice(i, 1);
    }
  }
  // Um som, uma coisa. Se "lala" era casa e agora todo mundo o usa para perigo,
  // a casa precisa de outro nome — senão o aviso vira convite.
  for (let other = 0; other < tongue.words.length; other++) {
    if (other === meaning) continue;
    const rest = tongue.words[other]!;
    for (let i = rest.length - 1; i >= 0; i--) {
      if (rest[i]!.form !== form) continue;
      rest[i]!.weight -= RIVALRY * strength;
      if (rest[i]!.weight < FORGOTTEN) rest.splice(i, 1);
    }
  }
}

/**
 * ESCUTAR.
 *
 * Devolve se ela JÁ entendia — é o que separa uma conversa de um som. Quem não
 * conhecia a palavra a leva para casa, do jeito que ouviu.
 */
export function listen(
  tongue: TongueState,
  meaning: number,
  form: string,
  slip: number,
  rng: Rng,
): boolean {
  if (knowsSaying(tongue, meaning, form)) {
    settle(tongue, meaning, form);
    return true;
  }
  keep(tongue, meaning, rng.chance(slip) ? mishear(form, tongue.sounds, rng) : form, HEARD);
  return false;
}

/**
 * Esquece o que nunca devia ter sido dito: um jardim guardado antes de o filtro
 * melhorar ainda sabe a palavra, e a ensinaria aos filhos.
 */
export function washMouth(tongue: TongueState): void {
  for (const sayings of tongue.words) {
    for (let i = sayings.length - 1; i >= 0; i--) {
      if (isRude(sayings[i]!.form)) sayings.splice(i, 1);
    }
  }
}

/** De quantas coisas ela já sabe falar. */
export const fluency = (tongue: TongueState): number =>
  tongue.words.reduce((count, sayings) => count + (sayings.length > 0 ? 1 : 0), 0);

/** Quantas sílabas — o ritmo com que a voz a diz. */
export const beatsOf = (text: string): number =>
  Math.max(1, (text.match(/[aeiouáéíóúâêô]+/g) ?? []).length);
