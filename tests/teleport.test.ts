// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { LANDMARKS } from '../src/world/islands/landmarks';
import { teleportTarget } from '../src/player/teleportSpots';
import { ILHAS } from '../src/world/archipelago';

describe('player: teletransporte para as ilhas', () => {
  it('as teclas 0 a 4 levam a um ponto seco e livre de cada ilha, na ordem dos marcos (0 = posto pirata)', () => {
    expect(LANDMARKS[0].id).toBe('pirate');
    for (let i = 0; i < LANDMARKS.length; i++) {
      const t = teleportTarget(i);
      expect(t, LANDMARKS[i].id).not.toBeNull();
      expect(ILHAS.tH(t!.x, t!.z), LANDMARKS[i].id).toBeGreaterThan(0);
      expect(Math.hypot(t!.x - LANDMARKS[i].x, t!.z - LANDMARKS[i].z), LANDMARKS[i].id).toBeLessThan(LANDMARKS[i].reach);
    }
    expect(teleportTarget(LANDMARKS.length)).toBeNull();
  });
});
