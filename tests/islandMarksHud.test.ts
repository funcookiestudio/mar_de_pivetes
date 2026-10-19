// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { WindCompassHUD } from '../src/components/WindCompassHUD';
import { playerState, shipState } from '../src/core/state';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mount = async () => {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(React.createElement(WindCompassHUD, { hullIntegrity: 100, wood: 0, windSpeed: 3, windDirDeg: 10 }));
  });
  return { el, root };
};

describe('WindCompassHUD com ilhas', () => {
  it('só desenha ilhas a até 400 m (pirata descoberta) e não recria nós por movimento sub-grau', async () => {
    shipState.px = -2048; shipState.pz = -1800; shipState.hd = 0;
    playerState.m = 'ship';
    const { el, root } = await mount();
    expect(el.querySelectorAll('[data-island]')).toHaveLength(1);
    expect(el.querySelector('[data-island="pirate"]')?.getAttribute('data-discovered')).toBe('1');
    expect(el.querySelectorAll('[data-testid="island-list"] > div')).toHaveLength(1);
    expect(el.textContent).toContain('Pirata');
    const before = el.querySelector('[data-island="pirate"]');
    await act(async () => {
      shipState.hd = 0.004;
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(el.querySelector('[data-island="pirate"]')).toBe(before);
    expect(before?.getAttribute('transform')).toBe(el.querySelector('[data-island="pirate"]')?.getAttribute('transform'));
    await act(async () => { root.unmount(); });
  });

  it('longe de tudo a bússola fica limpa; a ilha vira conhecida ao chegar a 400 m', async () => {
    shipState.px = 3000; shipState.pz = 3000; shipState.hd = 0;
    playerState.m = 'ship';
    let m = await mount();
    expect(m.el.querySelectorAll('[data-island]')).toHaveLength(0);
    await act(async () => { m.root.unmount(); });
    shipState.px = 0; shipState.pz = -300;
    m = await mount();
    expect(m.el.querySelector('[data-island="kraken"]')?.getAttribute('data-discovered')).toBe('1');
    expect(m.el.textContent).toContain('Kraken');
    await act(async () => { m.root.unmount(); });
  });

  it('o navio só aparece na bússola de quem está nadando, a qualquer distância', async () => {
    shipState.px = 3000; shipState.pz = 3000; shipState.hd = 0;
    playerState.wx = 0; playerState.wz = 2000;
    playerState.m = 'swim';
    let m = await mount();
    expect(m.el.querySelectorAll('[data-island="ship"]')).toHaveLength(1);
    expect(m.el.textContent).toContain('Navio');
    expect(m.el.querySelector('[title^="Proa do Navio"]')).toBeNull();
    await act(async () => { m.root.unmount(); });
    playerState.m = 'ship';
    m = await mount();
    expect(m.el.querySelectorAll('[data-island="ship"]')).toHaveLength(0);
    expect(m.el.querySelector('[title^="Proa do Navio"]')).not.toBeNull();
    await act(async () => { m.root.unmount(); });
  });
});
