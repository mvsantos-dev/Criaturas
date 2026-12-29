/**
 * O QUE UMA BOCA INVENTADA NÃO PODE INVENTAR.
 *
 * Sílaba sorteada cai em palavrão e em insulto com uma frequência constrangedora, em
 * português e em inglês, e o jogo é para qualquer idade. A lista é larga de propósito:
 * perder uma palavra inocente não custa nada — sorteia-se outra —, e deixar passar uma
 * ofensa custa caro. Já passou: um jardim batizou o perigo com um insulto racista.
 *
 * Vale para a língua delas, para o ouvir errado e para o balbucio das SUAS palavras:
 * "fruta" com a primeira sílaba trocada também sabe virar outra coisa.
 */
const ROOTS = [
  // Racismo e afins, em qualquer grafia que duas ou três sílabas alcancem.
  ...['nig', 'neg', 'mak', 'krio', 'jap', 'xin', 'guk', 'gok', 'kik', 'kaf', 'jud', 'naz'],
  ...['goril', 'mong', 'retar', 'aleij', 'arab', 'zuk', 'kum', 'kuk'],
  ...['pak', 'dago', 'gip', 'zulu', 'mulat', 'gaza', 'sapat', 'sida'],
  // Corpo e sexo.
  ...['xek', 'pek', 'perik', 'tabak', 'pelad', 'safad', 'mamad', 'lolit', 'buro', 'bura'],
  ...['ku', 'kok', 'dik', 'fuk', 'fak', 'fik', 'fag', 'tit', 'tet', 'pik', 'pir', 'pin', 'pau'],
  ...['pip', 'pen', 'put', 'pus', 'pis', 'xot', 'xan', 'xup', 'xix', 'xer', 'xib', 'xuk', 'bus'],
  ...['bun', 'bux', 'bix', 'bil', 'bog', 'tob', 'jeb', 'rol', 'rab', 'gos', 'goz', 'tez', 'tes'],
  ...['seks', 'sek', 'sex', 'ses', 'vag', 'viad', 'vad', 'fod', 'fud', 'furi', 'fiof', 'siri'],
  ...['anal', 'anus', 'nud', 'orgi', 'porn', 'pedo', 'ped', 'rap', 'estu', 'est', 'zon', 'vak'],
  // O resto do banheiro, e o que se grita no trânsito.
  ...['kag', 'kak', 'mij', 'mer', 'bos', 'bok', 'pei', 'kon', 'kor', 'karal', 'por', 'dro'],
  ...['tar', 'trans', 'babak', 'idiot', 'mata', 'mori', 'xut'],
];
const RUDE = new RegExp(ROOTS.join('|'));

/** Do jeito que se OUVE: sem acento, sem agá, e cê, quê e cá são o mesmo som. */
const heard = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '')
    .replace(/h/g, '')
    .replace(/[cq]/g, 'k')
    .replace(/y/g, 'i')
    .replace(/w/g, 'v');

export const isRude = (text: string): boolean => RUDE.test(heard(text));
