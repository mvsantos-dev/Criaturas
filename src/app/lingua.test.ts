import { describe, it, expect } from 'vitest';
import { MEANING, MEANING_COUNT, favourite } from '@core';
import { Creature, Tongue } from '@creatures';
import { ChronicleResource, SpeechResource, SpeechwaysResource } from '@simulation';
import { createGarden, FIXED_DT } from './garden';

/**
 * A LÍNGUA, NO JARDIM DE VERDADE.
 *
 * O mecanismo é testado em `core/tongue`. Aqui a pergunta é outra: do ovo em
 * diante, sem ninguém empurrar, nasce mesmo uma língua — e ela não vira gritaria?
 * A primeira versão virava: sete mil gritos de "perigo" em vinte e cinco minutos,
 * um susto alimentando o outro.
 */
describe('uma língua que ninguém ensinou', () => {
  const { world, scheduler } = createGarden(1337);
  let said = 0;
  let shouts = 0;
  let answered = 0;
  const MINUTES = 16;
  for (let i = 0; i < MINUTES * 1200; i++) {
    scheduler.update(world, FIXED_DT);
    world.tick += 1;
    const speech = world.getResource(SpeechResource);
    for (const one of speech) {
      if (!one.forms) continue;
      said += 1;
      if (one.tone === 'shout') shouts += 1;
      else if (one.to >= 0) answered += 1;
    }
    speech.length = 0;
  }

  it('elas falam, umas com as outras, e quase nunca gritam', () => {
    expect(said).toBeGreaterThan(150);
    expect(answered).toBeGreaterThan(said * 0.5);
    expect(shouts).toBeLessThan(said * 0.2);
  });

  // Com umas sessenta criaturas no jardim, concordar por acaso seria um em
  // sessenta. Quatro em dez dizendo a mesma palavra é uma língua se formando — e
  // a população dobra a cada quatro minutos, gente nova o tempo todo.
  it('e vão se acertando: há palavras que muita gente diz igual', () => {
    const { common } = world.getResource(SpeechwaysResource);
    expect(common.filter((one) => one.share > 0.4).length).toBeGreaterThan(3);
    expect(common[MEANING.water]!.form).not.toBe('');
  });

  it('quem nasce já traz as palavras de casa', () => {
    const young: number[] = [];
    world.store(Creature).forEach((_tag, id) => young.push(id));
    const last = world.store(Tongue).get(young[young.length - 1]!)!;
    let words = 0;
    for (let meaning = 0; meaning < MEANING_COUNT; meaning++) {
      if (favourite(last, meaning)) words += 1;
    }
    expect(words).toBeGreaterThan(5);
  });

  it('o livro conta quem inventou a primeira', () => {
    const { entries } = world.getResource(ChronicleResource);
    expect(entries.some((entry) => /inventou a primeira palavra/.test(entry.text))).toBe(true);
  });
});
