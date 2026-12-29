import { useEffect } from 'react';
import type { NewsIcon } from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';
import { PixelIcon, type IconName } from './PixelIcon';

const ICONS: Record<NewsIcon, IconName> = {
  egg: 'sprout',
  speech: 'speech',
  star: 'star',
  crate: 'crate',
  leaf: 'leaf',
  heart: 'heart',
  fruit: 'fruit',
};

/**
 * A VOLTA.
 *
 * Primeiro o tempo passando — o jardim correndo atrás do cartão, com o sol atravessando a
 * barra — e depois o que aconteceu, com o rosto de quem aconteceu. Tocar em alguém fecha
 * o cartão e leva até ela.
 */
export function Return() {
  const card = useUiStore((state) => state.comeback);
  const actions = useUiStore((state) => state.actions);
  const ready = card?.phase === 'told';

  useEffect(() => {
    if (!ready) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' || event.key === 'Enter') actions.closeReturn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ready, actions]);

  if (!card) return null;
  if (card.phase === 'passing') {
    return (
      <div className="comeback" role="status">
        <section className="comeback__card comeback__card--passing">
          <h2>Faz {card.gone} que você saiu</h2>
          <p>O jardim continuou um pouco sem você. Deixa ele te alcançar.</p>
          <i className="comeback__sky">
            <b style={{ left: `${Math.round(card.done * 100)}%` }} />
          </i>
        </section>
      </div>
    );
  }
  return (
    <div className="comeback">
      <section className="comeback__card" role="dialog" aria-label="Enquanto você esteve fora">
        <h2>Enquanto você esteve fora</h2>
        <p>
          {card.gone} aqui, {card.lived} lá. Ninguém morreu: isso o jardim espera você para fazer.
        </p>
        {card.news.length === 0 ? (
          <p className="comeback__calm">Foi um dia calmo. Está todo mundo onde você deixou.</p>
        ) : (
          <ul>
            {card.news.map((one, i) => (
              <li key={i} className={one.quote ? 'comeback__said' : undefined}>
                {one.who ? (
                  <button
                    type="button"
                    onClick={() => {
                      actions.closeReturn(one.who!.id);
                    }}
                    aria-label={`Ir até lá: ${one.text}`}
                  >
                    <StillPortrait look={one.who.look} stage={one.who.stage} />
                  </button>
                ) : (
                  <span>
                    <PixelIcon name={ICONS[one.icon]} size={27} />
                  </span>
                )}
                <span>{one.text}</span>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="pixbtn pixbtn--word"
          autoFocus
          onClick={() => actions.closeReturn()}
        >
          {card.host ? `ver ${card.host}` : 'voltar ao jardim'}
        </button>
      </section>
    </div>
  );
}
