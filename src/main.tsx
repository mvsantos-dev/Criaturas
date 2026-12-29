import './ui/styles.css';
import { startApp } from '@app';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Elemento #root não encontrado no documento.');
}

void startApp(rootElement);
