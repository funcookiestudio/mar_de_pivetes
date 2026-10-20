import { execSync } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildDefines, commitCountFromGitHub, readBuildInfo } from '../buildInfo.config';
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

  it('usa o commit quando o número é desconhecido mas o commit é conhecido', () => {
    expect(formatBuildLabel({ ...sample, number: 0 })).toBe(`B.${sample.sha}`);
  });

  it('mostra B.dev só quando nem número nem commit são conhecidos', () => {
    expect(formatBuildLabel({ ...sample, number: 0, sha: 'dev' })).toBe('B.dev');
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

describe('buildInfo.config: hospedagem sem .git (Railway)', () => {
  const env = { RAILWAY_GIT_REPO_OWNER: 'o', RAILWAY_GIT_REPO_NAME: 'r', RAILWAY_GIT_COMMIT_SHA: 'abc1234def' };

  it('lê a última página do cabeçalho Link como contagem de commits', () => {
    const headers = 'HTTP/2 200\r\nlink: <https://api.github.com/repositories/1/commits?sha=abc&per_page=1&page=2>; rel="next", <https://api.github.com/repositories/1/commits?sha=abc&per_page=1&page=61>; rel="last"\r\n';
    expect(commitCountFromGitHub(env, () => headers)).toBe(61);
  });

  it('sem paginação o histórico tem 1 commit; erro ou variáveis ausentes dão null', () => {
    expect(commitCountFromGitHub(env, () => 'HTTP/2 200\r\n')).toBe(1);
    expect(commitCountFromGitHub(env, () => 'HTTP/2 404\r\n')).toBeNull();
    expect(commitCountFromGitHub(env, () => { throw new Error('sem rede'); })).toBeNull();
    expect(commitCountFromGitHub({}, () => 'HTTP/2 200\r\n')).toBeNull();
  });

  it('diz o motivo quando não consegue contar (o log da build explica o selo B.hash)', () => {
    const why: string[] = [];
    commitCountFromGitHub({}, () => '', (w) => why.push(w));
    commitCountFromGitHub(env, () => 'HTTP/2 404\r\n', (w) => why.push(w));
    commitCountFromGitHub({ ...env, GITHUB_TOKEN: 'x' }, () => 'HTTP/2 401\r\n', (w) => why.push(w));
    commitCountFromGitHub(env, () => { throw new Error('sem rede'); }, (w) => why.push(w));
    expect(why[0]).toContain('RAILWAY_GIT_REPO_OWNER');
    expect(why[1]).toContain('HTTP 404');
    expect(why[1]).toContain('GITHUB_TOKEN');
    expect(why[2]).toContain('HTTP 401');
    expect(why[2]).toContain('confira');
    expect(why[3]).toContain('sem rede');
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
