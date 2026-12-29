/** Passos da simulação por minuto de jardim. */
const TICKS_PER_MINUTE = 20 * 60;

/** Um instante do jardim, em relógio de jardim. */
export const whenOf = (tick: number): string => {
  const minutes = Math.floor(tick / TICKS_PER_MINUTE);
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}`;
};
