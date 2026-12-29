/**
 * OS SONS DAS COISAS.
 *
 * Sintetizados na hora, como todo o resto daqui, e das mesmas duas peças: um APITO (uma
 * nota que escorrega) e um SOPRO (ruído filtrado). Uma pedra é um apito muito grave que
 * despenca com um sopro abafado por baixo; um tapa é um sopro agudo que dura menos que
 * um piscar; uma bola é uma nota que sobe um pouquinho no fim — é essa subida que o
 * ouvido lê como borracha.
 *
 * Cada um sai levemente diferente a cada vez. A mesma batida idêntica duas vezes seguidas
 * é o que faz um jogo soar como máquina.
 */
export type Effect =
  // Pedras
  | 'whoosh'
  | 'thud'
  | 'crumble'
  | 'scrape'
  // A bola
  | 'kick'
  | 'header'
  | 'bounce'
  | 'clack'
  | 'splash'
  | 'cheer'
  // O medo
  | 'slap'
  | 'giggle'
  | 'roar'
  | 'faint'
  | 'rise'
  | 'growl'
  | 'bite'
  | 'yelp'
  | 'burn'
  // Entre elas
  | 'hug'
  // O computador
  | 'key'
  // Do lado de dentro da casca
  | 'peck'
  | 'robot'
  // As máquinas
  | 'music'
  | 'creak'
  | 'fizz'
  | 'vend'
  | 'warp'
  // Doença e remédio
  | 'sneeze'
  | 'queasy'
  | 'fever'
  | 'gulp'
  | 'pluck'
  | 'huff'
  // Os trasgos
  | 'snicker'
  | 'grunt'
  // Uma coisa que nunca tinha acontecido
  | 'unlock'
  // O corpo delas
  | 'step'
  | 'munch'
  | 'sip'
  | 'sob'
  | 'scrub'
  // A sua mão
  | 'pick'
  | 'click'
  | 'put'
  | 'nope';

type Notes = ReadonlyArray<readonly [time: number, hz: number]>;

export interface Toolkit {
  now: number;
  /** Uma nota que passa por estas alturas. */
  pipe(at: number, notes: Notes, volume: number, type?: OscillatorType): void;
  /** Ruído filtrado, de uma frequência a outra. */
  rush(
    at: number,
    length: number,
    volume: number,
    type: BiquadFilterType,
    from: number,
    to: number,
    q?: number,
  ): void;
}

/**
 * O NÍVEL DE CADA UM, medido depois de pronto.
 *
 * O ouvido não escuta a receita, escuta o resultado: um sopro agudo de trinta
 * milésimos, com o mesmo número na frente, sai cinquenta vezes mais baixo que uma pedra
 * caindo. Aqui o passo volta a ser ouvido, e a pedra continua sendo a pedra.
 */
export const EFFECT_LEVEL: Partial<Record<Effect, number>> = {
  whoosh: 1.7,
  scrape: 3,
  clack: 2.6,
  yelp: 1.7,
  step: 3.6,
  munch: 2.6,
  sip: 2.2,
  sob: 1.8,
  scrub: 3,
  pick: 2.4,
  click: 3.2,
  put: 2.2,
  nope: 1.3,
  creak: 1.8,
  fizz: 1.8,
  gulp: 1.7,
  pluck: 2.4,
  fever: 1.6,
  huff: 1.7,
  snicker: 1.8,
  grunt: 1.5,
};

/** Quanto tempo, no mínimo, entre dois iguais. */
export const EFFECT_GAP: Partial<Record<Effect, number>> = {
  step: 0.07,
  munch: 0.12,
  sip: 0.12,
  scrape: 0.16,
  bounce: 0.05,
  thud: 0.03,
  sob: 0.5,
  growl: 0.4,
  yelp: 0.12,
  scrub: 0.16,
  creak: 0.8,
  fizz: 0.6,
  music: 2.5,
};

/** Cinco notas que nunca brigam entre si: qualquer fraseado sai cantarolável. */
const TUNE = [392, 440, 523, 587, 659, 784];

