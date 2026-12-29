import { describe, expect, it } from 'vitest';
import { KNOWN, babble } from './language';
import { createRng } from './rng';
import { isRude } from './rude';
import {
  MEANING,
  MEANING_COUNT,
  MEANING_TEXT,
  coin,
  createTongue,
  favourite,
  freshSounds,
  inheritSounds,
  invent,
  listen,
  mishear,
  settle,
  understand,
  washMouth,
  type TongueState,
} from './tongue';

/** Um bando que só conversa: a cada rodada, uma fala e outra escuta. */
function chat(band: TongueState[], rounds: number, seed: number, topics = 6): void {
  const rng = createRng(seed);
  for (let i = 0; i < rounds; i++) {
    const speaker = band[rng.int(band.length)]!;
    const listener = band[rng.int(band.length)]!;
    if (speaker === listener) continue;
    const meaning = rng.int(topics);
    const form = favourite(speaker, meaning)?.form ?? invent(speaker, meaning, false, rng);
    if (listen(listener, meaning, form, 0.03, rng)) settle(speaker, meaning, form);
  }
}

const band = (size: number, seed: number): TongueState[] => {
  const rng = createRng(seed);
  const root = freshSounds(rng);
  return Array.from({ length: size }, () => createTongue(inheritSounds(root, rng)));
};

/** Que fração do bando prefere a forma mais comum. */
function agreement(tongues: TongueState[], meaning: number): { form: string; share: number } {
  const count = new Map<string, number>();
  for (const tongue of tongues) {
    const form = favourite(tongue, meaning)?.form;
    if (form) count.set(form, (count.get(form) ?? 0) + 1);
  }
  const [form, most] = [...count].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return { form, share: most / tongues.length };
}

describe('a língua que ninguém ensinou', () => {
  it('cada significado tem tradução, e os dez primeiros são os do computador', () => {
    expect(MEANING_TEXT.length).toBe(Object.keys(MEANING).length);
    expect(MEANING_COUNT).toBe(19);
    expect(MEANING_TEXT[MEANING.water]).toBe('água');
    expect(MEANING_TEXT[MEANING.player]).toBe('você');
  });

  it('um bando acaba dizendo a mesma coisa, sem ninguém mandar', () => {
    const tongues = band(16, 5);
    chat(tongues, 400, 6);
    const early = [0, 1, 2, 3].map((m) => agreement(tongues, m).share);
    chat(tongues, 6000, 7);
    const late = [0, 1, 2, 3].map((m) => agreement(tongues, m).share);
    expect(Math.min(...late), 'não houve acordo').toBeGreaterThan(0.75);
    expect(late.reduce((a, b) => a + b)).toBeGreaterThan(early.reduce((a, b) => a + b));
  });

  it('dois bandos que não se falam acabam com duas línguas', () => {
    const north = band(12, 5);
    const south = band(12, 5);
    chat(north, 5000, 11);
    chat(south, 5000, 22);
    let apart = 0;
    for (let m = 0; m < 6; m++) {
      if (agreement(north, m).form !== agreement(south, m).form) apart += 1;
    }
    expect(apart).toBeGreaterThanOrEqual(5);
    // E um não entende o outro.
    const word = agreement(north, MEANING.water).form;
    expect(understand(south[0]!, word)).not.toBe(MEANING.water);
  });

  it('o que se inventa se pode dizer: letras do sotaque, e nenhum palavrão', () => {
    const rng = createRng(3);
    for (let i = 0; i < 600; i++) {
      const sounds = freshSounds(rng);
      const word = coin(sounds, i % 3 === 0, rng);
      expect(word).toMatch(/^[a-z]{4,8}$/);
      expect(word).not.toMatch(/kak|kok|put|pik|mer|fod|bos|ku|nig|neg|mak/);
      const heard = mishear(word, sounds, rng);
      expect(heard).toHaveLength(word.length);
      expect(isRude(heard)).toBe(false);
    }
  });

  it('o filtro ouve o som, e não a grafia; e não se assusta com palavra boa', () => {
    for (const bad of ['niga', 'nigu', 'NEGA', 'Puta', 'cacá', 'piquí', 'fagi', 'kiki', 'macaco']) {
      expect(isRude(bad), bad).toBe(true);
    }
    for (const good of ['reni', 'lala', 'bobo', 'mumu', 'nini', 'sola', 'dadu', 'vemo', 'luma']) {
      expect(isRude(good), good).toBe(false);
    }
  });

  it('a SUA palavra dita torta também não vira outra: "fruta" é o caso clássico', () => {
    for (const word of ['fruta', 'puxar', 'bola', 'água', 'comer', 'correr', 'pegar', 'casa']) {
      for (let roll = 0; roll < 1; roll += 0.003) {
        const said = babble(word, KNOWN * 0.8, roll);
        // Meia palavra com reticências é gagueira; o que não pode é a palavra inteira.
        if (!said.endsWith('…')) expect(isRude(said), `${word} → ${said}`).toBe(false);
      }
    }
  });

  it('um jardim guardado antes do filtro esquece a palavra feia, e só ela', () => {
    const tongue = createTongue({ open: 'nmgkt', vowels: 'aie', close: '' });
    tongue.words[MEANING.danger] = [
      { form: 'niga', weight: 0.9 },
      { form: 'temi', weight: 0.3 },
    ];
    washMouth(tongue);
    expect(tongue.words[MEANING.danger]).toEqual([{ form: 'temi', weight: 0.3 }]);
  });

  it('filhote dobra a sílaba quase sempre', () => {
    const rng = createRng(9);
    const words = Array.from({ length: 40 }, () =>
      coin({ open: 'mnl', vowels: 'aue', close: '' }, true, rng),
    );
    const doubled = words.filter((word) => word.slice(0, 2) === word.slice(2, 4));
    expect(doubled.length).toBeGreaterThan(12);
  });
});
