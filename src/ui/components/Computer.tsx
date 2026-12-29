import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PICTURE_HEIGHT, PICTURE_WIDTH, pictogram } from '@core';
import { useUiStore, type ComputerCard } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { Beginning } from './Beginning';
import { PixelIcon } from './PixelIcon';

/**
 * A MÁQUINA, DE PERTO.
 *
 * A mesma do jardim, no tamanho em que se lê: a carcaça bege, a tela verde, e os
 * quatro botões do computador de *Creatures* — repetir, para trás, para a frente e
 * escrever. O jardim continua atrás: a graça é ver a cara de quem está aprendendo, e
 * por isso cada aluna aparece aqui embaixo com o que acabou de conseguir dizer.
 */

const INKS: Record<number, readonly [number, number, number]> = {
  1: [58, 148, 82],
  2: [157, 255, 168],
  3: [255, 154, 106],
};
const BEAT = 500;

export function Computer() {
  const machine = useUiStore((state) => state.computer);
  if (!machine) return null;
  return <Open machine={machine} />;
}

function Open({ machine }: { machine: ComputerCard }) {
  const actions = useUiStore((state) => state.actions);
  const [writing, setWriting] = useState(false);

  // Trocou de palavra: o que se estava escrevendo era para a outra.
  useEffect(() => setWriting(false), [machine.word]);

  return (
    <section className="pc" aria-label="Computador">
      <div className="pc__case">
        <button
          type="button"
          className="pc__close"
          onClick={() => actions.leaveComputer()}
          title="Sair da frente (esc)"
          aria-label="Fechar"
        >
          <PixelIcon name="close" />
        </button>
        <div className="pc__top">
          <button
            type="button"
            className="pc__glass"
            onClick={() => actions.toggleScreen()}
            title={machine.auto ? 'Parar de passar sozinha' : 'Passar as palavras sozinha'}
            aria-label={`Tela: ${machine.text || 'sem palavra'}`}
          >
            <Picture word={machine.word} />
            {!writing && <span className="pc__word">{machine.text || '—'}</span>}
          </button>
          {writing && (
            <Writing
              was={machine.text}
              onDone={(text) => {
                if (text !== null && !actions.renameWord(machine.word, text)) return false;
                setWriting(false);
                return true;
              }}
            />
          )}
          <div className="pc__side" aria-hidden>
            <span className="pc__grille" />
            <i className={machine.speaking ? 'pc__led pc__led--red' : 'pc__led'} />
            <i className={machine.auto ? 'pc__led pc__led--green' : 'pc__led'} />
          </div>
        </div>

        <div
          className="pc__lights"
          aria-label={`Palavra ${machine.at + 1} de ${machine.lights.length}`}
        >
          {machine.lights.map((grasp, i) => (
            <i
              key={i}
              className={
                (i === machine.at ? 'pc__light pc__light--here' : 'pc__light') +
                (grasp >= 0.7 ? ' pc__light--known' : grasp > 0.05 ? ' pc__light--half' : '')
              }
            />
          ))}
        </div>

        <div className="pc__keys">
          <button
            type="button"
            className="pc__key pc__key--wide"
            onClick={() => actions.pressKey('repeat')}
            title="A máquina repete a palavra; quem está na frente tenta dizer"
          >
            <PixelIcon name="again" size={22} />
            repetir
          </button>
          <button
            type="button"
            className="pc__key"
            onClick={() => actions.pressKey('back')}
            title="Palavra anterior"
            aria-label="Palavra anterior"
          >
            <PixelIcon name="back" size={22} />
          </button>
          <button
            type="button"
            className="pc__key"
            onClick={() => actions.pressKey('next')}
            title="Próxima palavra"
            aria-label="Próxima palavra"
          >
            <PixelIcon name="next" size={22} />
          </button>
          <button
            type="button"
            className={writing ? 'pc__key pc__key--on' : 'pc__key'}
            onClick={() => setWriting((was) => !was)}
            title="Escrever outra palavra para este desenho"
          >
            <PixelIcon name="enter" size={22} />
            trocar
          </button>
        </div>
      </div>

      <div className="pc__class">
        <Beginning beside />
        {machine.pupils.length === 0 ? (
          <p className="pc__empty">
            Ninguém na frente da tela. Aperte um botão: o barulho chama quem está por perto.
          </p>
        ) : (
          machine.pupils.map((pupil) => (
            <div key={pupil.id} className="pupil">
              <StillPortrait look={pupil.look} />
              <span className="pupil__name">{pupil.name}</span>
              <span className={pupil.knows ? 'pupil__said pupil__said--right' : 'pupil__said'}>
                {machine.said[pupil.id] ?? (pupil.knows ? 'já sabe' : '…')}
              </span>
              <span className="pupil__bar">
                <i style={{ width: `${Math.round(pupil.grasp * 100)}%` }} />
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function Picture({ word }: { word: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const pen = ref.current?.getContext('2d');
    if (!pen) return;
    let beat: 0 | 1 = 0;
    const draw = (): void => {
      const image = pen.createImageData(PICTURE_WIDTH, PICTURE_HEIGHT);
      pictogram(word, beat).forEach((ink, i) => {
        const color = INKS[ink];
        if (color) image.data.set([...color, 255], i * 4);
      });
      pen.putImageData(image, 0, 0);
      beat = beat === 0 ? 1 : 0;
    };
    draw();
    const timer = window.setInterval(draw, BEAT);
    return () => window.clearInterval(timer);
  }, [word]);
  return (
    <canvas
      ref={ref}
      className="pc__picture"
      width={PICTURE_WIDTH}
      height={PICTURE_HEIGHT}
      aria-hidden
    />
  );
}

/** Escrever na tela. Vazio apaga: o desenho fica, e ninguém aprende palavra nenhuma. */
function Writing({ was, onDone }: { was: string; onDone: (text: string | null) => boolean }) {
  const [draft, setDraft] = useState(was);
  const [refused, setRefused] = useState(false);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setRefused(!onDone(draft === was ? null : draft));
  };
  return (
    <form className="pc__write" onSubmit={submit}>
      <input
        autoFocus
        value={draft}
        maxLength={14}
        aria-label="A palavra para este desenho"
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setRefused(false);
        }}
        onKeyDown={(event) => event.key === 'Escape' && onDone(null)}
      />
      <span>{refused ? 'já quer dizer outra coisa' : 'enter guarda'}</span>
    </form>
  );
}
