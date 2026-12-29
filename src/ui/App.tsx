import { SimulationCanvas } from './components/SimulationCanvas';
import { CreatureCard } from './components/CreatureCard';
import { Companion } from './components/Companion';
import { Minimap } from './components/Minimap';
import { HistoryBook } from './components/HistoryBook';
import { ToolBelt } from './components/ToolBelt';
import { SoundButton } from './components/SoundButton';
import { TimeControl } from './components/TimeControl';
import { Silence } from './components/Silence';
import { DebugPanel } from './components/DebugPanel';

export interface AppProps {
  mountCanvas: (container: HTMLElement) => () => void;
}

/**
 * A tela é do mundo.
 *
 * A interface fica nas bordas: o cinto com o que está na sua mão, o painel de
 * quem você escolheu para acompanhar, o mapa, o relógio e o livro. Nenhum botão
 * de ação sobre a criatura — alimentar, brincar e dar banho acontecem no jardim,
 * com a mão, em cima do bicho.
 */
export function App({ mountCanvas }: AppProps) {
  return (
    <div className="app">
      <SimulationCanvas mountCanvas={mountCanvas} />
      <ToolBelt />
      <CreatureCard />
      <Companion />
      <Minimap />
      <Silence />
      <HistoryBook />
      <TimeControl />
      <SoundButton />
      <DebugPanel />
    </div>
  );
}
