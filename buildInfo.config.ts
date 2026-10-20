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
  /** Recebe o motivo quando não dá para contar (vai para o log da build: sem isso a falha é silenciosa e o selo vira `B.hash`). */
  onFail: (why: string) => void = () => {},
): number | null {
  const owner = env.RAILWAY_GIT_REPO_OWNER;
  const repo = env.RAILWAY_GIT_REPO_NAME;
  const sha = env.RAILWAY_GIT_COMMIT_SHA;
  if (!owner || !repo || !sha) {
    const missing = ['RAILWAY_GIT_REPO_OWNER', 'RAILWAY_GIT_REPO_NAME', 'RAILWAY_GIT_COMMIT_SHA'].filter((k) => !env[k]);
    onFail(`faltam variáveis da Railway: ${missing.join(', ')}`);
    return null;
  }
  try {
    const args = ['-sSI', '-H', 'Accept: application/vnd.github+json'];
    if (env.GITHUB_TOKEN) args.push('-H', `Authorization: Bearer ${env.GITHUB_TOKEN}`);
    args.push(`https://api.github.com/repos/${owner}/${repo}/commits?sha=${sha}&per_page=1`);
    const headers = run(args);
    const last = /<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/i.exec(headers);
    if (last) return Number(last[1]);
    // Sem paginação: o histórico tem um único commit.
    if (/^HTTP\/\S+ 200/m.test(headers)) return 1;
    const status = /^HTTP\/\S+ (\d+)/m.exec(headers)?.[1] ?? '?';
    onFail(`a API do GitHub respondeu HTTP ${status}${env.GITHUB_TOKEN ? ' (confira se o GITHUB_TOKEN vale e lê este repositório)' : ' (repositório privado precisa da variável GITHUB_TOKEN, somente leitura)'}`);
    return null;
  } catch (e) {
    onFail(`a chamada ao GitHub falhou: ${e instanceof Error ? e.message : String(e)}`);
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
  if (!number) {
    number = commitCountFromGitHub(env, undefined, (why) => console.warn(`[build] número da build indisponível: ${why}. O selo mostra B.<hash> (alternativa: defina BUILD_NUMBER).`)) ?? 0;
  }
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
