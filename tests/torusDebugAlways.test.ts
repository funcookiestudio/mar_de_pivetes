// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { installTorusDebug } from '../src/debug/torusDebug';
import type { OceanScene } from '../src/ocean/OceanScene';

describe('debug/torusDebug: F9 e botões da emenda valem sem ?debug=1', () => {
  it('instala goToSeam e goHome, mas não as ajudas de teste', () => {
    installTorusDebug({} as OceanScene);
    const t = (window as unknown as { __torus: Record<string, unknown> }).__torus;
    expect(typeof t.goToSeam).toBe('function');
    expect(typeof t.goHome).toBe('function');
    expect(typeof t.torusLine).toBe('function');
    expect(t.place).toBeUndefined();
    expect(t.net).toBeUndefined();
    expect(t.fire).toBeUndefined();
  });
});
