import { describe, it, expect } from 'vitest';
import { timeAway } from './timeAway';

describe('quanto tempo faz', () => {
  it('diz do jeito que se fala', () => {
    expect(timeAway(130)).toBe('2 minutos');
    expect(timeAway(3600)).toBe('1 hora');
    expect(timeAway(3 * 3600 + 1200)).toBe('3 horas');
    expect(timeAway(26 * 3600)).toBe('1 dia');
    expect(timeAway(90 * 86400)).toBe('3 meses');
  });
});
