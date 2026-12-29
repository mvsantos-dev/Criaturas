import { useUiStore } from '../store/simulationStore';
import { EggPortrait } from '../portrait/EggPortrait';

/** Mais que isto e a fila tapa o jardim. Os que faltam são os que ainda demoram. */
const SHOWN = 3;

/**
 * QUEM ESTÁ A CAMINHO.
 *
 * Um ovo no meio do mato se esquece. Aqui ficam os que faltam menos, com o quanto
 * falta em volta — e tocar leva até ele, para esquentar com a mão ou só para olhar.
 */
export function Nest() {
  const broods = useUiStore((state) => state.broods);
  const actions = useUiStore((state) => state.actions);
  const beginning = useUiStore((state) => state.beginning?.step === 'name');
  if (broods.length === 0 || beginning) return null;
  const more = broods.length - SHOWN;
  return (
    <div className="nest" role="group" aria-label="Ovos a caminho">
      {broods.slice(0, SHOWN).map((one) => (
        <button
          key={one.id}
          type="button"
          className={one.clarity >= 3 ? 'nest__egg nest__egg--soon' : 'nest__egg'}
          title={`${one.name}: ${wait(one.left)}`}
          aria-label={`Ovo de ${one.name}, ${wait(one.left)}`}
          onClick={() => actions.select(one.id)}
        >
          <EggPortrait look={one.look} progress={one.progress} />
          <i>
            <b style={{ width: `${Math.round(one.progress * 100)}%` }} />
          </i>
        </button>
      ))}
      {more > 0 && <span className="nest__more">+{more}</span>}
    </div>
  );
}

export function wait(seconds: number): string {
  if (seconds < 6) return 'é agora!';
  if (seconds < 50) return 'falta pouco';
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `falta ${minutes === 1 ? 'um minuto' : `uns ${minutes} minutos`}`;
}
