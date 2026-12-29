import { BIOME } from '@core';

/**
 * O SOM DO LUGAR E A VOZ DE CADA UMA.
 *
 * Nada aqui é gravação: tudo é sintetizado na hora, com o áudio do próprio
 * navegador. Há uma razão prática — nenhum arquivo para baixar nem licença para
 * conferir — e uma melhor: um grilo gravado repete; um grilo calculado nunca
 * canta duas vezes igual, e a voz de uma criatura pode sair do corpo DELA.
 *
 * O AMBIENTE são camadas contínuas (vento, chuva, água) que sobem e descem
 * conforme o lugar para onde a câmera olha, e pequenos acontecimentos — um
 * pássaro, um sapo, uma coruja — sorteados pela hora e pelo bioma.
 *
 * O navegador só deixa o som começar depois de um gesto; até lá, silêncio.
 */

export interface Scene {
  place: number;
  darkness: number;
  rain: number;
  /** 0..1 — quanta água há na tela. */
  water: number;
  /** Quão perto a câmera está, 0..1. De longe, o vento ganha do resto. */
  near: number;
}

export type VoiceFeeling =
  'greet' | 'happy' | 'purr' | 'ask' | 'sad' | 'angry' | 'afraid' | 'sleepy' | 'born' | 'word';

/** De quem é a voz: sai do corpo, então filha soa parecida com mãe. */
export interface Throat {
  /** 0 filhote, 1 adulta, 2 idosa. */
  stage: number;
  /** Tamanho do corpo no mundo. */
  size: number;
  /** Um número que é só dela — e parecido entre parentes. */
  tone: number;
}

export interface Soundscape {
  hear(scene: Scene): void;
  /** `volume` cai com a distância; `pan` é o lado da tela, −1..1. */
  speak(throat: Throat, feeling: VoiceFeeling, volume?: number, pan?: number, beats?: number): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

const MASTER = 0.55;
/** Segundos entre uma olhada e outra no cenário. */
const EASE = 1.6;
/** Vozes ao mesmo tempo. Acima disto é algazarra, não é jardim. */
const MAX_VOICES = 5;

/** Quanto de cada camada, em cada lugar: vento, folhas, água parada. */
const BED: Record<number, { wind: number; leaves: number; pond: number; tone: number }> = {
  [BIOME.meadow]: { wind: 0.05, leaves: 0.05, pond: 0, tone: 520 },
  [BIOME.forest]: { wind: 0.03, leaves: 0.12, pond: 0, tone: 700 },
  [BIOME.snow]: { wind: 0.2, leaves: 0, pond: 0, tone: 380 },
  [BIOME.desert]: { wind: 0.12, leaves: 0, pond: 0, tone: 260 },
  [BIOME.wetland]: { wind: 0.02, leaves: 0.05, pond: 0.1, tone: 600 },
};

type Creature = 'bird' | 'warbler' | 'cricket' | 'frog' | 'owl' | 'cicada' | 'chime' | 'toad';

/** Quem canta onde, de dia e de noite, e a cada quantos segundos em média. */
const SINGERS: Record<number, { day: [Creature, number][]; night: [Creature, number][] }> = {
  [BIOME.meadow]: {
    day: [
      ['bird', 5],
      ['warbler', 11],
    ],
    night: [['cricket', 1.6]],
  },
  [BIOME.forest]: {
    day: [
      ['warbler', 5],
      ['bird', 8],
    ],
    night: [
      ['owl', 11],
      ['cricket', 3.2],
    ],
  },
  [BIOME.snow]: { day: [['chime', 9]], night: [['chime', 7]] },
  [BIOME.desert]: { day: [['cicada', 6]], night: [['cricket', 2.6]] },
  [BIOME.wetland]: {
    day: [
      ['frog', 6],
      ['warbler', 12],
    ],
    night: [
      ['frog', 1.8],
      ['toad', 4.5],
      ['cricket', 3],
    ],
  },
};

export function createSoundscape(): Soundscape {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let scene: Scene | null = null;
  let timer = 0;
  let speaking = 0;
  let layers: { gain: GainNode; filter: BiquadFilterNode; source: AudioScheduledSourceNode }[] = [];

  /** Dois segundos de chiado: a matéria-prima do vento, da chuva e da água. */
  const noiseOf = (audio: AudioContext): AudioBuffer => {
    const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.92 + white * 0.08;
      data[i] = low * 2.2 + white * 0.25;
    }
    return buffer;
  };

