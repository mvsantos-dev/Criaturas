/**
 * OS SINAIS DE UM LAÇO: o que aparece em cima da cabeça de quem importa para a escolhida,
 * e na lista dela. O mesmo desenho nos dois lugares — quem aprende um lê o outro.
 */
export type TieSign = 'best' | 'friend' | 'rival' | 'idol' | 'fan';

export const TIE_ART: Readonly<Record<TieSign, readonly string[]>> = {
  // Coração com uma coroinha: é uma só.
  best: [
    '.k.k.k...',
    'kykykyk..',
    'kyyyyyk..',
    '.kkkkkk..',
    'krrkrrrk.',
    'krrrrrrk.',
    '.krrrrk..',
    '..krrk...',
    '...kk....',
  ],
  friend: [
    '.........',
    '.kk.kk...',
    'kppkrrk..',
    'kprrrrk..',
    'krrrrrk..',
    '.krrrk...',
    '..krk....',
    '...k.....',
    '.........',
  ],
  // Um raio entre as duas.
  rival: [
    '...kkkk..',
    '..koook..',
    '.koook...',
    'kooookkk.',
    '.kkkoook.',
    '..koook..',
    '.koook...',
    'kookk....',
    'kkk......',
  ],
  idol: [
    '...k.....',
    '..kyk....',
    'kkkykkk..',
    'kyywyyk..',
    '.kyyyk...',
    '.kyyyk...',
    'kyykyyk..',
    'kkk.kkk..',
    '.........',
  ],
  // Um olho arregalado: está olhando tudo o que ela faz.
  fan: [
    '.........',
    '..kkkkk..',
    '.kwwwwwk.',
    'kwwbbbwwk',
    'kwwbkbwwk',
    'kwwbbbwwk',
    '.kwwwwwk.',
    '..kkkkk..',
    '.........',
  ],
};

export const TIE_INK: Readonly<Record<string, number>> = {
  k: 0x3a2230,
  r: 0xe0566a,
  p: 0xffb3bd,
  y: 0xf5c842,
  o: 0xf0862c,
  w: 0xfff6e4,
  b: 0x5fb0e0,
};

export const TIE_WORD: Readonly<Record<TieSign, string>> = {
  best: 'inseparável',
  friend: 'amiga',
  rival: 'rival',
  idol: 'quem ela imita',
  fan: 'imita ela',
};
