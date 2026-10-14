// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { RadialMenuOverlay } from '../src/components/RadialMenuOverlay';
import { getRadialView, setRadialOpen, setRadialTitle, subscribeRadial } from '../src/ui/radial/radialStore';

const html = () => renderToStaticMarkup(React.createElement(RadialMenuOverlay));

afterEach(() => {
  setRadialOpen(false);
  setRadialTitle('ORDENS DO CAPITÃO');
});

describe('radialStore', () => {
  it('começa fechado, com o título padrão', () => {
    expect(getRadialView()).toEqual({ open: false, title: 'ORDENS DO CAPITÃO' });
  });

  it('avisa só quando algo muda e para de avisar após cancelar a inscrição', () => {
    let calls = 0;
    const off = subscribeRadial(() => calls++);
    setRadialOpen(true);
    setRadialOpen(true);
    setRadialTitle('INVENTÁRIO');
    setRadialTitle('INVENTÁRIO');
    expect(calls).toBe(2);
    off();
    setRadialOpen(false);
    expect(calls).toBe(2);
  });

  it('o snapshot só troca de identidade quando muda (exigência do useSyncExternalStore)', () => {
    const a = getRadialView();
    setRadialOpen(false);
    expect(getRadialView()).toBe(a);
    setRadialOpen(true);
    expect(getRadialView()).not.toBe(a);
  });
});

describe('RadialMenuOverlay', () => {
  it('fechado: fica montado, mas escondido, com os ids que o código imperativo procura', () => {
    const out = html();
    expect(out).toContain('id="radial-orders-overlay"');
    expect(out).toContain('display:none');
    for (const id of ['radial-title', 'radial-wheel', 'gta-slices-group', 'radial-hub-top', 'radial-hub-bottom', 'radial-hub-center', 'radial-hub-desc', 'joy-right-base', 'joy-right-knob']) {
      expect(out, id).toContain(`id="${id}"`);
    }
  });

  it('aberto: aparece em flex com o título atual', () => {
    setRadialTitle('INVENTÁRIO DO EXPLORADOR');
    setRadialOpen(true);
    const out = html();
    expect(out).toContain('display:flex');
    expect(out).toContain('>INVENTÁRIO DO EXPLORADOR<');
  });
});
