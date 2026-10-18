/**
 * Diagnóstico do painel de FPS: troca temporária de resolução, contagem de travadas de compilação de shader e o
 * relatório de texto do botão "Copiar". A lógica pura fica aqui (testada em `perfDiag.test.ts`); a interface fica em
 * `components/perf/PerfPanel.tsx`.
 */

/** Botões de resolução de teste: fração da resolução CSS da tela, ou a nativa do aparelho (`devicePixelRatio`). */
export const RES_CHOICES = ['25', '50', '75', '100', 'nativa'] as const;
export type ResChoice = (typeof RES_CHOICES)[number];

/** PixelRatio do renderizador para uma escolha de teste. */
export function resolutionRatio(choice: ResChoice, dpr: number): number {
  if (choice === 'nativa') return Math.max(0.25, dpr || 1);
  return Number(choice) / 100;
}

/**
 * Resolução forçada pelo painel (não é salva nos Ajustes). `OceanScene` aplica no início do quadro seguinte a
 * `dirty`; `ratio` nulo volta à resolução dos Ajustes.
 */
export const resOverride: { ratio: number | null; choice: ResChoice | null; dirty: boolean } = {
  ratio: null,
  choice: null,
  dirty: false,
};

export function setResolutionOverride(choice: ResChoice | null, dpr: number): void {
  resOverride.choice = choice;
  resOverride.ratio = choice === null ? null : resolutionRatio(choice, dpr);
  resOverride.dirty = true;
}

/** O teto de FPS dos Ajustes está segurando o jogo? (FPS encostado no teto.) */
export function fpsCapLimiting(maxFps: number, fps: number): boolean {
  return maxFps > 0 && fps >= maxFps - 3;
}

/** Quadro acima disto (ms) conta como quadro longo. */
export const LONG_FRAME_MS = 100;

/**
 * Travadas de compilação: quadros em que o número de programas de shader do three subiu (compilou material novo) e
 * quadros longos (> `LONG_FRAME_MS`), com o tempo somado de cada tipo.
 */
export class StallTracker {
  programs = 0;
  compileFrames = 0;
  compileMs = 0;
  compileWorstMs = 0;
  newPrograms = 0;
  longFrames = 0;
  longMs = 0;
  /** Programas existentes quando o jogo começou (fim da pré-compilação), ou -1 antes disso. */
  programsAtStart = -1;
  /** Programas compilados depois do começo do jogo (não zera com `reset`): o ideal é ficar em 0. */
  get compiledSinceStart(): number {
    return this.programsAtStart < 0 ? 0 : Math.max(0, this.programs - this.programsAtStart);
  }
  private started = false;

  /** O jogo começou (a tela de carregamento saiu): conta daqui em diante os programas compilados no meio do jogo. */
  markStart(programs: number): void {
    this.programsAtStart = programs;
    this.programs = programs;
    // As compilações da tela de carregamento não são travadas no jogo
    this.reset();
  }

  /** Um quadro: programas existentes agora e duração dele (ms). Diz o que aconteceu, para o log. */
  observe(programs: number, frameMs: number): { compiled: number; long: boolean } {
    let compiled = 0;
    if (this.started && programs > this.programs) {
      compiled = programs - this.programs;
      this.compileFrames++;
      this.newPrograms += compiled;
      this.compileMs += frameMs;
      if (frameMs > this.compileWorstMs) this.compileWorstMs = frameMs;
    }
    this.started = true;
    this.programs = programs;
    const long = frameMs > LONG_FRAME_MS;
    if (long) {
      this.longFrames++;
      this.longMs += frameMs;
    }
    return { compiled, long };
  }

  reset(): void {
    this.compileFrames = this.compileMs = this.compileWorstMs = this.newPrograms = this.longFrames = this.longMs = 0;
  }
}

/** Informações do aparelho e da GPU lidas do contexto WebGL. */
export interface DeviceInfo {
  vendor: string;
  renderer: string;
  /** `true` quando veio de WEBGL_debug_renderer_info (nome real); senão é o nome mascarado do navegador. */
  unmasked: boolean;
  webgl: string;
  maxTexture: number;
  dpr: number;
  userAgent: string;
}

