import { defineResource } from '@engine';

/** Como o jardim fala, no geral. */
export interface Speechways {
  /** Para cada significado, a forma mais dita e a fração que a prefere. */
  common: Array<{ form: string; share: number }>;
  next: number;
}
export const SpeechwaysResource = defineResource<Speechways>('Speechways');
export const createSpeechways = (): Speechways => ({ common: [], next: 20 });
