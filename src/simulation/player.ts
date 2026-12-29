import { defineResource } from '@engine';

/**
 * Presença do jogador no mundo (a posição do cursor). As criaturas percebem
 * essa presença: quem confia se aproxima, quem teme foge.
 */
export interface PlayerPresence {
  x: number;
  y: number;
  present: boolean;
  /** O tempo está correndo depressa demais para uma conversa. */
  hurried?: boolean;
  /** O que está na sua mão é para machucar, ou para assustar. Dá para ver de longe. */
  menace?: boolean;
}

export const PlayerResource = defineResource<PlayerPresence>('Player');
