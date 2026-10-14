import { execSync } from 'node:child_process';

export interface BuildInfo {
  /** Número da build: contagem de commits do histórico. Sobe a cada atualização. 0 se o git não estiver disponível. */
  number: number;
  /** Hash curto do commit. */
  sha: string;
  /** Data do último commit (ISO 8601). */
  date: string;
  /** Há alterações ainda não commitadas na árvore de trabalho. */
  dirty: boolean;
}

function git(args: string): string | null {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
}

/** Lê do git os dados da build atual. Usado pelo Vite (`define`) para embutir o número no jogo. */
export function readBuildInfo(): BuildInfo {
  const count = Number(git('rev-list --count HEAD'));
  return {
    number: Number.isInteger(count) && count > 0 ? count : 0,
    sha: git('rev-parse --short HEAD') ?? 'dev',
    date: git('log -1 --format=%cI') ?? '',
    dirty: (git('status --porcelain') ?? '') !== '',
  };
}

/** Constantes que o Vite substitui no código (`__BUILD_NUMBER__` etc.). */
export function buildDefines(info: BuildInfo = readBuildInfo()): Record<string, string> {
  return {
    __BUILD_NUMBER__: JSON.stringify(info.number),
    __BUILD_SHA__: JSON.stringify(info.sha),
    __BUILD_DATE__: JSON.stringify(info.date),
    __BUILD_DIRTY__: JSON.stringify(info.dirty),
  };
}
