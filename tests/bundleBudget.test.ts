import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const KB = 1024;
const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop() as string, { recursive: true, force: true });
});

/** Cria uma pasta de build falsa com os arquivos nos tamanhos pedidos (em kB) e roda o verificador. */
function run(sizes: Record<string, number>) {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
  dirs.push(dir);
  for (const [name, kb] of Object.entries(sizes)) writeFileSync(join(dir, name), 'a'.repeat(Math.round(kb * KB)));
  return spawnSync('node', ['scripts/checkBundleSize.mjs', dir], { encoding: 'utf8' });
}

const ok = {
  'index-AAAA.js': 340,
  'vendor-three-BBBB.js': 740,
  'vendor-react-CCCC.js': 220,
  'SettingsModal-DDDD.js': 40,
  'index-EEEE.css': 52,
  'caveiraBuild-FFFF.js': 15,
  'luaBuild-GGGG.js': 11,
  'volcanoBuild-HHHH.js': 11,
  'krakenBuild-IIII.js': 14,
  'marinhaBuild-JJJJ.js': 40,
};

describe('scripts/checkBundleSize', () => {
  it('passa quando todos os arquivos estão dentro do teto', () => {
    const r = run(ok);
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it('falha quando o código do jogo passa do teto', () => {
    const r = run({ ...ok, 'index-AAAA.js': 540 });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('ESTOUROU');
    expect(r.stdout).toContain('código do jogo');
  });

  it('falha quando o painel de ajustes volta a engordar', () => {
    expect(run({ ...ok, 'SettingsModal-DDDD.js': 80 }).status).toBe(1);
  });

  it('falha quando um arquivo esperado não existe (ex.: a divisão do bundle foi desfeita)', () => {
    const { 'vendor-three-BBBB.js': _removed, ...semThree } = ok;
    const r = run(semThree);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('FALTA');
  });

  it('falha quando as ilhas longe da partida voltam para o código principal', () => {
    const { 'volcanoBuild-HHHH.js': _removed, ...semVulcao } = ok;
    const r = run(semVulcao);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Vulcão');
  });
});
