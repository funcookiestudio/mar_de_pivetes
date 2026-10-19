import type { IUniform } from 'three';

/**
 * Opacidade da água vista de cima (Ajustes → Ambiente), de 0 (cristalina) a 100 (opaca como antes da água
 * transparente). Vira dois valores do shader do mar: quanto a cor da água fecha por metro de fundura e o quanto ela
 * deixa passar no máximo. Fica salva no aparelho.
 */
/** Padrão escolhido no S10+ (a escala da barra não mudou: 30% continua sendo o visual da água transparente original). */
export const WATER_OPACITY_DEFAULT = 55;
const KEY = 'mdp.waterOpacity';

/** Absorção por metro (o shader usa exp(−fundura · k)); o valor certo vem de `setWaterOpacity` logo abaixo. */
export const WATER_K: IUniform<number> = { value: 0.24 };
/** Fração máxima do fundo que aparece através da água. */
export const WATER_T: IUniform<number> = { value: 0.9 };

let opacity = WATER_OPACITY_DEFAULT;

/** Os dois valores do shader para a opacidade `o` (0–100). Em 30 dá o visual da água transparente original (k 0,24, até 90%). */
export function waterParams(o: number): { k: number; t: number } {
  const v = Math.min(100, Math.max(0, o));
  const k = 0.04 + v * (0.2 / 30);
  const t = v <= 30 ? 0.9 + ((30 - v) / 30) * 0.06 : (0.9 * (100 - v)) / 70;
  return { k, t };
}

export function getWaterOpacity(): number {
  return opacity;
}

export function setWaterOpacity(o: number, save = true): void {
  opacity = Math.round(Math.min(100, Math.max(0, o)));
  const p = waterParams(opacity);
  WATER_K.value = p.k;
  WATER_T.value = p.t;
  if (!save) return;
  try {
    localStorage.setItem(KEY, String(opacity));
  } catch {
    // Sem armazenamento (aba privada): vale só nesta sessão
  }
}

// Valor salvo da última vez
try {
  const saved = typeof localStorage !== 'undefined' ? Number(localStorage.getItem(KEY)) : NaN;
  setWaterOpacity(Number.isFinite(saved) && localStorage.getItem(KEY) !== null ? saved : WATER_OPACITY_DEFAULT, false);
} catch {
  setWaterOpacity(WATER_OPACITY_DEFAULT, false);
}
