import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useUiStore } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';

/**
 * FALAR COM ELAS, ESCREVENDO.
 *
 * "Dengo, come fruta." Enter abre, Enter fala, esc fecha. Em cima da linha ficam as
 * palavras que alguém ali entende — no celular dá para montar a frase só tocando, e em
 * qualquer lugar é o jeito de saber o que já foi aprendido. Embaixo, o que cada uma fez
 * com o que você disse: foi, não quis, ou não entendeu.
 */
export function SpeechBox() {
  const speech = useUiStore((state) => state.speech);
  const actions = useUiStore((state) => state.actions);
  const name = useUiStore((state) => (state.selected?.egg === -1 ? state.selected.name : null));
  const [draft, setDraft] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement)
        return;
      event.preventDefault();
      actions.openSpeech(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions]);

  useEffect(() => {
    // No celular o teclado cobriria o jardim: lá, a frase se monta tocando.
    if (speech.open && window.matchMedia('(hover: hover)').matches) input.current?.focus();
  }, [speech.open]);

  if (!speech.open) {
    return (
      <button
        type="button"
        className="speakup pixbtn"
        onClick={() => actions.openSpeech(true)}
        title="Falar com elas (Enter)"
        aria-label="Falar com elas"
      >
        <PixelIcon name="talk" size={27} />
      </button>
    );
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (draft.trim() === '') {
      actions.openSpeech(false);
      return;
    }
    actions.speak(draft);
    setDraft('');
  };
  const add = (word: string): void => {
    setDraft((was) => (was.trim() === '' ? word : `${was.trimEnd()} ${word}`));
    if (window.matchMedia('(hover: hover)').matches) input.current?.focus();
  };

  return (
    <section className="talk" aria-label="Falar com elas">
      {speech.naming && (
        <div className="talk__naming">
          <span>
            Chamar <b>{speech.naming.was}</b> de <b>“{speech.naming.text}”</b>? Quem já sabia vai
            aprender de novo.
          </span>
          <button type="button" onClick={() => actions.confirmNaming(true)}>
            chamar
          </button>
          <button type="button" onClick={() => actions.confirmNaming(false)}>
            não
          </button>
        </div>
      )}
      {speech.answers.length > 0 && (
        <ul className="talk__answers" role="status">
          {speech.answers.map((one) => (
            <li key={one.id} className={one.went ? 'went' : ''}>
              <b>{one.name}</b> {one.text}
            </li>
          ))}
        </ul>
      )}
      <div className="talk__words">
        {name && (
          <button type="button" className="talk__who" onClick={() => add(name)}>
            {name}
          </button>
        )}
        {speech.verbs.map((word) => (
          <button key={word} type="button" onClick={() => add(word)}>
            {word}
          </button>
        ))}
        {speech.nouns.map((word) => (
          <button key={word} type="button" className="talk__thing" onClick={() => add(word)}>
            {word}
          </button>
        ))}
        {speech.verbs.length === 0 && (
          <span className="talk__hint">
            ninguém aqui sabe um verbo ainda: ensine no computador do jardim
          </span>
        )}
      </div>
      <form className="talk__line" onSubmit={submit}>
        <input
          ref={input}
          value={draft}
          maxLength={60}
          placeholder={name ? `${name}, vem…` : 'diga alguma coisa'}
          aria-label="O que dizer"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && actions.openSpeech(false)}
        />
        <button type="submit">dizer</button>
        <button
          type="button"
          className="talk__close"
          onClick={() => actions.openSpeech(false)}
          aria-label="Fechar"
        >
          <PixelIcon name="close" />
        </button>
      </form>
    </section>
  );
}