  const layer = (
    audio: AudioContext,
    out: AudioNode,
    buffer: AudioBuffer,
    type: BiquadFilterType,
    frequency: number,
    q: number,
  ): void => {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start();
    layers.push({ gain, filter, source });
  };

  const wake = (): void => {
    if (ctx) return;
    const Audio = window.AudioContext;
    if (!Audio) return;
    ctx = new Audio();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER;
    // Um compressor na saída: dez grilos juntos não podem estourar.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -18;
    master.connect(limit).connect(ctx.destination);
    const noise = noiseOf(ctx);
    layer(ctx, master, noise, 'bandpass', 500, 0.7); // vento
    layer(ctx, master, noise, 'highpass', 2600, 0.4); // folhas
    layer(ctx, master, noise, 'bandpass', 900, 1.6); // água
    layer(ctx, master, noise, 'highpass', 1400, 0.2); // chuva
    timer = window.setInterval(sing, 250);
    settle();
  };

  /** Leva cada camada, devagar, ao volume que este lugar pede. */
  const settle = (): void => {
    if (!ctx || !scene || layers.length === 0) return;
    const bed = BED[scene.place] ?? BED[BIOME.meadow]!;
    const now = ctx.currentTime;
    // O vento respira: nunca é um chiado parado.
    const gust = 0.65 + 0.35 * Math.sin(now * 0.31) + 0.2 * Math.sin(now * 0.83 + 1);
    const far = 1 - scene.near;
    const levels = [
      bed.wind * gust + far * 0.05 + scene.rain * 0.05,
      bed.leaves * (0.6 + 0.4 * Math.sin(now * 0.47 + 2)) * (1 - scene.rain * 0.5),
      (bed.pond + scene.water * 0.09) * scene.near,
      scene.rain * 0.22,
    ];
    levels.forEach((level, i) => {
      layers[i]!.gain.gain.setTargetAtTime(Math.max(0, level), now, EASE / 3);
    });
    layers[0]!.filter.frequency.setTargetAtTime(bed.tone * (0.8 + gust * 0.4), now, EASE / 2);
    layers[2]!.filter.frequency.setTargetAtTime(760 + 260 * Math.sin(now * 2.1), now, 0.3);
  };

  // --- OS PEQUENOS ---------------------------------------------------------

