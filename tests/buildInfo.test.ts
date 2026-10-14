import { execSync } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildDefines, readBuildInfo } from '../buildInfo.config';
import { BuildBadge } from '../src/components/BuildBadge';
import { BUILD, formatBuildDetails, formatBuildLabel } from '../src/core/buildInfo';

const sample = { number: 27, sha: 'a1fedb3', date: '2026-10-14T12:46:58-03:00', dirty: false };

describe('core/buildInfo: formatação', () => {
  it('mostra B. e o número da build', () => {
    expect(formatBuildLabel(sample)).toBe('B.27');
  });

  it('marca com * quando há alterações não commitadas', () => {
    expect(formatBuildLabel({ ...sample, dirty: true })).toBe('B.27*');
  });

  it('mostra B.dev quando o número é desconhecido (sem git)', () => {
    expect(formatBuildLabel({ ...sample, number: 0 })).toBe('B.dev');
  });

  it('o tooltip traz número, hash e data', () => {
    expect(formatBuildDetails(sample)).toBe('Build 27 · a1fedb3 · 2026-10-14');
    expect(formatBuildDetails({ ...sample, dirty: true })).toContain('alterações não commitadas');
    expect(formatBuildDetails({ ...sample, number: 0, date: '' })).toBe('Build de desenvolvimento · a1fedb3');
  });
});

describe('buildInfo.config: leitura do git', () => {
  it('o número da build é a contagem de commits do histórico', () => {
    const expected = Number(execSync('git rev-list --count HEAD').toString().trim());
    expect(readBuildInfo().number).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it('traz o hash curto do commit atual', () => {
    expect(readBuildInfo().sha).toBe(execSync('git rev-parse --short HEAD').toString().trim());
  });

  it('buildDefines serializa os valores para o Vite substituir no código', () => {
    const defines = buildDefines(sample);
    expect(defines.__BUILD_NUMBER__).toBe('27');
    expect(defines.__BUILD_SHA__).toBe('"a1fedb3"');
    expect(defines.__BUILD_DIRTY__).toBe('false');
  });

  it('os valores embutidos nos testes vêm do git (o Vite os definiu)', () => {
    expect(BUILD.number).toBe(readBuildInfo().number);
    expect(BUILD.sha).toBe(readBuildInfo().sha);
  });
});

describe('components/BuildBadge', () => {
  it('renderiza o selo com o texto da build atual', () => {
    const html = renderToStaticMarkup(React.createElement(BuildBadge));
    expect(html).toContain(formatBuildLabel(BUILD));
    expect(html).toContain('data-testid="build-badge"');
    expect(html).toContain('pointer-events-none'); // nunca intercepta toques nem cliques
  });
});
