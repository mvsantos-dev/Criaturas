import { POWER_COUNT, POWER_PALETTE } from './powers';
import { TOOL_COUNT } from './tools';

/**
 * O LADO DE LÁ DA MÃO.
 *
 * O cinto cuida e os poderes governam. Faltava o terceiro jeito de ser grande perto
 * de quem é pequeno: METER MEDO. Uma pedra que cai do céu e fecha o caminho, um tapa,
 * um rugido, uma coisa solta no mato.
 *
 * Nada aqui é de graça para quem recebe, e nada é de graça para você: elas lembram,
 * contam umas para as outras, e um jardim que treme obedece — mas não vem mais
 * encostar a cabeça na sua mão. É uma escolha de verdade porque os dois lados
 * funcionam.
 *
 * E o tapa ensina. Em 1996 já era assim: a mão que faz cócegas diz "isso", a que
 * bate diz "isso não", e as duas falam da última coisa que ela fez.
 *
 * Os números vêm depois dos poderes: na mão cabe uma coisa por vez.
 */
const FIRST = TOOL_COUNT + POWER_COUNT;

export const DEED = {
  /** 🪨 Uma pedra do céu: sozinha, em muro, ou em volta de alguém. */
  stone: 18,
  /** 🖐️ Um tapa. */
  slap: 19,
  /** 📢 Um rugido que passa pelo jardim. */
  roar: 20,
  /** 👹 Solta uma fera. */
  beast: 21,
} as const;

export type DeedId = (typeof DEED)[keyof typeof DEED];

export const DEEDS: readonly DeedId[] = Object.values(DEED);
export const DEED_COUNT = DEEDS.length;
export const isDeed = (tool: number): tool is DeedId => tool >= FIRST && tool < FIRST + DEED_COUNT;

export interface DeedInfo {
  name: string;
  hint: string;
  /** A tecla, na fileira de baixo do teclado. */
  key: string;
  /** O anel que a mão mostra, em pixels de mundo. */
  radius: number;
  color: number;
}

const INFO: Record<DeedId, DeedInfo> = {
  [DEED.stone]: {
    name: 'pedra',
    hint: 'toque o chão, arraste para fazer um muro, ou toque uma criatura para cercar',
    key: 'z',
    radius: 14,
    color: 0xd3d7dc,
  },
  [DEED.slap]: {
    name: 'tapa',
    hint: 'toque nela: dói, e diz que o que ela fazia era errado',
    key: 'x',
    radius: 0,
    color: 0xff9a6a,
  },
  [DEED.roar]: {
    name: 'rugido',
    hint: 'toque o chão: quem estiver no círculo congela, corre ou desmaia',
    key: 'c',
    radius: 190,
    color: 0xff6a4a,
  },
  [DEED.beast]: {
    name: 'fera',
    hint: 'toque o chão para soltar; toque nela para mandar embora',
    key: 'v',
    radius: 24,
    color: 0xa66be0,
  },
};

export const deedInfo = (deed: DeedId): DeedInfo => INFO[deed];
/** O gesto daquela tecla, ou -1. */
export const deedForKey = (key: string): number =>
  DEEDS.find((deed) => INFO[deed].key === key.toLowerCase()) ?? -1;

/** As mesmas letras dos poderes, com as cores que só o medo usa. */
export const DEED_PALETTE: Readonly<Record<string, number>> = {
  ...POWER_PALETTE,
  h: 0xc3c8ce,
  s: 0x969ca4,
  S: 0x666c76,
  f: 0xf0c08c,
  F: 0xcf9460,
  v: 0x5a3a86,
  V: 0x33214f,
  e: 0xff5a3c,
};

const ART: Record<DeedId, readonly string[]> = {
  [DEED.stone]: [
    '................',
    '......kkkkk.....',
    '....kkhhhhhkk...',
    '...khhhhhhsssk..',
    '..khhhhhssssssk.',
    '..khhhsssssssSk.',
    '.khhhssssssssSk.',
    '.khhsssskksssSSk',
    '.khssssskssssSSk',
    'khsssssssssssSSk',
    'kssskkssssssSSSk',
    'ksssskssssssSSSk',
    'kSssssssssSSSSSk',
    '.kSSSSSSSSSSSSk.',
    '..kkkkkkkkkkkk..',
    '................',
  ],
  [DEED.slap]: [
    '......k.k.......',
    '....kkfkfkk..o..',
    '....kfkfkfk...o.',
    '....kfkfkfkk.o..',
    '....kfkfkfkfk.o.',
    '....kfkfkfkfk..o',
    '.kk.kfffffffk.o.',
    'kffkkffffffFk..o',
    'kfffkffffffFk.o.',
    '.kfffffffffFk..o',
    '..kffffffffFk.o.',
    '...kffffffFk....',
    '....kfffFFk.....',
    '.....kFFFk......',
    '.....kkkkk......',
    '................',
  ],
  [DEED.roar]: [
    '................',
    '...kkkkkkkkkk...',
    '..krrrrrrrrrrk..',
    '.krrkkkkkkkkrrk.',
    '.krkwwkwwkwwkrk.',
    '.krkwwkwwkwwkrk.',
    '.krkkwkkkkwkkrk.',
    '.krkkkkkkkkkkrk.',
    '.krkkkPPPPkkkrk.',
    '.krkkPPPPPPkkrk.',
    '.krkwPPPPPPwkrk.',
    '.krkwwkPPkwwkrk.',
    '.krrkkkkkkkkrrk.',
    '..krrrrrrrrrrk..',
    '...kkkkkkkkkk...',
    '................',
  ],
  [DEED.beast]: [
    '.k............k.',
    'kvk..........kvk',
    'kvvk.kkkkkk.kvvk',
    'kVvvkvvvvvvkvvVk',
    '.kVvvvvvvvvvvVk.',
    '.kvvvvvvvvvvvvk.',
    'kvveevvvvvveevvk',
    'kvveyevvvveyevvk',
    'kvvveevvvveevvvk',
    'kvvvvvvvvvvvvvvk',
    'kvkkkkkkkkkkkkvk',
    'kvkwkwkkwkkwkwvk',
    'kVkkkkkkkkkkkkVk',
    '.kVkwkkwwkkwkVk.',
    '..kVVVVVVVVVVk..',
    '...kkkkkkkkkk...',
  ],
};

export const deedArt = (deed: DeedId): readonly string[] => ART[deed];
