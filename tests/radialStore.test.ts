// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { RadialMenuOverlay } from '../src/components/RadialMenuOverlay';
import { getRadialView, setRadialOpen, setRadialScene, setRadialTitle, subscribeRadial } from '../src/ui/radial/radialStore';

const html = () => renderToStaticMarkup(React.createElement(RadialMenuOverlay));

afterEach(() => {
  setRadialOpen(false);
  setRadialScene({ title: 'ORDENS DO CAPITÃO', nodes: [], desc: 'Selecione uma ordem com o cursor ou joystick.' });
});

describe('radialStore', () => {
  it('começa fechado, com o título e o banner padrão e sem fatias', () => {
    expect(getRadialView()).toEqual({
      open: false,
      title: 'ORDENS DO CAPITÃO',
      nodes: [],
      desc: 'Selecione uma ordem com o cursor ou joystick.',
    });
  });

  it('uma nova cena troca título, árvore e banner; desc nulo mantém o banner', () => {
    const nodes = [{ tag: 'g', attrs: {}, children: [] }];
    setRadialScene({ title: 'INVENTÁRIO', nodes, desc: 'Mochila: Selecione um peixe.' });
    expect(getRadialView()).toMatchObject({ title: 'INVENTÁRIO', nodes, desc: 'Mochila: Selecione um peixe.' });
    setRadialScene({ title: 'X', nodes: [], desc: null });
    expect(getRadialView().desc).toBe('Mochila: Selecione um peixe.');
    expect(getRadialView().nodes).toEqual([]);
  });

  it('cada cena é uma publicação nova, mesmo com o mesmo título (a árvore sempre muda)', () => {
    let calls = 0;
    const off = subscribeRadial(() => calls++);
    setRadialScene({ title: 'A', nodes: [], desc: 'd' });
    setRadialScene({ title: 'A', nodes: [], desc: 'd' });
    expect(calls).toBe(2);
    off();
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
