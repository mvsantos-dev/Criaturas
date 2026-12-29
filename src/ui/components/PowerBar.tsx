import { useEffect, type CSSProperties } from 'react';
import {
  POWER,
  POWERS,
  POWER_ART,
  POWER_PALETTE,
  TOOL,
  isPower,
  powerArt,
  powerForKey,
  powerInfo,
  type PowerId,
} from '@core';
import { useUiStore } from '../store/simulationStore';

/**
 * OS PODERES.
 *
 * O cinto é de madeira e pende do lado: são coisas que uma pessoa carregaria. Isto
 * é outra coisa — uma faixa de noite com fio de ouro, embaixo, onde os outros jogos
 * põem a mão. A diferença de material é a diferença de papel: ali você é amigo,
 * aqui você é o tempo.
 *
 * As teclas são a fileira de cima do teclado, na ordem da barra: a mesma ideia dos
 * números do cinto, uma linha abaixo.
 */

const art = new Map<PowerId, string>();
/** O desenho em letras, virado imagem uma vez só. */
function iconOf(power: PowerId): string {
  const known = art.get(power);
  if (known !== undefined) return known;
  const canvas = document.createElement('canvas');
  canvas.width = POWER_ART;
  canvas.height = POWER_ART;
  const pen = canvas.getContext('2d');
  if (pen) {
    powerArt(power).forEach((row, y) => {
      for (let x = 0; x < POWER_ART; x++) {
        const color = POWER_PALETTE[row[x] ?? '.'];
        if (color === undefined) continue;
        pen.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        pen.fillRect(x, y, 1, 1);
      }
    });
  }
  const url = canvas.toDataURL();
  art.set(power, url);
  return url;
}

export function PowerBar() {
  const tool = useUiStore((state) => state.tool);
  const setTool = useUiStore((state) => state.setTool);
  const page = useUiStore((state) => state.page);
  const words = useUiStore((state) => state.voiceWords);
  const word = useUiStore((state) => state.voiceWord);
  const setWord = useUiStore((state) => state.setVoiceWord);
  const held = isPower(tool) ? powerInfo(tool) : null;

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // Ctrl+R é do navegador, e quem está escrevendo um nome não chama o vento.
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLInputElement) return;
      const power = powerForKey(event.key);
      if (power < 0) return;
      const state = useUiStore.getState();
      // Com a voz já na mão, a mesma tecla passa para a próxima palavra.
      if (power === POWER.voice && state.tool === POWER.voice && state.voiceWords.length > 0) {
        const at = state.voiceWords.findIndex((one) => one.meaning === state.voiceWord);
        state.setVoiceWord(state.voiceWords[(at + 1) % state.voiceWords.length]!.meaning);
        return;
      }
      setTool(state.tool === power ? TOOL.hand : power);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setTool]);

  return (
    <div className={page === 'powers' ? 'powers powers--page' : 'powers'}>
      {tool === POWER.voice && (
        <div className="voice" role="group" aria-label="O que dizer">
          {words.map((one) => (
            <button
              key={one.meaning}
              type="button"
              className={one.meaning === word ? 'voice__word voice__word--on' : 'voice__word'}
              onClick={() => setWord(one.meaning)}
              title={
                one.native
                  ? `Você decifrou: “${one.native}” quer dizer ${one.text}`
                  : 'Só entende quem já aprendeu esta palavra'
              }
            >
              <b>{one.text}</b>
              {one.native && <i>{one.native}</i>}
            </button>
          ))}
        </div>
      )}
      {held && (
        <div className="powers__tip">
          <b>{held.name}</b> {held.hint}
          <span> · esc larga</span>
        </div>
      )}
      <div className="powers__bar">
        {POWERS.map((power) => {
          const info = powerInfo(power);
          return (
            <button
              key={power}
              type="button"
              className={tool === power ? 'powers__slot powers__slot--on' : 'powers__slot'}
              style={{ '--glow': `#${info.color.toString(16).padStart(6, '0')}` } as CSSProperties}
              onClick={() => setTool(tool === power ? TOOL.hand : power)}
              title={`${info.name} (${info.key.toUpperCase()}): ${info.hint}`}
              aria-label={info.name}
              aria-pressed={tool === power}
            >
              <img src={iconOf(power)} alt="" draggable={false} />
              <kbd>{info.key.toUpperCase()}</kbd>
            </button>
          );
        })}
      </div>
    </div>
  );
}
