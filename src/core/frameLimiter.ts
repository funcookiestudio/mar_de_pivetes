/**
 * Teto de FPS: diz se o quadro de agora deve ser desenhado. O requestAnimationFrame continua no ritmo da tela; os
 * quadros que chegam cedo demais são pulados. `maxFps` 0 = sem limite.
 */
export class FrameLimiter {
  private last = -Infinity;

  constructor(public maxFps: number = 0) {}

  shouldRender(nowMs: number): boolean {
    if (!this.maxFps) {
      this.last = nowMs;
      return true;
    }
    const interval = 1000 / this.maxFps;
    const elapsed = nowMs - this.last;
    // Folga de 2 ms: o rAF oscila um pouco e um quadro de 16,5 ms não pode ser perdido com teto de 60
    if (elapsed < interval - 2) return false;
    // Mantém o compasso (sem acumular atraso); depois de uma pausa longa, recomeça daqui
    this.last = elapsed > interval * 3 ? nowMs : this.last + interval;
    return true;
  }
}
