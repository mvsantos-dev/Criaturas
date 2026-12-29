import { SimulationCanvas } from './components/SimulationCanvas';
import { CreatureCard } from './components/CreatureCard';
import { Beginning } from './components/Beginning';
import { Companion } from './components/Companion';
import { Computer } from './components/Computer';
import { Minimap } from './components/Minimap';
import { HistoryBook } from './components/HistoryBook';
import { ToolBelt } from './components/ToolBelt';
import { Crate } from './components/Crate';
import { PowerBar } from './components/PowerBar';
import { Pleas } from './components/Pleas';
import { HandHint } from './components/HandHint';
import { Nest } from './components/Nest';
import { LabButton, Laboratory } from './components/Laboratory';
import { MailButton, Mailroom } from './components/Mailroom';
import { ModsButton, Mods } from './components/Mods';
import { Pouch } from './components/Pouch';
import { Return } from './components/Return';
import { Rival } from './components/Rival';
import { Moments } from './components/Moments';
import { SpeechBox } from './components/SpeechBox';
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
 * A interface fica nas bordas: o cinto com o que está na sua mão, os seus poderes
 * embaixo, o painel de quem você escolheu para acompanhar, o mapa, o relógio e o
 * livro. Alimentar, brincar e dar banho continuam acontecendo no jardim, com a mão,
 * em cima do bicho; o painel só tem as ordens que não apontam para nada.
 */
export function App({ mountCanvas }: AppProps) {
  return (
    <div className="app">
      <SimulationCanvas mountCanvas={mountCanvas} />
      <ToolBelt />
      <Crate />
      <PowerBar />
      <CreatureCard />
      <Companion />
      <Minimap />
      <Silence />
      <HistoryBook />
      <TimeControl />
      <SoundButton />
      <LabButton />
      <MailButton />
      <ModsButton />
      <DebugPanel />
      <Pleas />
      <Computer />
      <SpeechBox />
      <Beginning />
      <Moments />
      <Nest />
      <HandHint />
      <Pouch />
      <Rival />
      <Laboratory />
      <Mailroom />
      <Mods />
      <Return />
    </div>
  );
}
