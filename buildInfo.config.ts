import { execFileSync, execSync } from 'node:child_process';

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

/** Contagem de commits via API do GitHub (para hospedagens sem `.git`, como a Railway). null se não der. */
export function commitCountFromGitHub(
  env: NodeJS.ProcessEnv = process.env,
  run: (args: string[]) => string = (args) =>
    execFileSync('curl', args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).toString(),
): number | null {
  const owner = env.RAILWAY_GIT_REPO_OWNER;
  const repo = env.RAILWAY_GIT_REPO_NAME;
  const sha = env.RAILWAY_GIT_COMMIT_SHA;
  if (!owner || !repo || !sha) return null;
  try {
    const args = ['-sSI', '-H', 'Accept: application/vnd.github+json'];
    if (env.GITHUB_TOKEN) args.push('-H', `Authorization: Bearer ${env.GITHUB_TOKEN}`);
    args.push(`https://api.github.com/repos/${owner}/${repo}/commits?sha=${sha}&per_page=1`);
    const headers = run(args);
    const last = /<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/i.exec(headers);
    if (last) return Number(last[1]);
    // Sem paginação: o histórico tem um único commit.
    return /^HTTP\/\S+ 200/m.test(headers) ? 1 : null;
  } catch {
    return null;
  }
}

/**
 * Lê os dados da build atual. Ordem do número: git local; variável `BUILD_NUMBER`; API do GitHub usando as
 * variáveis `RAILWAY_GIT_*` (a Railway não envia a pasta `.git`). Sem nenhum, fica 0 (`B.dev`).
 */
export function readBuildInfo(env: NodeJS.ProcessEnv = process.env): BuildInfo {
  const gitCount = Number(git('rev-list --count HEAD'));
  const hasGit = Number.isInteger(gitCount) && gitCount > 0;
  const envCount = Number(env.BUILD_NUMBER);
  let number = hasGit ? gitCount : 0;
  if (!number && Number.isInteger(envCount) && envCount > 0) number = envCount;
  if (!number) number = commitCountFromGitHub(env) ?? 0;
  const envSha = env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7);
  return {
    number,
    sha: git('rev-parse --short HEAD') ?? envSha ?? 'dev',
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
