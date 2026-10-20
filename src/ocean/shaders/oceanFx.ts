import type { DebugToggle } from '../../core/debugProfiler';

/**
 * Partes do shader do mar que o painel de FPS liga e desliga uma a uma (isolar o custo de cada pedaço). Um só uniforme
 * inteiro (`uOff`, bits das partes DESLIGADAS) controla todas: ligar ou desligar não recompila nada, só pula o trecho.
 */
export const OCEAN_FX = {
  oceanFoam: 1,
  oceanWake: 2,
  oceanShore: 4,
  oceanSwimFoam: 8,
  oceanShallow: 16,
  oceanSss: 32,
  oceanCloud: 64,
  oceanRefl: 128,
  oceanSpec: 256,
  oceanTint: 512,
  oceanDiffuse: 1024,
  oceanScatter: 2048,
  oceanSunFog: 4096,
} as const satisfies Partial<Record<DebugToggle, number>>;

export type OceanFxKey = keyof typeof OCEAN_FX;

export const OCEAN_FX_KEYS = Object.keys(OCEAN_FX) as OceanFxKey[];

/** Bits das partes desligadas, para o uniforme `uOff`. */
export function oceanOffMask(flags: Record<OceanFxKey, boolean>): number {
  let m = 0;
  for (const k of OCEAN_FX_KEYS) if (!flags[k]) m |= OCEAN_FX[k];
  return m;
}

/** Constantes GLSL `FX_*` com os mesmos bits (uma só fonte para CPU e GPU). */
export const OCEAN_FX_GLSL = OCEAN_FX_KEYS.map((k) => `const int FX_${k.slice(5).toUpperCase()} = ${OCEAN_FX[k]};`).join('\n');
