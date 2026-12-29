import { useEffect } from 'react';
import { MACHINES, TOOL, machineInfo, type MachineId } from '@core';
import { useUiStore } from '../store/simulationStore';
import { machineIcon } from './letterIcon';
import { PixelIcon } from './PixelIcon';

/**
 * A CAIXA DE MÁQUINAS.
 *
 * O que já chegou se pega e se põe no jardim. O que falta aparece como sombra, com a
 * única coisa que interessa saber: o que elas precisam fazer para aquilo chegar. E
 * embaixo, os quatro lugares com névoa e o quanto já se abriu de cada um — porque é por
 * ali que quase tudo vem.
 */
export function Crate() {
  const open = useUiStore((state) => state.crateOpen);
  const setOpen = useUiStore((state) => state.setCrateOpen);
  const crate = useUiStore((state) => state.crate);
  const stock = useUiStore((state) => state.stock);
  const tool = useUiStore((state) => state.tool);
  const setTool = useUiStore((state) => state.setTool);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'b' || event.key === 'B') setOpen(!useUiStore.getState().crateOpen);
      else if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  if (!open) return null;

  const take = (id: MachineId): void => {
    setTool(tool === id ? TOOL.hand : id);
    // Pegou: a caixa sai da frente do jardim, que é onde se põe.
    setOpen(false);
  };
  const misty = crate.regions.filter((one) => one.lifted < 1);

  return (
    <section className="crate" aria-label="A caixa de máquinas">
      <header>
        <PixelIcon name="crate" size={18} />
        <h2>a caixa</h2>
        <button type="button" className="pixbtn" onClick={() => setOpen(false)} aria-label="Fechar">
          <PixelIcon name="close" size={18} />
        </button>
      </header>
      <ul className="crate__machines">
        {MACHINES.map((id) => {
          const info = machineInfo(id);
          const here = crate.open.includes(id);
          const { have, most } = stock[id] ?? { have: 0, most: info.most };
          const full = have >= most;
          return (
            <li key={id}>
              <button
                type="button"
                className={
                  here
                    ? tool === id
                      ? 'crate__one crate__one--on'
                      : 'crate__one'
                    : 'crate__one crate__one--off'
                }
                disabled={!here}
                onClick={() => take(id)}
              >
                <i style={{ backgroundImage: `url(${machineIcon(id)})` }} />
                <span>
                  <b>{here ? info.name : 'ainda não chegou'}</b>
                  <small>{here ? info.hint : info.opens}</small>
                </span>
                {here && have > 0 && (
                  <em>
                    {have} de {most}
                    {full && ' · toque numa para guardar'}
                  </em>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {misty.length > 0 && (
        <div className="crate__places">
          <h3>onde ainda há névoa</h3>
          <p>Ela sai com o tempo que alguém passa lá dentro. Chame, mande, vá junto.</p>
          {misty.map((one) => (
            <div key={one.biome} className="crate__place">
              <span>{one.name}</span>
              <i>
                <b style={{ width: `${Math.round(one.lifted * 100)}%` }} />
              </i>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
