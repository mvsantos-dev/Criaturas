import { TRASGO_FRAME, TRASGO_H, TRASGO_W, drawTrasgo, trasgoLook } from '@core';
import type { TrasgoCard } from '@simulation';
import { useUiStore } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';
import { sketch } from './letterIcon';

/**
 * A FICHA DE UM TRASGO.
 *
 * Três manias, e quanto cada uma manda nele. É o que você está ensinando: o tapa e o
 * agrado valem pelo que ele acabou de fazer, e a barra anda na sua frente. Enquanto a
 * travessura está fresca, a ficha avisa — é a hora.
 */
export function Rival() {
  const rival = useUiStore((state) => state.rival);
  const setRival = useUiStore((state) => state.setRival);
  if (!rival) return null;
  return (
    <aside className="companion rival" aria-label={`${rival.name}, o trasgo`}>
      <header className="companion__head">
        <div className="companion__frame">
          <img className="rival__face" src={faceOf(rival)} alt="" />
        </div>
        <div className="companion__who">
          <b className="rival__name">{rival.name}</b>
          <span className="companion__kind">
            trasgo · {ageWord(rival.age)} · {rival.generation}ª geração
          </span>
          <span className="rival__bond">{bond(rival)}</span>
        </div>
        <div className="companion__buttons">
          <button
            type="button"
            className="pixbtn"
            onClick={() => setRival(null)}
            aria-label="Fechar"
          >
            <PixelIcon name="close" size={18} />
          </button>
        </div>
      </header>
      <p className="rival__doing">{rival.text}</p>
      {rival.fresh && (
        <p className="caged">
          <b>acabou de {rival.fresh}</b>
          um tapa agora ensina que não; um agrado, que pode
        </p>
      )}
      <h4>manias</h4>
      <Bar name="roubar" level={rival.habits[0] ?? 0} tone="toxin" />
      <Bar name="bater" level={rival.habits[1] ?? 0} tone="danger" />
      <Bar name="levar ovo" level={rival.habits[2] ?? 0} tone="hormone" />
      <h4>por dentro</h4>
      <Bar name="fome" level={rival.hunger} tone="danger" />
      <Bar name="saúde" level={rival.health} tone="remedy" />
      <Bar name="confia em você" level={rival.trust} tone="remedy" />
      <Bar name="medo de você" level={rival.fear} tone="toxin" />
      <p className="note">{deeds(rival)}</p>
    </aside>
  );
}

function Bar({ name, level, tone }: { name: string; level: number; tone: string }) {
  return (
    <div className="flask">
      <span>{name}</span>
      <i className={`flask__tube flask__tube--${tone}`}>
        <b style={{ width: `${Math.round(level * 100)}%` }} />
      </i>
    </div>
  );
}

function faceOf({ genes, friend }: TrasgoCard): string {
  const look = trasgoLook(genes);
  const frame = friend ? TRASGO_FRAME.fond : TRASGO_FRAME.still;
  return sketch(
    `trasgo:${look.skin}:${look.cloak}:${look.eye}:${look.ears}:${frame}`,
    TRASGO_W,
    TRASGO_H,
    (put) => drawTrasgo(put, look, frame),
  );
}

const ageWord = (age: number): string => (age < 0.15 ? 'filhote' : age < 0.75 ? 'adulto' : 'velho');

function bond({ friend, trust, fear }: TrasgoCard): string {
  if (friend) return 'seu amigo';
  if (fear > trust + 0.25) return 'tem medo de você';
  if (trust > 0.45) return 'quase confia em você';
  return trust > 0.15 ? 'te observa de lado' : 'não te conhece';
}

function deeds({ thefts, blows, gifts, friend }: TrasgoCard): string {
  const said = [
    thefts > 0 ? `roubou ${times(thefts)}` : '',
    blows > 0 ? `bateu ${times(blows)}` : '',
    gifts > 0 ? `levou ${gifts === 1 ? 'uma fruta' : `${gifts} frutas`} para alguém` : '',
  ].filter(Boolean);
  const sum = said.length === 0 ? 'Ainda não aprontou nada' : `Já ${said.join(', ')}`;
  return friend ? `${sum}.` : `${sum}. Comida na mão é o caminho mais curto.`;
}

const times = (count: number): string => (count === 1 ? 'uma vez' : `${count} vezes`);
