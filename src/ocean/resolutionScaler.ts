/**
 * Ajuste automático da resolução (PixelRatio) conforme o FPS.
 *
 * Princípios, em ordem de importância:
 * 1. Mudar a resolução é caro e visível (o buffer é realocado; o que estava na tela some por um quadro), então o
 *    controlador muda pouco: média de vários segundos, tempo mínimo entre trocas e poucos níveis fixos.
 * 2. Nunca oscila: se subir derruba o FPS logo em seguida, a próxima tentativa de subir espera cada vez mais.
 * 3. O que o jogador escolheu nos Ajustes é o teto; o controlador só desce abaixo dele e volta a subir até ele.
 *
 * É uma classe pura: recebe o tempo de cada quadro e devolve a nova resolução quando é para trocar. Não toca o
 * renderizador, o que permite testar com FPS simulado.
 */

export const SCALER = {
  /** Janela da média de FPS, em segundos. */
  windowSec: 3,
  /** De quanto em quanto tempo decide, em segundos. */
  decideEverySec: 0.5,
  /** Abaixo disto (média da janela) desce um nível. */
  downFps: 48,
  /** Acima disto (média da janela) por `raiseHoldSec` sobe um nível. */
  upFps: 58,
  /** Depois de uma troca, ignora este tempo de quadros (realocação do buffer, shaders novos). */
  settleSec: 1.5,
  /** Tempo mínimo entre duas trocas, em segundos. */
  cooldownSec: 4,
  /** Quanto tempo o FPS precisa ficar bom antes de tentar subir. */
  raiseHoldSec: 8,
  /** Se descer até este tempo depois de uma subida, a subida "falhou". */
  failWindowSec: 15,
  /** A cada falha, a espera para tentar subir de novo é multiplicada por isto... */
  backoffFactor: 3,
  /** ...até este máximo. */
  maxHoldSec: 300,
  /** Quadro mais longo que isto (aba em segundo plano, congelamento) não conta e zera a janela. */
  gapSec: 0.5,
  minRatio: 0.75,
  /** Níveis candidatos; os acima do teto são descartados e o próprio teto entra como último nível. */
  steps: [0.75, 1.0, 1.25, 1.5, 1.75, 2.0],
} as const;

export interface ScalerConfig {
  /** Resolução máxima (o que o jogador escolheu, limitado pelo aparelho). */
  cap: number;
  /** Resolução inicial; por padrão o teto. */
  start?: number;
}

export function buildLevels(cap: number): number[] {
  const c = Math.max(SCALER.minRatio, cap);
  const below = SCALER.steps.filter((s) => s < c - 1e-6);
  return [...below, c].map((x) => Math.round(x * 1000) / 1000);
}

export class ResolutionScaler {
  private levels: number[];
  private index: number;
  private time = 0;
  private samples: number[] = [];
  private sum = 0;
  private lastDecision = 0;
  private lastChange = -Infinity;
  private settleUntil = 0;
  private goodSince: number | null = null;
  private lastRaise: number | null = null;
  private raiseHold: number = SCALER.raiseHoldSec;

  constructor(cfg: ScalerConfig) {
    this.levels = buildLevels(cfg.cap);
    this.index = this.nearestIndex(cfg.start ?? cfg.cap);
  }

  /** Resolução atual. */
  get ratio(): number {
    return this.levels[this.index];
  }

  get cap(): number {
    return this.levels[this.levels.length - 1];
  }

  private nearestIndex(r: number): number {
    let best = 0;
    for (let i = 0; i < this.levels.length; i++) {
      if (Math.abs(this.levels[i] - r) < Math.abs(this.levels[best] - r)) best = i;
    }
    return best;
  }

  private clearWindow(): void {
    this.samples = [];
    this.sum = 0;
    this.goodSince = null;
  }

  private changed(): number {
    this.lastChange = this.time;
    this.settleUntil = this.time + SCALER.settleSec;
    this.lastDecision = this.time;
    this.clearWindow();
    return this.ratio;
  }

  /** O jogador escolheu uma resolução nos Ajustes: ela vira o teto e o ponto de partida. Devolve a nova resolução. */
  setCap(cap: number): number {
    this.levels = buildLevels(cap);
    this.index = this.levels.length - 1;
    this.raiseHold = SCALER.raiseHoldSec;
    this.lastRaise = null;
    this.changed();
    return this.ratio;
  }

  /** Aba voltou ao primeiro plano, janela mudou de tela etc.: descarta a janela de medição. */
  reset(): void {
    this.clearWindow();
    this.settleUntil = this.time + SCALER.settleSec;
  }

  /**
   * Chamar uma vez por quadro com o tempo REAL do quadro, em segundos (sem o limite usado na simulação).
   * Devolve a nova resolução quando é para trocar; senão `null`.
   */
  sample(dtSec: number): number | null {
    this.time += dtSec;
    if (dtSec > SCALER.gapSec) {
      this.reset();
      return null;
    }
    if (this.time < this.settleUntil) return null;

    this.samples.push(dtSec);
    this.sum += dtSec;
    while (this.samples.length > 1 && this.sum - this.samples[0] >= SCALER.windowSec) {
      this.sum -= this.samples.shift() as number;
    }

    if (this.time - this.lastDecision < SCALER.decideEverySec) return null;
    this.lastDecision = this.time;
    if (this.sum < SCALER.windowSec * 0.9) return null; // janela ainda curta

    // Subida bem-sucedida: passou a janela de falha sem precisar descer; a espera volta ao normal.
    if (this.lastRaise !== null && this.time - this.lastRaise > SCALER.failWindowSec) {
      this.lastRaise = null;
      this.raiseHold = SCALER.raiseHoldSec;
    }

    const fps = this.samples.length / this.sum;
    const coolingDown = this.time - this.lastChange < SCALER.cooldownSec;

    if (fps < SCALER.downFps) {
      this.goodSince = null;
      if (this.index > 0 && !coolingDown) {
        if (this.lastRaise !== null && this.time - this.lastRaise < SCALER.failWindowSec) {
          // Subir derrubou o FPS: da próxima vez, espera mais.
          this.raiseHold = Math.min(this.raiseHold * SCALER.backoffFactor, SCALER.maxHoldSec);
        }
        this.lastRaise = null;
        this.index--;
        return this.changed();
      }
      return null;
    }

    if (fps >= SCALER.upFps) {
      if (this.goodSince === null) this.goodSince = this.time;
      if (this.index < this.levels.length - 1 && !coolingDown && this.time - this.goodSince >= this.raiseHold) {
        this.index++;
        this.lastRaise = this.time;
        return this.changed();
      }
      return null;
    }

    this.goodSince = null; // faixa morta: nem desce nem acumula tempo para subir
    return null;
  }
}
