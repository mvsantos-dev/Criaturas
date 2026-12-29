import { TOOL } from '@core';
import { useUiStore } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';

/**
 * O SILÊNCIO.
 *
 * A espécie pode acabar, e quando acaba o jardim continua: a chuva cai, a fruta
 * amadurece, e não há ninguém. Sem uma palavra, quem joga acha que o jogo
 * quebrou. Aqui se diz o que houve — e que não é preciso começar de novo: um ovo
 * do cinto, posto neste mesmo chão, retoma a história.
 */
export function Silence() {
  const quiet = useUiStore(
    ({ stats }) => stats.tick > 0 && stats.population === 0 && stats.eggs === 0,
  );
  const holding = useUiStore((state) => state.tool === TOOL.egg);
  const setTool = useUiStore((state) => state.setTool);
  const setBookOpen = useUiStore((state) => state.setBookOpen);
  if (!quiet) return null;
  return (
    <div className="silence" role="status">
      <b>O jardim ficou em silêncio.</b>
      <p>
        {holding
          ? 'O ovo está na sua mão. Toque no chão onde ele deve ficar.'
          : 'A última se foi. O chão, a água e as pedras continuam aqui.'}
      </p>
      <div className="silence__acts">
        {!holding && (
          <button type="button" className="pixbtn pixbtn--word" onClick={() => setTool(TOOL.egg)}>
            pôr um ovo
          </button>
        )}
        <button type="button" className="pixbtn pixbtn--word" onClick={() => setBookOpen(true)}>
          <PixelIcon name="book" /> ler a história
        </button>
      </div>
    </div>
  );
}
