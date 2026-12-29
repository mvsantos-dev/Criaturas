import { FEEL_ART, FEEL_INK, type Feel } from '@core';

/**
 * OS ÍCONES, desenhados em letras.
 *
 * Emoji muda de cara em cada sistema e nunca é do mesmo mundo que o jogo. Estes
 * são: nove por nove, com a mesma grade do jardim. Ler o código é ver o ícone.
 */
const PALETTE: Record<string, string> = {
  k: '#4a2c22',
  r: '#e0566a',
  p: '#f59aa8',
  w: '#fff6e4',
  g: '#6faa4c',
  G: '#4a8038',
  b: '#5fb0e0',
  B: '#3a80b8',
  y: '#f5c842',
  o: '#e0922c',
  n: '#8a5a38',
  s: '#c9bca4',
  d: '#9a8b76',
  v: '#7a6ad0',
};

const ART = {
  heart: [
    '.kk...kk.',
    'krpk.krrk',
    'kprrkrrrk',
    'krrrrrrrk',
    'krrrrrrrk',
    '.krrrrrk.',
    '..krrrk..',
    '...krk...',
    '....k....',
  ],
  heartHalf: [
    '.kk...kk.',
    'krpk.kssk',
    'kprrksssk',
    'krrrrsssk',
    'krrrrsssk',
    '.krrrssk.',
    '..krrsk..',
    '...krk...',
    '....k....',
  ],
  heartOff: [
    '.kk...kk.',
    'kssk.kssk',
    'ksssksssk',
    'ksssssssk',
    'ksssssssk',
    '.ksssssk.',
    '..ksssk..',
    '...ksk...',
    '....k....',
  ],
  heartBroken: [
    '.kk...kk.',
    'kddk.kddk',
    'kdddk.ddk',
    'kddk.kddk',
    'kdddk.ddk',
    '.kdk.kdk.',
    '..kdk.k..',
    '...kk....',
    '....k....',
  ],
  fruit: [
    '....kG...',
    '...kGGk..',
    '.kkrkrkk.',
    'krrrrrrrk',
    'krprrrrrk',
    'krprrrrrk',
    'krrrrrrok',
    '.krrrrok.',
    '..kk.kk..',
  ],
  drop: [
    '....k....',
    '...kbk...',
    '...kbk...',
    '..kbbbk..',
    '.kbwbbbk.',
    '.kbwbbBk.',
    '.kbbbBBk.',
    '..kBBBk..',
    '...kkk...',
  ],
  moon: [
    '...kkk...',
    '..kyyk...',
    '.kyyk....',
    '.kyyk....',
    '.kyyk...k',
    '.kyyykkyk',
    '..kyyyyk.',
    '...kkkk..',
    '.........',
  ],
  leaf: [
    '......kkk',
    '....kkggk',
    '...kggGgk',
    '..kggGggk',
    '.kggGggk.',
    '.kgGggk..',
    '.kGggk...',
    '.kkkk....',
    'kk.......',
  ],
  eye: [
    '.........',
    '..kkkkk..',
    '.kwwwwwk.',
    'kwwbkbwwk',
    'kwwbkbwwk',
    '.kwwwwwk.',
    '..kkkkk..',
    '.........',
    '.........',
  ],
  /** Os quatro botões da máquina, e o balão de falar. */
  again: [
    '..rrrrr..',
    '.r.....r.',
    'r.......r',
    'r........',
    'r........',
    'r.....rrr',
    'r......r.',
    '.r....r..',
    '..rrrr...',
  ],
  back: [
    '....r....',
    '...rr....',
    '..rrr....',
    '.rrrrrrr.',
    'rrrrrrrr.',
    '.rrrrrrr.',
    '..rrr....',
    '...rr....',
    '....r....',
  ],
  next: [
    '....r....',
    '....rr...',
    '....rrr..',
    '.rrrrrrr.',
    '.rrrrrrrr',
    '.rrrrrrr.',
    '....rrr..',
    '....rr...',
    '....r....',
  ],
  enter: [
    '.......rr',
    '.......rr',
    '..r....rr',
    '.rr....rr',
    'rrrrrrrrr',
    'rrrrrrrrr',
    '.rr......',
    '..r......',
    '.........',
  ],
  talk: [
    '.kkkkkkk.',
    'kwwwwwwwk',
    'kwwwwwwwk',
    'kwkwkwkwk',
    'kwwwwwwwk',
    'kwwwwwwwk',
    '.kkwkkkk.',
    '..kwk....',
    '...k.....',
  ],
  close: [
    '.........',
    '.kk...kk.',
    '..kk.kk..',
    '...kkk...',
    '...kkk...',
    '..kk.kk..',
    '.kk...kk.',
    '.........',
    '.........',
  ],
  pencil: [
    '......kk.',
    '.....kopk',
    '....kyokk',
    '...kyyok.',
    '..kyyok..',
    '.kyyok...',
    '.kwok....',
    '.kkk.....',
    '.........',
  ],
  book: [
    '.........',
    '.kkk.kkk.',
    'kwwwkwwwk',
    'kwdwkwdwk',
    'kwwwkwwwk',
    'kwdwkwdwk',
    'kwwwkwwwk',
    '.kkkkkkk.',
    '.........',
  ],
  tree: [
    '...kkk...',
    '..kgggk..',
    '.kggGggk.',
    '.kgGgggk.',
    '..kgggk..',
    '...knk...',
    '...knk...',
    '...knk...',
    '..kkkkk..',
  ],
  stone: [
    '....r....',
    '...kkk...',
    '..kwwsk..',
    '.kwsssdk.',
    '.kwkkkdk.',
    '.kwsssdk.',
    '.kwkkkdk.',
    '.kwsssdk.',
    'GkkkkkkkG',
  ],
  puzzle: [
    '...kkk...',
    '...kgk...',
    'kkkkgkkkk',
    'kgggggggk',
    'kgggGGkkk',
    'kggggGk..',
    'kgggGGkkk',
    'kGGGGGGGk',
    'kkkkkkkkk',
  ],
  mail: [
    '.........',
    'kkkkkkkkk',
    'kwwwwwwwk',
    'kswwwwwsk',
    'kwswwwswk',
    'kwwsrswwk',
    'kwwwrwwwk',
    'kwwwwwwwk',
    'kkkkkkkkk',
  ],
  scope: [
    '..kkk....',
    '..kBk....',
    '..kBBk...',
    '...kBBkk.',
    '....kk.dk',
    '.kkkkk.dk',
    '......kdk',
    '..kkkkdk.',
    'kkkkkkkkk',
  ],
  flask: [
    '..kkkkk..',
    '...kwk...',
    '...kwk...',
    '..kwwwk..',
    '..kwggk..',
    '.kgggGgk.',
    '.kgGgggk.',
    '.kggggGk.',
    '..kkkkk..',
  ],
  crate: [
    '.........',
    'kkkkkkkkk',
    'knonononk',
    'kkkkkkkkk',
    'koonnnook',
    'knookoonk',
    'knnookonk',
    'koonnnook',
    'kkkkkkkkk',
  ],
  question: [
    '..kkkkk..',
    '.kk...kk.',
    '......kk.',
    '.....kk..',
    '....kk...',
    '....kk...',
    '.........',
    '....kk...',
    '....kk...',
  ],
  sound: [
    '....k....',
    '...kk..k.',
    'kkkwk...k',
    'kwwwk.k.k',
    'kwwwk.k.k',
    'kwwwk.k.k',
    'kkkwk...k',
    '...kk..k.',
    '....k....',
  ],
  mute: [
    '....k....',
    '...kk....',
    'kkkwk.k.k',
    'kwwwk.kkk',
    'kwwwk..k.',
    'kwwwk.kkk',
    'kkkwk.k.k',
    '...kk....',
    '....k....',
  ],
  star: [
    '....k....',
    '...kyk...',
    '...kyk...',
    'kkkyyykkk',
    'kyywyyyok',
    '.kyyyyok.',
    '..kyyok..',
    '.kyokook.',
    '.kkk.kkk.',
  ],
  speech: [
    '.kkkkkkk.',
    'kwwwwwwwk',
    'kwkwkwkwk',
    'kwwwwwwwk',
    '.kkwwkkk.',
    '...kwk...',
    '...kk....',
    '...k.....',
    '.........',
  ],
  home: [
    '....k....',
    '...krk...',
    '..krrrk..',
    '.krrrrrk.',
    'kkkkkkkkk',
    '.kwwkwwk.',
    '.kwknkwk.',
    '.kwknkwk.',
    '.kkkkkkk.',
  ],
  sprout: [
    '.........',
    '.kkk.kkk.',
    'kgggkgGGk',
    '.kggkGGk.',
    '..kkGkk..',
    '...kGk...',
    '...kGk...',
    '.knnnnnk.',
    '..kkkkk..',
  ],
} as const;

export type IconName = keyof typeof ART;

/** O desenho de um sentimento: o mesmo que aparece na nuvem em cima dela. */
export function FeelIcon({ feel, size = 18 }: { feel: Feel; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {FEEL_ART[feel].flatMap((row, y) =>
        [...row].map((letter, x) => {
          const ink = FEEL_INK[letter];
          if (ink === undefined) return null;
          return (
            <rect
              key={y * 9 + x}
              x={x}
              y={y}
              width={1}
              height={1}
              fill={`#${ink.toString(16).padStart(6, '0')}`}
            />
          );
        }),
      )}
    </svg>
  );
}

export function PixelIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  const rects = [];
  const art = ART[name];
  for (let y = 0; y < 9; y++) {
    for (let x = 0; x < 9; x++) {
      const fill = PALETTE[art[y]?.[x] ?? '.'];
      if (fill) rects.push(<rect key={y * 9 + x} x={x} y={y} width={1} height={1} fill={fill} />);
    }
  }
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {rects}
    </svg>
  );
}
