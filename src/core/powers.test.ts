import { describe, it, expect } from 'vitest';
import {
  POWERS,
  POWER_ART,
  POWER_PALETTE,
  isPower,
  powerArt,
  powerForKey,
  powerInfo,
} from './powers';
import { TOOL_COUNT } from './tools';

describe('os poderes', () => {
  it('continuam a conta das ferramentas: na mão cabe uma coisa só', () => {
    expect(POWERS.map((power) => power - TOOL_COUNT)).toEqual(POWERS.map((_power, i) => i));
    expect(isPower(TOOL_COUNT - 1)).toBe(false);
    expect(isPower(TOOL_COUNT)).toBe(true);
    expect(isPower(TOOL_COUNT + POWERS.length)).toBe(false);
  });

  it('cada um tem a sua tecla, e nenhuma se repete', () => {
    expect(new Set(POWERS.map((power) => powerInfo(power).key)).size).toBe(POWERS.length);
    for (const power of POWERS) expect(powerForKey(powerInfo(power).key)).toBe(power);
    expect(powerForKey('z')).toBe(-1);
  });

  it('todo desenho é um quadrado de dezesseis, com tinta que existe', () => {
    for (const power of POWERS) {
      const art = powerArt(power);
      expect(art).toHaveLength(POWER_ART);
      for (const row of art) {
        expect(row, powerInfo(power).name).toHaveLength(POWER_ART);
        for (const dot of row) expect(dot === '.' || dot in POWER_PALETTE).toBe(true);
      }
    }
  });
});
