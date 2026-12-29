/**
 * AS CARAS — o que ela sente, em doze por sete pixels.
 *
 * A folha original tem um olho ótimo e quase nenhuma cara: uma barra preta em
 * cima do olho serve para triste, para bravo, para doente e para quem está
 * comendo. Aqui cada emoção tem o rosto dela, com os mesmos pixels e a mesma
 * tinta: olho branco de três por três, pupila preta, bochecha rosa, boca de um
 * traço.
 *
 * Três coisas fazem uma cara ser lida de longe, nesta ordem: para que lado a
 * sobrancelha cai (para dentro é raiva, para fora é tristeza), o tamanho da
 * pupila (miúda é medo) e se o canto da boca sobe ou desce. Tudo aqui sai daí.
 *
 * `W` branco do olho, `K` pupila e sobrancelha, `M` boca, `t` língua, `b`
 * bochecha, `c` lágrima, `r` coração, `g` enjoo. Ponto é pele.
 *
 * Dois quadros quando a cara se mexe: a boca que treme, a lágrima que desce.
 */
type Rows = readonly [string, string, string, string, string, string, string];

export interface Expression {
  frames: readonly Rows[];
  /** As orelhas murcham junto. */
  droop?: boolean;
}

export const FACE = {
  calm: 0,
  content: 1,
  happy: 2,
  laugh: 3,
  loved: 4,
  playful: 5,
  needy: 6,
  curious: 7,
  surprised: 8,
  sleepy: 9,
  asleep: 10,
  hungry: 11,
  sad: 12,
  crying: 13,
  angry: 14,
  afraid: 15,
  hurt: 16,
  sick: 17,
  shy: 18,
  bored: 19,
  proud: 20,
} as const;
export type FaceId = (typeof FACE)[keyof typeof FACE];

