import { MEANING, MEANING_COUNT, MEANING_TEXT } from '@core';
import type { World } from '@engine';
import { DictionaryResource, SpeechwaysResource, formsFor, type HeardWord } from '@simulation';
import type { Language } from '@ui/store/simulationStore';

/**
 * O CADERNO, do jeito que se lê.
 *
 * O jogo não diz "esta palavra quer dizer água": diz ONDE você a ouviu, e deixa
 * a conclusão com você. A cena é a pista, e três palpites errados dividem a linha
 * com o certo.
 */
const SCENE: Record<number, string> = {
  [MEANING.food]: 'com comida por perto',
  [MEANING.water]: 'na beira da água',
  [MEANING.tree]: 'debaixo dos galhos',
  [MEANING.rock]: 'perto das pedras',
  [MEANING.player]: 'olhando para a sua mão',
  [MEANING.friend]: 'no meio de uma conversa',
  [MEANING.sleep]: 'com os olhos pesados',
  [MEANING.danger]: 'correndo para longe',
  [MEANING.baby]: 'junto de quem é pequeno',
  [MEANING.home]: 'no canto onde dorme',
  [MEANING.want]: 'precisando de alguma coisa',
  [MEANING.no]: 'virando a cara',
  [MEANING.good]: 'de bem com a vida',
  [MEANING.rain]: 'com o céu caindo',
  [MEANING.thunder]: 'depois de um estrondo',
  [MEANING.play]: 'pulando de um lado para o outro',
  [MEANING.thanks]: 'depois de ganhar alguma coisa',
  [MEANING.gift]: 'diante de uma coisa nova',
  [MEANING.look]: 'apontando com o focinho',
};
const WRONG_GUESSES = 3;

const truthOf = (word: HeardWord): number => {
  let best = 0;
  for (let i = 1; i < word.evidence.length; i++) {
    if (word.evidence[i]! > word.evidence[best]!) best = i;
  }
  return best;
};

/** Um número que sai da própria palavra: os palpites não podem dançar na tela. */
const stirOf = (form: string): number =>
  [...form].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7);

function guessesFor(word: HeardWord, truth: number): Language['words'][number]['guesses'] {
  const picked = new Set([truth]);
  let stir = stirOf(word.form);
  while (picked.size < WRONG_GUESSES + 1) {
    stir = (stir * 1103515245 + 12345) >>> 0;
    picked.add((stir >>> 8) % MEANING_COUNT);
  }
  return [...picked]
    .sort((a, b) => ((a * 7 + stir) % 19) - ((b * 7 + stir) % 19))
    .map((meaning) => ({ meaning, text: MEANING_TEXT[meaning]! }));
}

export function readLanguage(world: World): Language {
  const { words } = world.getResource(DictionaryResource);
  const { common } = world.getResource(SpeechwaysResource);
  const known = new Set(words.filter((w) => w.meaning >= 0).map((w) => w.meaning));
  return {
    words: words
      .map((word) => {
        const truth = word.meaning >= 0 ? word.meaning : truthOf(word);
        const usual = common[truth];
        return {
          form: word.form,
          times: word.evidence.reduce((sum, times) => sum + times, 0),
          text: word.meaning >= 0 ? MEANING_TEXT[word.meaning]! : null,
          scene: SCENE[truth] ?? 'por aí',
          guesses: word.meaning >= 0 ? [] : guessesFor(word, truth),
          by: word.by,
          share: usual?.form === word.form ? usual.share : 0,
        };
      })
      .sort((a, b) => b.times - a.times),
    spoken: common.filter((one) => one.form !== '').length,
    known: known.size,
    yourName: formsFor(world, MEANING.player)[0] ?? null,
  };
}
