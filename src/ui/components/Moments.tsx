import { useEffect } from 'react';
import { useUiStore } from '../store/simulationStore';
import { StillPortrait } from '../portrait/LivePortrait';

/** Quanto um cartaz fica. Dá para ler duas vezes. */
const HOLD = 6500;

/**
 * O CARTAZ do que acabou de acontecer pela primeira vez.
 *
 * Um de cada vez. Tocar leva até quem foi; não tocar, ele vai embora sozinho.
 */
export function Moments() {
  const moment = useUiStore((state) => state.moments[0]);
  const next = useUiStore((state) => state.nextMoment);
  const actions = useUiStore((state) => state.actions);
  const key = moment?.key;

  useEffect(() => {
    if (key === undefined) return;
    const timer = window.setTimeout(next, HOLD);
    return () => window.clearTimeout(timer);
  }, [key, next]);

  if (!moment) return null;
  return (
    <button
      key={key}
      type="button"
      className={`moment moment--${moment.kind}`}
      onClick={() => {
        next();
        if (moment.who >= 0) actions.select(moment.who);
      }}
    >
      {moment.look && <StillPortrait look={moment.look} stage={moment.stage ?? 1} />}
      <span>
        <b>{moment.title}</b>
        {moment.text}
      </span>
    </button>
  );
}