  /** Um apito com altura e volume desenhados ponto a ponto. */
  const pipe = (
    at: number,
    notes: ReadonlyArray<readonly [time: number, hz: number]>,
    volume: number,
    pan: number,
    type: OscillatorType = 'sine',
    out: AudioNode | null = master,
  ): void => {
    if (!ctx || !out || notes.length < 2) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    const gain = ctx.createGain();
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const last = notes[notes.length - 1]![0];
    osc.frequency.setValueAtTime(notes[0]![1], at);
    for (const [t, hz] of notes.slice(1)) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, hz), at + t);
    }
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + Math.min(0.02, last * 0.25));
    gain.gain.setValueAtTime(volume, at + last * 0.6);
    gain.gain.linearRampToValueAtTime(0, at + last);
    osc.connect(gain).connect(side).connect(out);
    osc.start(at);
    osc.stop(at + last + 0.02);
    osc.onended = () => side.disconnect();
  };

  const call = (who: Creature, loud: number): void => {
    if (!ctx) return;
    const t = ctx.currentTime + 0.03;
    const pan = Math.random() * 1.4 - 0.7;
    const r = Math.random;
    switch (who) {
      case 'bird': {
        const base = 2300 + r() * 1300;
        const count = 2 + Math.floor(r() * 3);
        for (let i = 0; i < count; i++) {
          pipe(
            t + i * 0.13,
            [
              [0, base],
              [0.05, base * 1.25],
              [0.09, base * 0.95],
            ],
            0.035 * loud,
            pan,
          );
        }
        break;
      }
      case 'warbler': {
        const base = 1700 + r() * 900;
        const notes: [number, number][] = [[0, base]];
        for (let i = 1; i < 9; i++) notes.push([i * 0.06, base * (0.85 + r() * 0.6)]);
        pipe(t, notes, 0.03 * loud, pan);
        break;
      }
      case 'cricket': {
        const base = 4100 + r() * 500;
        for (let i = 0; i < 3 + Math.floor(r() * 3); i++) {
          pipe(
            t + i * 0.055,
            [
              [0, base],
              [0.035, base * 1.01],
            ],
            0.014 * loud,
            pan,
            'triangle',
          );
        }
        break;
      }
      case 'frog': {
        const base = 190 + r() * 110;
        for (let i = 0; i < 2 + Math.floor(r() * 2); i++) {
          pipe(
            t + i * 0.19,
            [
              [0, base],
              [0.05, base * 1.5],
              [0.12, base * 1.1],
            ],
            0.05 * loud,
            pan,
            'square',
          );
        }
        break;
      }
      case 'toad':
        pipe(
          t,
          [
            [0, 95],
            [0.25, 120],
            [0.5, 90],
          ],
          0.05 * loud,
          pan,
          'sawtooth',
        );
        break;
      case 'owl':
        pipe(
          t,
          [
            [0, 390],
            [0.22, 370],
          ],
          0.06 * loud,
          pan,
        );
        pipe(
          t + 0.42,
          [
            [0, 400],
            [0.12, 410],
            [0.6, 330],
          ],
          0.07 * loud,
          pan,
        );
        break;
      case 'cicada':
        for (let i = 0; i < 22; i++) {
          pipe(
            t + i * 0.036,
            [
              [0, 5200],
              [0.024, 5000],
            ],
            0.007 * loud * Math.sin((i / 22) * Math.PI),
            pan,
            'sawtooth',
          );
        }
        break;
      case 'chime': {
        const scale = [1046, 1174, 1396, 1568, 2093];
        const note = scale[Math.floor(r() * scale.length)]!;
        pipe(
          t,
          [
            [0, note],
            [1.6, note],
          ],
          0.012 * loud,
          pan,
        );
        pipe(
          t + 0.12,
          [
            [0, note * 1.5],
            [1.2, note * 1.5],
          ],
          0.008 * loud,
          pan,
        );
        break;
      }
    }
  };

  const sing = (): void => {
    settle();
    if (!ctx || !scene || muted || document.hidden) return;
    const cast = SINGERS[scene.place] ?? SINGERS[BIOME.meadow]!;
    const night = scene.darkness > 0.5;
    // Debaixo de chuva quase todo mundo se cala. O sapo não.
    for (const [who, every] of night ? cast.night : cast.day) {
      const hush = who === 'frog' || who === 'toad' ? 1 + scene.rain : 1 - scene.rain * 0.9;
      if (Math.random() < (0.25 / every) * hush) call(who, 0.35 + scene.near * 0.65);
    }
  };

  // --- A VOZ ---------------------------------------------------------------

  const speak = (
    { stage, size, tone }: Throat,
    feeling: VoiceFeeling,
    volume = 1,
    pan = 0,
    beats = 2,
  ): void => {
    if (!ctx || !master || muted || volume < 0.03 || speaking >= MAX_VOICES) return;
    const age = stage === 0 ? 1.7 : stage === 2 ? 0.84 : 1;
    const base = 430 * age * (1.25 - Math.min(0.5, size / 60)) * (0.86 + tone * 0.34);
    const t = ctx.currentTime + 0.02;
    const r = (spread: number): number => 1 + (Math.random() - 0.5) * spread;

    // A garganta: um filtro que abre e fecha faz de um apito um “uá”.
    const throat = ctx.createBiquadFilter();
    throat.type = 'bandpass';
    throat.Q.value = 1.4;
    throat.frequency.value = base * 2.2;
    const out = ctx.createGain();
    out.gain.value = volume;
    throat.connect(out).connect(master);

    const syllable = (at: number, from: number, to: number, long: number, loud = 0.2): void => {
      const f = base * r(0.05);
      throat.frequency.setValueAtTime(f * 1.4, t + at);
      throat.frequency.linearRampToValueAtTime(f * 3, t + at + long * 0.4);
      throat.frequency.linearRampToValueAtTime(f * 1.6, t + at + long);
      const notes = [
        [0, f * from],
        [long * 0.45, f * ((from + to) / 2) * 1.05],
        [long, f * to],
      ] as const;
      pipe(t + at, notes, loud, pan, 'triangle', throat);
      pipe(
        t + at,
        notes.map(([s, hz]) => [s, hz * 2.01] as const),
        loud * 0.35,
        pan,
        'square',
        throat,
      );
    };

    let length = 0.6;
    switch (feeling) {
      case 'greet':
        syllable(0, 0.95, 1.25, 0.12);
        syllable(0.16, 1.2, 1.5, 0.16);
        break;
      case 'happy':
        syllable(0, 1, 1.4, 0.1);
        syllable(0.13, 1.15, 1.6, 0.1);
        syllable(0.26, 1.35, 1.9, 0.16);
        break;
      case 'purr':
        for (let i = 0; i < 9; i++) syllable(i * 0.055, 0.42, 0.45, 0.04, 0.3);
        break;
      case 'ask':
        syllable(0, 0.95, 1.02, 0.1);
        syllable(0.15, 1.05, 1.7, 0.2);
        break;
      case 'sad':
        syllable(0, 1.3, 0.95, 0.34);
        syllable(0.4, 1.1, 0.7, 0.45, 0.16);
        length = 1;
        break;
      case 'angry':
        syllable(0, 0.62, 0.5, 0.13, 0.34);
        syllable(0.16, 0.7, 0.45, 0.22, 0.38);
        break;
      case 'afraid':
        for (let i = 0; i < 5; i++) syllable(i * 0.075, 1.7 * r(0.15), 2, 0.055, 0.18);
        break;
      case 'sleepy':
        syllable(0, 1.05, 0.6, 0.6, 0.12);
        length = 0.9;
        break;
      case 'born':
        syllable(0, 1.2, 1.9, 0.09);
        syllable(0.2, 1.1, 2.1, 0.12);
        syllable(0.42, 1.5, 1.25, 0.3);
        length = 1;
        break;
      case 'word':
        for (let i = 0; i < beats; i++) syllable(i * 0.15, r(0.3), 1.1 * r(0.35), 0.12, 0.17);
        break;
    }
    speaking += 1;
    window.setTimeout(
      () => {
        speaking -= 1;
        out.disconnect();
      },
      (length + 0.3) * 1000,
    );
  };

  const onGesture = (): void => {
    wake();
    if (ctx?.state === 'suspended') void ctx.resume();
    if (ctx) {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    }
  };
  window.addEventListener('pointerdown', onGesture);
  window.addEventListener('keydown', onGesture);

  // Aba escondida, jardim calado.
  const onVisibility = (): void => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    hear(next) {
      scene = next;
    },
    speak,
    setMuted(next) {
      muted = next;
      if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : MASTER, ctx.currentTime, 0.12);
    },
    dispose() {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const { source } of layers) source.stop();
      layers = [];
      void ctx?.close();
      ctx = null;
    },
  };
}