export function playEffect(kind: Effect, { now: t, pipe, rush }: Toolkit): void {
  const r = (spread: number): number => 1 + (Math.random() - 0.5) * spread;
  const v = r(0.16);
  switch (kind) {
    case 'whoosh':
      rush(t, 0.42, 0.34, 'bandpass', 1300 * v, 260, 1.2);
      break;
    case 'thud':
      pipe(
        t,
        [
          [0, 128 * v],
          [0.07, 62],
          [0.24, 38],
        ],
        0.85,
      );
      rush(t, 0.2, 0.95, 'lowpass', 420, 70);
      rush(t, 0.05, 0.3, 'bandpass', 1500 * v, 700, 0.9);
      break;
    case 'crumble':
      pipe(
        t,
        [
          [0, 96 * v],
          [0.16, 44],
        ],
        0.4,
      );
      for (let i = 0; i < 7; i++) {
        rush(
          t + i * 0.045 * r(0.5),
          0.09,
          0.42 - i * 0.045,
          'bandpass',
          (1900 - i * 170) * r(0.4),
          420,
          1.6,
        );
      }
      break;
    case 'scrape':
      rush(t, 0.34, 0.3, 'bandpass', 330 * v, 230, 3);
      rush(t + 0.05, 0.22, 0.16, 'bandpass', 900 * v, 620, 2.4);
      break;
    case 'kick':
      pipe(
        t,
        [
          [0, 210 * v],
          [0.05, 120],
          [0.13, 84],
        ],
        0.62,
      );
      rush(t, 0.04, 0.5, 'bandpass', 2100 * v, 900, 0.7);
      break;
    case 'header':
      pipe(
        t,
        [
          [0, 330 * v],
          [0.05, 210],
          [0.12, 178],
        ],
        0.4,
        'triangle',
      );
      rush(t, 0.03, 0.26, 'bandpass', 1500, 900, 0.8);
      break;
    case 'bounce':
      // Desce ao bater e SOBE ao desgrudar: é a borracha.
      pipe(
        t,
        [
          [0, 190 * v],
          [0.035, 128],
          [0.11, 236 * v],
        ],
        0.34,
      );
      break;
    case 'clack':
      pipe(
        t,
        [
          [0, 1080 * v],
          [0.045, 720],
        ],
        0.2,
        'triangle',
      );
      rush(t, 0.03, 0.4, 'highpass', 2600, 1500, 0.6);
      break;
    case 'splash':
      rush(t, 0.42, 0.62, 'bandpass', 1500 * v, 380, 0.8);
      for (let i = 0; i < 4; i++) {
        const hz = 520 * r(0.8);
        pipe(
          t + 0.12 + i * 0.07 * r(0.6),
          [
            [0, hz],
            [0.05, hz * 1.9],
          ],
          0.09,
        );
      }
      break;
    case 'cheer':
      [523, 659, 784, 1046].forEach((hz, i) =>
        pipe(
          t + i * 0.07,
          [
            [0, hz * v],
            [0.12, hz * v * 1.01],
          ],
          0.1,
          'triangle',
        ),
      );
      break;
    case 'slap':
      rush(t, 0.075, 1.3, 'highpass', 2300 * v, 1000, 0.5);
      rush(t, 0.1, 0.8, 'bandpass', 900 * v, 380, 0.9);
      pipe(
        t,
        [
          [0, 260 * v],
          [0.07, 100],
        ],
        0.34,
      );
      break;
    case 'giggle': {
      const base = 640 * v;
      for (let i = 0; i < 6; i++) {
        const hz = base * (1 + (i % 2) * 0.24 + i * 0.03);
        pipe(
          t + i * 0.085,
          [
            [0, hz],
            [0.025, hz * 1.22],
            [0.06, hz * 0.94],
          ],
          0.13,
          'triangle',
        );
      }
      break;
    }
    case 'roar': {
      // Três gargantas quase afinadas: é a briga entre elas que dá medo.
      for (const [hz, loud] of [
        [74, 0.42],
        [79, 0.36],
        [111, 0.2],
      ] as const) {
        pipe(
          t,
          [
            [0, hz * 0.8],
            [0.22, hz * 1.5],
            [0.7, hz * 1.2],
            [1.35, hz * 0.55],
          ],
          loud,
          'sawtooth',
        );
      }
      rush(t, 1.4, 1.5, 'lowpass', 1100, 90, 1.2);
      rush(t + 0.08, 0.8, 0.5, 'bandpass', 700, 280, 1.4);
      break;
    }
    case 'faint':
      pipe(
        t,
        [
          [0, 760 * v],
          [0.42, 210],
        ],
        0.13,
        'triangle',
      );
      rush(t + 0.46, 0.14, 0.5, 'lowpass', 320, 80);
      break;
    case 'rise':
      pipe(
        t,
        [
          [0, 34],
          [1.1, 66],
        ],
        0.5,
        'sawtooth',
      );
      rush(t, 1.25, 0.95, 'lowpass', 90, 420, 1);
      break;
    case 'growl': {
      const notes: [number, number][] = [];
      for (let i = 0; i <= 14; i++) notes.push([i * 0.045, (i % 2 ? 96 : 68) * r(0.12)]);
      pipe(t, notes, 0.24, 'sawtooth');
      rush(t, 0.62, 0.34, 'lowpass', 520, 160, 2);
      break;
    }
    case 'bite':
      rush(t, 0.05, 0.9, 'highpass', 1900, 900, 0.6);
      pipe(
        t,
        [
          [0, 170],
          [0.08, 70],
        ],
        0.5,
      );
      rush(t + 0.09, 0.06, 0.6, 'bandpass', 1200, 500, 1);
      break;
    case 'yelp':
      pipe(
        t,
        [
          [0, 640 * v],
          [0.05, 1120 * v],
          [0.17, 540 * v],
        ],
        0.15,
        'triangle',
      );
      break;
    case 'burn':
      rush(t, 0.6, 0.55, 'highpass', 3400, 1300, 0.4);
      pipe(
        t,
        [
          [0, 220 * v],
          [0.4, 70],
        ],
        0.18,
        'sawtooth',
      );
      break;
    case 'hug':
      // Duas notas que se encostam, baixinho.
      pipe(
        t,
        [
          [0, 330 * v],
          [0.5, 349 * v],
        ],
        0.16,
        'triangle',
      );
      pipe(
        t + 0.14,
        [
          [0, 415 * v],
          [0.55, 440 * v],
        ],
        0.13,
        'triangle',
      );
      break;
    case 'peck':
      // Um bico em porcelana: duas batidinhas ocas.
      for (const [at, hz] of [
        [0, 1180],
        [0.09, 1320],
      ] as const) {
        rush(t + at, 0.02, 0.3, 'bandpass', 3200 * v, 2400, 2);
        pipe(
          t + at,
          [
            [0, hz * r(0.05)],
            [0.045, hz * 0.8],
          ],
          0.2,
          'sine',
        );
      }
      break;
    case 'key':
      // Uma tecla funda, de máquina velha, e o bipe que sai dela.
      rush(t, 0.03, 0.5, 'bandpass', 2300 * v, 900, 1.2);
      pipe(
        t + 0.02,
        [
          [0, 988 * r(0.02)],
          [0.07, 988],
        ],
        0.13,
        'square',
      );
      break;
    case 'music': {
      // Um disco velho: a melodia caminha de vizinha em vizinha, o baixo marca o passo,
      // e o chiado do sulco fica por baixo de tudo.
      const beat = 0.24;
      let step = 2;
      for (let i = 0; i < 12; i++) {
        step = Math.max(0, Math.min(TUNE.length - 1, step + Math.floor(Math.random() * 3) - 1));
        const hz = TUNE[step]!;
        if (i % 4 !== 3 || Math.random() < 0.5) {
          pipe(
            t + i * beat,
            [
              [0, hz],
              [0.2, hz],
            ],
            0.13,
            'triangle',
          );
        }
        if (i % 2 === 0) {
          const low = [131, 196, 110, 165][(i / 2) % 4]!;
          pipe(
            t + i * beat,
            [
              [0, low],
              [0.16, low * 0.99],
            ],
            0.15,
          );
        } else rush(t + i * beat, 0.03, 0.07, 'highpass', 5200, 4200);
      }
      rush(t, 12 * beat, 0.022, 'bandpass', 2600, 2400, 0.6);
      break;
    }
    case 'creak':
      // Corda na trave: vai, e volta.
      pipe(
        t,
        [
          [0, 410 * v],
          [0.14, 520 * v],
          [0.2, 480 * v],
        ],
        0.05,
        'sawtooth',
      );
      pipe(
        t + 0.42,
        [
          [0, 500 * v],
          [0.16, 380 * v],
        ],
        0.045,
        'sawtooth',
      );
      break;
    case 'huff':
      // Duas narinas, e um ronquinho no fundo. É bravo, e é pequeno.
      for (const [at, hz] of [
        [0, 150],
        [0.2, 128],
      ] as const) {
        rush(t + at, 0.13, 0.42, 'bandpass', 620 * v, 300, 0.9);
        pipe(
          t + at,
          [
            [0, hz * v],
            [0.12, hz * v * 0.8],
          ],
          0.12,
          'triangle',
        );
      }
      break;
    case 'snicker':
      // Riso de nariz, para dentro: a mesma risada das criaturas, virada ao avesso.
      for (let i = 0; i < 5; i++) {
        const hz = 300 * v * (1 - i * 0.05 + (i % 2) * 0.16);
        pipe(
          t + i * 0.1,
          [
            [0, hz * 1.25],
            [0.03, hz],
            [0.07, hz * 0.8],
          ],
          0.13,
          'sawtooth',
        );
        rush(t + i * 0.1, 0.04, 0.16, 'bandpass', 1500, 900, 1.4);
      }
      break;
    case 'grunt':
      pipe(
        t,
        [
          [0, 190 * v],
          [0.07, 250 * v],
          [0.22, 105 * v],
        ],
        0.24,
        'sawtooth',
      );
      rush(t, 0.14, 0.2, 'lowpass', 700, 260, 1);
      break;
    case 'sneeze':
      // "A… a… TCHIM": dois fôlegos, e o estouro.
      pipe(
        t,
        [
          [0, 520 * v],
          [0.12, 640 * v],
        ],
        0.09,
      );
      pipe(
        t + 0.18,
        [
          [0, 600 * v],
          [0.12, 790 * v],
        ],
        0.11,
      );
      rush(t + 0.36, 0.16, 0.5, 'highpass', 1700, 3800, 0.7);
      pipe(
        t + 0.36,
        [
          [0, 1250 * v],
          [0.15, 420 * v],
        ],
        0.22,
        'triangle',
      );
      break;
    case 'queasy':
      // A barriga reclamando: bolhas graves, tortas.
      for (let i = 0; i < 4; i++) {
        const hz = (110 + i * 14) * r(0.35);
        pipe(
          t + i * 0.13,
          [
            [0, hz],
            [0.07, hz * 1.5],
            [0.12, hz * 0.85],
          ],
          0.24,
        );
      }
      break;
    case 'fever':
      pipe(
        t,
        [
          [0, 430 * v],
          [0.25, 400 * v],
          [0.6, 290 * v],
        ],
        0.12,
        'triangle',
      );
      break;
    case 'gulp':
      pipe(
        t,
        [
          [0, 210 * v],
          [0.06, 380 * v],
          [0.13, 150 * v],
        ],
        0.3,
      );
      break;
    case 'pluck':
      rush(t, 0.05, 0.4, 'bandpass', 2400 * v, 1500, 1.4);
      pipe(
        t + 0.02,
        [
          [0, 420 * v],
          [0.07, 860 * v],
        ],
        0.12,
        'triangle',
      );
      break;
    case 'fizz':
      rush(t, 0.5, 0.2, 'bandpass', 2600 * v, 3600, 0.9);
      for (let i = 0; i < 4; i++) {
        const hz = 600 * r(0.6);
        pipe(
          t + 0.06 + i * 0.1,
          [
            [0, hz],
            [0.05, hz * 1.7],
          ],
          0.06,
        );
      }
      break;
    case 'vend':
      // A tecla, a engrenagem, e a fruta batendo na bandeja.
      rush(t, 0.03, 0.4, 'bandpass', 2100, 900, 1.2);
      for (let i = 0; i < 4; i++) rush(t + 0.12 + i * 0.07, 0.03, 0.2, 'bandpass', 900 * v, 600, 3);
      pipe(
        t + 0.46,
        [
          [0, 190 * v],
          [0.09, 90],
        ],
        0.5,
      );
      rush(t + 0.46, 0.06, 0.25, 'lowpass', 900, 300);
      break;
    case 'warp':
      pipe(
        t,
        [
          [0, 180 * v],
          [0.22, 900 * v],
          [0.5, 1500 * v],
        ],
        0.13,
        'triangle',
      );
      pipe(
        t + 0.05,
        [
          [0, 270 * v],
          [0.45, 80],
        ],
        0.14,
      );
      rush(t, 0.5, 0.16, 'bandpass', 500, 4200, 1.4);
      break;
    case 'robot':
      // Uma voz que só tem duas notas: sílaba, sílaba.
      for (let i = 0; i < 3; i++) {
        const hz = [174, 220, 164][i]! * r(0.05);
        pipe(
          t + i * 0.13,
          [
            [0, hz],
            [0.05, hz * 1.03],
            [0.1, hz],
          ],
          0.16,
          'sawtooth',
        );
        pipe(
          t + i * 0.13,
          [
            [0, hz * 3],
            [0.09, hz * 3.1],
          ],
          0.05,
          'square',
        );
      }
      break;
    case 'unlock':
      // Quatro notas subindo e uma que fica: presente aberto.
      [523, 659, 784, 1047].forEach((hz, i) => {
        pipe(
          t + i * 0.075,
          [
            [0, hz],
            [0.16, hz],
          ],
          0.2,
          'triangle',
        );
      });
      pipe(
        t + 0.3,
        [
          [0, 1319],
          [0.5, 1319],
        ],
        0.14,
        'sine',
      );
      break;
    case 'step':
      rush(t, 0.05, 0.13 * v, 'bandpass', 620 * r(0.5), 240, 0.9);
      break;
    case 'munch':
      rush(t, 0.06, 0.22, 'bandpass', 1700 * v, 760, 1.6);
      rush(t + 0.08, 0.05, 0.14, 'bandpass', 1300 * v, 600, 1.6);
      break;
    case 'sip':
      pipe(
        t,
        [
          [0, 380 * v],
          [0.06, 720 * v],
        ],
        0.07,
      );
      pipe(
        t + 0.09,
        [
          [0, 330 * v],
          [0.05, 610 * v],
        ],
        0.05,
      );
      break;
    case 'sob':
      pipe(
        t,
        [
          [0, 690 * v],
          [0.09, 800 * v],
          [0.3, 520 * v],
        ],
        0.07,
        'triangle',
      );
      break;
    case 'scrub':
      rush(t, 0.13, 0.17, 'highpass', 2600 * v, 3600, 0.5);
      break;
    case 'pick':
      pipe(
        t,
        [
          [0, 520],
          [0.05, 780],
        ],
        0.09,
        'triangle',
      );
      break;
    case 'click':
      pipe(
        t,
        [
          [0, 880 * r(0.04)],
          [0.03, 700],
        ],
        0.06,
        'triangle',
      );
      break;
    case 'put':
      pipe(
        t,
        [
          [0, 420],
          [0.06, 260],
        ],
        0.11,
        'triangle',
      );
      rush(t, 0.05, 0.12, 'lowpass', 700, 200);
      break;
    case 'nope':
      pipe(
        t,
        [
          [0, 240],
          [0.07, 200],
        ],
        0.09,
        'triangle',
      );
      pipe(
        t + 0.09,
        [
          [0, 200],
          [0.09, 160],
        ],
        0.09,
        'triangle',
      );
      break;
  }
}
