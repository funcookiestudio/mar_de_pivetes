/**
 * Progresso da tela de carregamento, só com trabalho medido (nada de cronômetro):
 *
 * 1. `world`: os primeiros quadros (ilha, peixes, terreno e luzes nascem neles), contados um a um;
 * 2. `collect`: a coleta dos materiais, dividida em lotes (a cena e cada amostra, com sombra ligada e desligada);
 * 3. `link`: programas WebGL prontos sobre os que existem (com KHR_parallel_shader_compile o navegador diz sem
 *    travar); sem a extensão, os lotes cuja compilação terminou;
 * 4. `final`: o quadro com tudo compilado antes de mostrar o jogo.
 *
 * Cada etapa ocupa uma fatia fixa da barra e as etapas vêm em ordem, então a barra nunca volta.
 */
export type WarmupStage = 'world' | 'collect' | 'link' | 'final';

export interface LoadingState {
  stage: WarmupStage;
  /** 0..1 da barra. */
  frac: number;
  label: string;
  /** Contagem da etapa ("12/40 programas"), quando houver. */
  detail?: string;
}

const STAGES: readonly WarmupStage[] = ['world', 'collect', 'link', 'final'];
const WEIGHT: Record<WarmupStage, number> = { world: 0.1, collect: 0.3, link: 0.55, final: 0.05 };

export const STAGE_LABEL: Record<WarmupStage, string> = {
  world: 'Erguendo as ilhas…',
  collect: 'Juntando os materiais…',
  link: 'Preparando shaders…',
  final: 'Içando as velas…'
};

/** Fração (0..1) de `done` sobre `total`, protegida contra total 0 e contagens fora do intervalo. */
export function ratio(done: number, total: number): number {
  if (!(total > 0)) return 1;
  return Math.min(1, Math.max(0, done / total));
}

/** Barra inteira (0..1) estando em `stage` com `inStage` (0..1) dela feito. */
export function warmupFraction(stage: WarmupStage, inStage: number): number {
  let f = 0;
  for (const s of STAGES) {
    if (s === stage) return Math.min(1, f + WEIGHT[s] * Math.min(1, Math.max(0, inStage)));
    f += WEIGHT[s];
  }
  return 1;
}

/** Estado da tela em `stage`, com `done` de `total` feitos (e a contagem escrita em `unit`, se dada). */
export function loadingState(stage: WarmupStage, done: number, total: number, unit?: string): LoadingState {
  return {
    stage,
    frac: warmupFraction(stage, ratio(done, total)),
    label: STAGE_LABEL[stage],
    detail: unit && total > 0 ? `${Math.min(Math.max(0, done), total)}/${total} ${unit}` : undefined
  };
}

/** Programas prontos sobre o total (só chame com a extensão de compilação paralela: sem ela `isReady` trava). */
export function countReady(programs: readonly { isReady(): boolean }[]): { ready: number; total: number } {
  let ready = 0;
  for (const p of programs) if (p.isReady()) ready++;
  return { ready, total: programs.length };
}