export function readDeviceInfo(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceInfo {
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const str = (v: unknown) => (typeof v === 'string' && v ? v : '?');
  const isGl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  return {
    vendor: str(gl.getParameter(dbg ? dbg.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
    renderer: str(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    unmasked: !!dbg,
    webgl: `${isGl2 ? 'WebGL 2' : 'WebGL 1'} (${str(gl.getParameter(gl.VERSION))})`,
    maxTexture: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0,
    dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '?',
  };
}

/** Tudo o que entra no relatório de texto do botão "Copiar". */
export interface DiagReportInput {
  when: string;
  fps: number;
  avgMs: number;
  updMs: number;
  renMs: number;
  calls: number;
  triangles: number;
  programs: number;
  textures: number;
  geometries: number;
  device: DeviceInfo | null;
  canvasCss: [number, number];
  buffer: [number, number];
  pixelRatio: number;
  /** Escala efetiva da resolução dinâmica (1 = a dos Ajustes); nulo se desligada ou pausada. */
  dynScale?: number | null;
  resChoice: ResChoice | null;
  cloudScale: number;
  settings: Record<string, string | number | boolean>;
  maxFps: number;
  flags: Record<string, boolean>;
  gpu: { cloud: number; main: number; total: number } | null;
  gpuNote: string;
  stalls: StallTracker;
  systems: Array<[string, number, number]>;
  csv: string;
  log: string;
  /** Histórico de 10 s e tempo fora do loop (`historyReport.ts`), já em texto. */
  history?: string;
}

const f1 = (n: number) => n.toFixed(1);

/** Relatório num bloco só, para colar numa conversa: resumo, aparelho, ajustes, chaves, GPU, travadas, sistemas e CSV. */
export function buildDiagReport(r: DiagReportInput): string {
  const d = r.device;
  const off = Object.entries(r.flags).filter(([, v]) => !v).map(([k]) => k);
  const L: string[] = [
    `=== Diagnóstico de desempenho (${r.when}) ===`,
    `FPS ${r.fps} | quadro ${f1(r.avgMs)} ms | CPU upd ${f1(r.updMs)} ms / ren ${f1(r.renMs)} ms`,
    `Draw calls ${r.calls} | triângulos ${r.triangles} | programas ${r.programs} | texturas ${r.textures} | geometrias ${r.geometries}`,
    '--- Aparelho ---',
    d ? `GPU: ${d.renderer} | fabricante: ${d.vendor}${d.unmasked ? '' : ' (nome mascarado)'}` : 'GPU: ?',
    d ? `${d.webgl} | textura máx ${d.maxTexture} | devicePixelRatio ${d.dpr}` : '',
    d ? `UA: ${d.userAgent}` : '',
    `Tela CSS ${r.canvasCss[0]}x${r.canvasCss[1]} | buffer ${r.buffer[0]}x${r.buffer[1]} px | pixelRatio ${r.pixelRatio.toFixed(2)}` +
      (r.resChoice ? ` (teste: ${r.resChoice === 'nativa' ? 'nativa' : r.resChoice + '%'})` : ' (dos Ajustes)'),
    r.dynScale != null ? `Resolução dinâmica: escala efetiva ${Math.round(r.dynScale * 100)}% dos Ajustes` : '',
    `Nuvens em ${Math.round(r.cloudScale * 100)}% da resolução`,
    '--- Ajustes ---',
    Object.entries(r.settings).map(([k, v]) => `${k}=${v}`).join(' | '),
    `Teto de FPS: ${r.maxFps ? r.maxFps : 'sem limite'}${fpsCapLimiting(r.maxFps, r.fps) ? ' (LIMITANDO)' : ''}`,
    '--- Chaves ---',
    off.length ? `Desligadas: ${off.join(', ')}` : 'Todas ligadas',
    '--- GPU ---',
    r.gpu ? `GPU total ${f1(r.gpu.total)} ms | nuvens ${f1(r.gpu.cloud)} ms | cena ${f1(r.gpu.main)} ms` : `GPU: ${r.gpuNote}`,
    '--- Compilação de shader / quadros longos ---',
    `Programas ${r.stalls.programs} | quadros com compilação ${r.stalls.compileFrames} (+${r.stalls.newPrograms} programas, ${f1(r.stalls.compileMs)} ms, pior ${f1(r.stalls.compileWorstMs)} ms)`,
    `Compilados depois do início do jogo: ${r.stalls.programsAtStart < 0 ? 'jogo ainda carregando' : `${r.stalls.compiledSinceStart} (no início: ${r.stalls.programsAtStart})`}`,
    `Quadros > ${LONG_FRAME_MS} ms: ${r.stalls.longFrames} (${f1(r.stalls.longMs)} ms)`,
  ];
  if (r.systems.length) {
    L.push('--- Tempo por sistema (ms, atual / máx) ---');
    L.push(r.systems.map(([n, c, m]) => `${n} ${c.toFixed(2)}/${m.toFixed(2)}`).join(' | '));
  }
  if (r.history) L.push(r.history);
  L.push('--- CSV (15 s) ---', r.csv);
  if (r.log) L.push('--- Log (10 s) ---', r.log);
  return L.filter((l) => l !== '').join('\n');
}
