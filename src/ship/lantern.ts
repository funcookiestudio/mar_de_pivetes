import type { LanternItem } from './shipTypes';

/**
 * Luz das lanternas do navio. Queda mais suave que a física (decay 2) e alcance curto: ilumina bem a cabine, o porão
 * e o convés em volta sem passar através do casco até longe.
 */
export const LANTERN = { color: 0xffad55, intensity: 5, distance: 9, decay: 1.4, glowOn: 1.25, glowOff: 0.05 };

/** Acende ou apaga uma lanterna (luz e vidro). */
export function setLantern(l: LanternItem, on: boolean): void {
  l.on = on;
  l.light.intensity = on ? LANTERN.intensity : 0;
  l.mat.emissiveIntensity = on ? LANTERN.glowOn : LANTERN.glowOff;
}
