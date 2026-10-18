/**
 * Tempo de GPU por quadro com EXT_disjoint_timer_query_webgl2: uma consulta para o passe das nuvens e outra para o
 * desenho da cena (sombras incluídas). Só mede com `enabled` (painel de FPS aberto) ou `burst` (rajada do histórico);
 * fora disso, `begin`/`end` só testam um booleano. As respostas chegam alguns quadros depois: `poll` junta as prontas e publica médias a cada 0,5 s.
 */

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export type GpuLabel = 'cloud' | 'main';

const MAX_PENDING = 48;

class GpuTimer {
  enabled = false;
  /** Rajada do histórico (`perfHistory`): mede por ~1,5 s antes de cada amostra de 10 s, com o painel fechado. */
  burst = false;
  private gl: WebGL2RenderingContext | null = null;
  private ext: TimerExt | null = null;
  private probed = false;
  private pool: WebGLQuery[] = [];
  private pending: Array<{ q: WebGLQuery; label: GpuLabel }> = [];
  private active: { q: WebGLQuery; label: GpuLabel } | null = null;
  private sum: Record<GpuLabel, number> = { cloud: 0, main: 0 };
  private count: Record<GpuLabel, number> = { cloud: 0, main: 0 };
  private lastPublish = 0;
  /** Médias (ms) da última janela; `null` até haver medida. */
  result: { cloud: number; main: number; total: number } | null = null;

  /** Guarda o contexto; a extensão só é pedida na primeira medição. */
  attach(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl : null;
    this.probed = false;
    this.ext = null;
    // Consultas do contexto anterior não valem no novo (troca do renderizador ao mudar o antialiasing)
    this.pool = [];
    this.pending = [];
    this.active = null;
  }

  /** A extensão existe neste navegador? */
  available(): boolean {
    if (!this.probed) {
      this.probed = true;
      this.ext = (this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null) ?? null;
    }
    return !!this.ext;
  }

  begin(label: GpuLabel): void {
    if ((!this.enabled && !this.burst) || this.active || !this.available()) return;
    const gl = this.gl!;
    if (this.pending.length >= MAX_PENDING) return; // GPU sem responder: não empilha consultas
    const q = this.pool.pop() ?? gl.createQuery();
    if (!q) return;
    gl.beginQuery(this.ext!.TIME_ELAPSED_EXT, q);
    this.active = { q, label };
  }

  end(): void {
    if (!this.active) return;
    this.gl!.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** Recolhe as consultas prontas (em ordem) e, a cada 0,5 s, publica as médias. */
  poll(now: number): void {
    if (!this.gl || !this.ext || (!this.enabled && !this.burst && !this.pending.length)) return;
    const gl = this.gl;
    // Disjunção (GPU trocou de frequência, aba escondida...): as medidas em voo não valem
    const disjoint = !!gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const p = this.pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) {
        this.sum[p.label] += Number(gl.getQueryParameter(p.q, gl.QUERY_RESULT)) / 1e6;
        this.count[p.label]++;
      }
      this.pool.push(p.q);
    }
    if (now - this.lastPublish < 500) return;
    this.lastPublish = now;
    if (!this.count.main && !this.count.cloud) return;
    const avg = (l: GpuLabel) => (this.count[l] ? this.sum[l] / this.count[l] : 0);
    const cloud = avg('cloud');
    const main = avg('main');
    this.result = { cloud, main, total: cloud + main };
    this.sum.cloud = this.sum.main = this.count.cloud = this.count.main = 0;
  }
}

export const gpuTimer = new GpuTimer();
