import { useEffect } from 'react';
import { REMEDIES, TOOL, isRemedy, remedyInfo, type RemedyId } from '@core';
import { useUiStore } from '../store/simulationStore';
import { herbIcon } from './letterIcon';
import { PixelIcon } from './PixelIcon';

/**
 * A BOLSA DE REMÉDIOS.
 *
 * Cinco ervas, o que cada uma cura e onde ela cresce. Colher é no jardim, com a mão;
 * aqui se escolhe qual folha vai para a boca de quem.
 */
export function Pouch() {
  const open = useUiStore((state) => state.pouchOpen);
  const setOpen = useUiStore((state) => state.setPouchOpen);
  const leaves = useUiStore((state) => state.leaves);
  const tool = useUiStore((state) => state.tool);
  const setTool = useUiStore((state) => state.setTool);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'a' || event.key === 'A') setOpen(!useUiStore.getState().pouchOpen);
      else if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  if (!open) return null;
  const take = (id: RemedyId): void => {
    setTool(tool === id ? TOOL.hand : id);
    setOpen(false);
  };
  return (
    <section className="crate crate--pouch" aria-label="A bolsa de remédios">
      <header>
        <PixelIcon name="flask" size={18} />
        <h2>a bolsa de remédios</h2>
        <button type="button" className="pixbtn" onClick={() => setOpen(false)} aria-label="Fechar">
          <PixelIcon name="close" size={18} />
        </button>
      </header>
      <ul>
        {REMEDIES.map((id, i) => {
          const info = remedyInfo(id);
          const have = leaves[i] ?? 0;
          return (
            <li key={id}>
              <button
                type="button"
                className={tool === id ? 'crate__one crate__one--on' : 'crate__one'}
                disabled={have === 0}
                onClick={() => take(id)}
              >
                <i style={{ backgroundImage: `url(${herbIcon(id)})` }} />
                <span>
                  <b>{info.name}</b>
                  <small>
                    para {info.heals}
                    <br />
                    cresce {info.grows}
                  </small>
                </span>
                <em>{have === 0 ? 'acabou' : have === 1 ? '1 folha' : `${have} folhas`}</em>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="crate__note">
        Colha com a mão, no pé. A folha volta em pouco mais de um minuto. Elas também procuram,
        quando sabem qual serve.
      </p>
    </section>
  );
}

/** Na mesma prateleira do carinho e do banho: remédio é cuidado. */
export function PouchSlot() {
  const open = useUiStore((state) => state.pouchOpen);
  const setOpen = useUiStore((state) => state.setPouchOpen);
  const holding = useUiStore((state) => isRemedy(state.tool));
  const total = useUiStore((state) => state.leaves.reduce((sum, one) => sum + one, 0));
  return (
    <button
      type="button"
      className={open || holding ? 'belt__slot belt__slot--on' : 'belt__slot'}
      onClick={() => setOpen(!open)}
      aria-label="Bolsa de remédios"
      aria-expanded={open}
    >
      <span className="belt__icon belt__icon--crate">
        <PixelIcon name="flask" size={27} />
      </span>
      <span className="belt__label">remédio</span>
      <kbd>A</kbd>
      {total > 0 && <b className="belt__count">{total}</b>}
    </button>
  );
}