export const FACES: Record<FaceId, Expression> = {
  // A de sempre, sem mexer em um pixel.
  [FACE.calm]: {
    frames: [
      [
        '............',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..b......b..',
        '....M..M....',
        '.....MM.....',
      ],
    ],
  },
  [FACE.content]: {
    frames: [
      [
        '............',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '.bb......bb.',
        '...M....M...',
        '....MMMM....',
      ],
    ],
  },
  [FACE.happy]: {
    frames: [
      [
        '............',
        '...K....K...',
        '..K.K..K.K..',
        '............',
        '.bb......bb.',
        '...M....M...',
        '....MMMM....',
      ],
    ],
  },
  [FACE.laugh]: {
    frames: [
      [
        '............',
        '...K....K...',
        '..K.K..K.K..',
        '............',
        '.bb......bb.',
        '...MMMMMM...',
        '....MttM....',
      ],
      [
        '............',
        '...K....K...',
        '..K.K..K.K..',
        '............',
        '.bbMMMMMMbb.',
        '...MMMMMM...',
        '....MttM....',
      ],
    ],
  },
  [FACE.loved]: {
    frames: [
      [
        '............',
        '..r.r..r.r..',
        '..rrr..rrr..',
        '...r....r...',
        '.bb......bb.',
        '...M....M...',
        '....MMMM....',
      ],
    ],
  },
  [FACE.playful]: {
    frames: [
      [
        '............',
        '..WWK...K...',
        '..WWK..K.K..',
        '..WWK.......',
        '.bb......bb.',
        '...MMMMMM...',
        '.....tt.....',
      ],
    ],
  },
  // Olho de pidona: a pupila enorme, olhando para cima — para você.
  [FACE.needy]: {
    frames: [
      [
        '............',
        '..WKK..KKW..',
        '..WKK..KKW..',
        '..WWW..WWW..',
        '..b......b..',
        '.....MM.....',
        '....M..M....',
      ],
      [
        '............',
        '..WKK..KKW..',
        '..WKK..KKW..',
        '..WWW..WWW..',
        '..b......b..',
        '............',
        '.....MM.....',
      ],
    ],
  },
  [FACE.curious]: {
    frames: [
      [
        '............',
        '..KKK..WWK..',
        '..WWK..WWK..',
        '..WWK..WWK..',
        '..b......b..',
        '......MM....',
        '.....M......',
      ],
    ],
  },
  [FACE.surprised]: {
    frames: [
      [
        '..WWW..WWW..',
        '..WKW..WKW..',
        '..WKW..WKW..',
        '..WWW..WWW..',
        '..b......b..',
        '.....MM.....',
        '.....MM.....',
      ],
    ],
  },
  [FACE.sleepy]: {
    frames: [
      [
        '............',
        '............',
        '..KKK..KKK..',
        '..WWK..KWW..',
        '..b......b..',
        '............',
        '.....MM.....',
      ],
      [
        '............',
        '............',
        '............',
        '..KKK..KKK..',
        '..b......b..',
        '.....MM.....',
        '.....MM.....',
      ],
    ],
  },
  [FACE.asleep]: {
    frames: [
      [
        '............',
        '............',
        '..K.K..K.K..',
        '...K....K...',
        '.bb......bb.',
        '............',
        '.....MM.....',
      ],
      [
        '............',
        '............',
        '..K.K..K.K..',
        '...K....K...',
        '.bb......bb.',
        '.....MM.....',
        '.....MM.....',
      ],
    ],
  },
  [FACE.hungry]: {
    frames: [
      [
        '............',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..b......b..',
        '....MMMM....',
        '....Mttc....',
      ],
      [
        '............',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..b.MMMM.b..',
        '....MttM....',
        '....MttM....',
      ],
    ],
  },
  [FACE.sad]: {
    droop: true,
    frames: [
      [
        '....K..K....',
        '..KK....KK..',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '..b......b..',
        '.....MM.....',
        '....M..M....',
      ],
    ],
  },
  [FACE.crying]: {
    droop: true,
    frames: [
      [
        '....K..K....',
        '..KK....KK..',
        '............',
        '..KKK..KKK..',
        '...c....c...',
        '...cMMMMc...',
        '...M.tt.M...',
      ],
      [
        '....K..K....',
        '..KK....KK..',
        '............',
        '..KKK..KKK..',
        '..c......c..',
        '..c.MMMM.c..',
        '..cM.tt.Mc..',
      ],
    ],
  },
  [FACE.angry]: {
    frames: [
      [
        '..K......K..',
        '...KK..KK...',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '............',
        '....MMMM....',
        '...M....M...',
      ],
      [
        '..K......K..',
        '...KK..KK...',
        '..WWK..KWW..',
        '..WWK..KWW..',
        '............',
        '...MMMMMM...',
        '...MWMMWM...',
      ],
    ],
  },
  [FACE.afraid]: {
    droop: true,
    frames: [
      [
        '....K..K....',
        '..WWW..WWW..',
        '..WKW..WKW..',
        '..WWW..WWW..',
        '............',
        '....M.M.M...',
        '...M.M.M....',
      ],
      [
        '....K..K....',
        '..WWW..WWW..',
        '..WKW..WKW..',
        '..WWW..WWW..',
        '............',
        '...M.M.M....',
        '....M.M.M...',
      ],
    ],
  },
  [FACE.hurt]: {
    droop: true,
    frames: [
      [
        '............',
        '..KK....KK..',
        '....K..K....',
        '..KK....KK..',
        '..b......b..',
        '....M.M.M...',
        '...M.M.M....',
      ],
    ],
  },
  [FACE.sick]: {
    droop: true,
    frames: [
      [
        '....K..K....',
        '..KK....KK..',
        '............',
        '..KKK..KKK..',
        '.gg......gg.',
        '....M.M.M...',
        '...M.M.M....',
      ],
      [
        '....K..K....',
        '..KK....KK..',
        '..KKK..KKK..',
        '..WWK..KWW..',
        '.gg......gg.',
        '....M.M.M...',
        '...M.M.M....',
      ],
    ],
  },
  [FACE.shy]: {
    frames: [
      [
        '............',
        '............',
        '..KWW..KWW..',
        '..KWW..KWW..',
        '.bbb....bbb.',
        '.....M.M....',
        '......M.....',
      ],
    ],
  },
  [FACE.bored]: {
    frames: [
      [
        '............',
        '..KKK..KKK..',
        '..WWK..WWK..',
        '..WWK..WWK..',
        '..b......b..',
        '............',
        '....MMMM....',
      ],
    ],
  },
  [FACE.proud]: {
    frames: [
      [
        '............',
        '............',
        '..KKK..KKK..',
        '............',
        '.bb......bb.',
        '...M....M...',
        '....MMMM....',
      ],
    ],
  },
};
