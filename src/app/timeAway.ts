/** Quanto tempo faz, do jeito que se diz em voz alta. */
export function timeAway(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return plural(Math.max(1, minutes), 'minuto', 'minutos');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, 'hora', 'horas');
  const days = Math.floor(hours / 24);
  if (days < 60) return plural(days, 'dia', 'dias');
  return plural(Math.floor(days / 30), 'mês', 'meses');
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;
