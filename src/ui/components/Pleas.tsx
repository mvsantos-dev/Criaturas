import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';

/**
 * QUEM ESTÁ TE CHAMANDO.
 *
 * O pedido acontece no jardim: ela vai até a sua mão e fala. Isto aqui é só o
 * cutucão no ombro, para quando você está olhando para o outro lado. Diz o que ela
 * disse, na língua dela; a tradução aparece se você já sabe a palavra, e o que o
 * corpo dela mostra aparece sempre. Clicar leva você até lá.
 */
export function Pleas() {
  const pleas = useUiStore((state) => state.pleas);
  const speed = useUiStore((state) => state.speed);
  const actions = useUiStore((state) => state.actions);
  if (pleas.length === 0 || speed > 4) return null;
  return (
    <div className="pleas" role="status">
      {pleas.map((plea) => (
        <button
          key={plea.id}
          type="button"
          className={plea.thanking ? 'plea plea--thanks' : 'plea'}
          onClick={() => actions.select(plea.id)}
          title={`Ir até ${plea.name}`}
        >
          <span className="plea__face">
            <StillPortrait look={plea.look} stage={plea.stage} />
          </span>
          <span className="plea__text">
            <span className="plea__said">
              <b>{plea.name}</b> “{plea.said}”{plea.means && <i>{plea.means}</i>}
            </span>
            <span className="plea__shows">{plea.shows}</span>
          </span>
          {!plea.thanking && (
            <span className="plea__hope" style={{ transform: `scaleX(${plea.hope.toFixed(2)})` }} />
          )}
        </button>
      ))}
    </div>
  );
}
