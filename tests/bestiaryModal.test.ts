// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { BestiaryModal } from '../src/components/BestiaryModal';
import { GAME } from '../src/core/state';
import { bestiaryStore } from '../src/ui/bestiaryStore';
import { BESTIARY_SPECIES } from '../src/ui/svgIcons';

const html = () => renderToStaticMarkup(React.createElement(BestiaryModal));

afterEach(() => {
  bestiaryStore.close();
  GAME.discoveredSpecies = [];
});

describe('bestiaryStore', () => {
  it('notifica só quando o estado muda e permite cancelar a inscrição', () => {
    let calls = 0;
    const off = bestiaryStore.subscribe(() => calls++);
    bestiaryStore.open();
    bestiaryStore.open();
    bestiaryStore.close();
    expect(calls).toBe(2);
    off();
    bestiaryStore.open();
    expect(calls).toBe(2);
  });
});

describe('BestiaryModal', () => {
  it('não renderiza nada enquanto fechado', () => {
    expect(html()).toBe('');
  });

  it('mostra uma carta por espécie, com as não descobertas ocultas', () => {
    GAME.discoveredSpecies = [0];
    bestiaryStore.open();
    const out = html();
    expect(out.match(/class="pn cd/g)).toHaveLength(BESTIARY_SPECIES.length);
    expect(out.match(/pn cd u/g)).toHaveLength(BESTIARY_SPECIES.length - 1);
    expect(out).toContain(BESTIARY_SPECIES[0][0]);
    expect(out).not.toContain(BESTIARY_SPECIES[1][0]);
  });
});
