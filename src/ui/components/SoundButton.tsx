import { useUiStore } from '../store/simulationStore';
import { PixelIcon } from './PixelIcon';

/** O alto-falante. Um atalho de teclado que ninguém descobre não é um botão. */
export function SoundButton() {
  const muted = useUiStore((state) => state.muted);
  const actions = useUiStore((state) => state.actions);
  return (
    <button
      type="button"
      className="speaker pixbtn"
      onClick={() => actions.toggleSound()}
      title={muted ? 'Ligar o som (M)' : 'Desligar o som (M)'}
      aria-label={muted ? 'Ligar o som' : 'Desligar o som'}
    >
      <PixelIcon name={muted ? 'mute' : 'sound'} size={27} />
    </button>
  );
}
