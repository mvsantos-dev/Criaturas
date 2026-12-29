import { defineComponent } from '@engine';

/**
 * UMA COISA PESADA CAINDO DO CÉU.
 *
 * A mesma ideia da altura da bola: o lugar no mundo é onde vai cair, e a altura é
 * só do desenho. A pedra já fecha o caminho enquanto cai — quem está dentro da cerca
 * vê as pedras vindo e não tem por onde sair, que é a cena inteira.
 */
export interface Plunge {
  z: number;
  prevZ: number;
  vz: number;
  /** Segundos até começar a cair: numa cerca, uma pedra depois da outra. */
  wait: number;
}
export const Plunge = defineComponent<Plunge>('Plunge');
