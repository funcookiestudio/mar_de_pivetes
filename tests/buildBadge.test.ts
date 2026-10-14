// @vitest-environment happy-dom
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BuildBadge } from '../src/components/BuildBadge';

const html = () => renderToStaticMarkup(React.createElement(BuildBadge));

describe('BuildBadge', () => {
  it('fica no centro da base da tela, sem âncora à direita', () => {
    const out = html();
    expect(out).toContain('left:50%');
    expect(out).toContain('transform:translateX(-50%)');
    expect(out).toContain('bottom:max(4px, env(safe-area-inset-bottom, 0px))');
    expect(out).not.toMatch(/(^|[;"])right:/);
  });

  it('não captura cliques e mostra o rótulo da build', () => {
    const out = html();
    expect(out).toContain('pointer-events-none');
    expect(out).toContain('data-testid="build-badge"');
    expect(out).toMatch(/>B\.[^<]+</);
  });
});
