/**
 * Resolução dinâmica (opcional, desligada por padrão): ajusta o pixelRatio do renderizador entre `minScale × base` e
 * `base` conforme o tempo de quadro medido. Controlador puro (sem DOM nem Three): recebe tempos de quadro e a
 * configuração, devolve o pixelRatio desejado. `OceanScene` aplica o valor no início do quadro seguinte.
 */

export const DYN_MIN_SCALE_MIN = 0.5;
export const DYN_MIN_SCALE_MAX = 1.0;
export const DYN_MIN_SCALE_DEFAULT = 0.6;
export const DYN_TARGET_FPS_OPTIONS = [30, 45, 60] as const;
export const DYN_TARGET_FPS_DEFAULT = 45;

/** Janela de medição (ms): no máximo uma troca por janela. */
export const DYN_WINDOW_MS = 1000;
/** Abaixo da meta por tanto tempo (ms) antes de subir a resolução. */
export const DYN_RAISE_AFTER_MS = 3000;
/** Passo do pixelRatio a cada troca. */
export const DYN_STEP = 0.05;
/** Acima de 1,15 × meta: baixa. Abaixo de 0,8 × meta: "folga" para subir. */
export const DYN_LOWER_FACTOR = 1.15;
export const DYN_RAISE_FACTOR = 0.8;
/** Quadro maior que isto (ms) é pausa (aba escondida, travada de carregamento) e não entra na média. */
export const DYN_MAX_FRAME_MS = 1000;

export interface DynResConfig {
  enabled: boolean;
  /** pixelRatio dos Ajustes (já limitado ao teto do aparelho). */
  base: number;
  /** Fração mínima de `base` (0,5..1,0). */
  minScale: number;
  targetFps: number;
  /** Teste manual de resolução do painel de FPS ativo: o controlador pausa e não mexe em nada. */
  paused?: boolean;
}

export class DynamicResolution {
  private ratio = 0;
  private sum = 0;
  private count = 0;
  private windowMs = 0;
  private calmMs = 0;
  /** Depois de uma subida seguida de nova descida, exige mais calma antes de subir de novo. */
  private raiseAfter = DYN_RAISE_AFTER_MS;
  private lastWasRaise = false;

  /** pixelRatio atual desejado (0 antes da primeira chamada). */
  get current(): number {
    return this.ratio;
  }

  private resetWindow(): void {
    this.sum = 0;
    this.count = 0;
    this.windowMs = 0;
    this.calmMs = 0;
  }

  /** Alimenta um quadro (ms desde o quadro desenhado anterior) e devolve o pixelRatio desejado. */
  update(frameMs: number, cfg: DynResConfig): number {
    const lo = cfg.base * Math.max(DYN_MIN_SCALE_MIN, Math.min(DYN_MIN_SCALE_MAX, cfg.minScale));
    if (!cfg.enabled) {
      this.ratio = cfg.base;
      this.resetWindow();
      this.raiseAfter = DYN_RAISE_AFTER_MS;
      this.lastWasRaise = false;
      return this.ratio;
    }
    if (this.ratio <= 0) this.ratio = cfg.base;
    // Ajuste manual mudou a base ou o mínimo: mantém dentro da faixa nova
    this.ratio = Math.max(lo, Math.min(cfg.base, this.ratio));
    if (cfg.paused) {
      this.resetWindow();
      return this.ratio;
    }
    if (!(frameMs > 0) || frameMs > DYN_MAX_FRAME_MS) return this.ratio;

    this.sum += frameMs;
    this.count++;
    this.windowMs += frameMs;
    if (this.windowMs < DYN_WINDOW_MS) return this.ratio;

    const avg = this.sum / this.count;
    const span = this.windowMs;
    this.sum = 0;
    this.count = 0;
    this.windowMs = 0;
    const targetMs = 1000 / Math.max(1, cfg.targetFps);

    if (avg > targetMs * DYN_LOWER_FACTOR) {
      this.calmMs = 0;
      if (this.lastWasRaise) this.raiseAfter = DYN_RAISE_AFTER_MS * 2;
      this.lastWasRaise = false;
      this.ratio = Math.max(lo, +(this.ratio - DYN_STEP).toFixed(4));
    } else if (avg < targetMs * DYN_RAISE_FACTOR) {
      this.calmMs += span;
      if (this.calmMs >= this.raiseAfter && this.ratio < cfg.base) {
        this.ratio = Math.min(cfg.base, +(this.ratio + DYN_STEP).toFixed(4));
        this.calmMs = 0;
        this.lastWasRaise = true;
      }
    } else {
      this.calmMs = 0;
    }
    return this.ratio;
  }
}

/** Estado lido pelo painel de FPS: escala efetiva (pixelRatio aplicado ÷ base dos Ajustes). */
export const dynResState = { active: false, scale: 1, ratio: 0 };
