// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { WindCompassHUD } from '../src/components/WindCompassHUD';
import { shipState } from '../src/core/state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('WindCompassHUD com ilhas', () => {
  it('desenha 5 marcadores (pirata descoberta, o resto "?") e não recria nós por movimento sub-grau', async () => {
    shipState.px = -2048; shipState.pz = -1000; shipState.hd = 0;
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => {
      root.render(React.createElement(WindCompassHUD, { hullIntegrity: 100, wood: 0, windSpeed: 3, windDirDeg: 10 }));
    });
    expect(el.querySelectorAll('[data-island]')).toHaveLength(5);
    expect(el.querySelector('[data-island="pirate"]')?.getAttribute('data-discovered')).toBe('1');
    expect(el.querySelectorAll('[data-discovered="0"]')).toHaveLength(4);
    expect(el.querySelectorAll('[data-testid="island-list"] > div')).toHaveLength(5);
    expect(el.textContent).toContain('Pirata');
    expect(el.textContent).not.toContain('Kraken');
    const before = el.querySelector('[data-island="pirate"]');
    await act(async () => {
      shipState.hd = 0.004;
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(el.querySelector('[data-island="pirate"]')).toBe(before);
    expect(before?.getAttribute('transform')).toBe(el.querySelector('[data-island="pirate"]')?.getAttribute('transform'));
    await act(async () => { root.unmount(); });
  });
});
