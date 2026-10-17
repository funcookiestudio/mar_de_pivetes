/**
 * Valores ajustáveis em tempo real pelo painel de debug (F4): velocidades, pulo, balanço dos passos e brilho do mar.
 * O jogo lê `TUNING` a cada quadro; o painel mexe nele e guarda no navegador. Os `def` são os valores do jogo.
 */
export interface TuneDef {
  key: string;
  label: string;
  group: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  def: number;
}

export const TUNE_DEFS: readonly TuneDef[] = [
  { key: 'walkSpeed', label: 'Caminhar (ilha)', group: 'Velocidade', unit: 'm/s', min: 0.5, max: 8, step: 0.05, def: 2.75 },
  { key: 'runSpeed', label: 'Correr (ilha)', group: 'Velocidade', unit: 'm/s', min: 1, max: 14, step: 0.05, def: 4.75 },
  { key: 'swimSpeed', label: 'Nadar', group: 'Velocidade', unit: 'm/s', min: 0.3, max: 6, step: 0.05, def: 2.1 },
  { key: 'swimFastSpeed', label: 'Nadar rápido', group: 'Velocidade', unit: 'm/s', min: 0.5, max: 10, step: 0.05, def: 3.75 },
  { key: 'shipWalkSpeed', label: 'Andar no navio', group: 'Velocidade', unit: 'm/s', min: 0.5, max: 8, step: 0.05, def: 2.4 },
  { key: 'shipRunSpeed', label: 'Correr no navio', group: 'Velocidade', unit: 'm/s', min: 1, max: 12, step: 0.05, def: 4.25 },
  { key: 'jumpLand', label: 'Pulo (sair da água / ilha)', group: 'Pulo', unit: 'm/s', min: 1, max: 12, step: 0.05, def: 4.5 },
  { key: 'jumpShip', label: 'Pulo (convés)', group: 'Pulo', unit: 'm/s', min: 1, max: 12, step: 0.05, def: 5.15 },
  { key: 'gravityLand', label: 'Gravidade (ilha)', group: 'Pulo', unit: 'm/s²', min: 4, max: 40, step: 0.5, def: 16 },
  { key: 'gravityShip', label: 'Gravidade (convés)', group: 'Pulo', unit: 'm/s²', min: 4, max: 40, step: 0.5, def: 11 },
  { key: 'bobHeight', label: 'Altura do balanço', group: 'Balanço dos passos', unit: 'm', min: 0, max: 0.15, step: 0.0025, def: 0.035 },
  { key: 'bobRoll', label: 'Inclinação lateral', group: 'Balanço dos passos', unit: 'rad', min: 0, max: 0.05, step: 0.0005, def: 0.01 },
  { key: 'bobPitch', label: 'Aceno para baixo', group: 'Balanço dos passos', unit: 'rad', min: 0, max: 0.03, step: 0.0005, def: 0.006 },
  { key: 'bobFreq', label: 'Ritmo (ciclos por metro)', group: 'Balanço dos passos', unit: '', min: 0.5, max: 5, step: 0.1, def: 2.4 },
  { key: 'flatWater', label: 'Estilo: 1 = low poly (triângulos), 0 = liso', group: 'Mar', unit: '', min: 0, max: 1, step: 1, def: 1 },
  { key: 'specGain', label: 'Brilho do sol na água', group: 'Mar', unit: '', min: 0, max: 6, step: 0.1, def: 2.2 },
  { key: 'specPow', label: 'Nitidez do brilho', group: 'Mar', unit: '', min: 20, max: 600, step: 10, def: 260 },
  { key: 'reflK', label: 'Força do reflexo do céu', group: 'Mar', unit: 'x', min: 0, max: 2, step: 0.05, def: 1 },
  { key: 'slopeK', label: 'Inclinação das ondas (relevo da luz)', group: 'Mar', unit: 'x', min: 0, max: 3, step: 0.05, def: 1 },
];

export const TUNING: Record<string, number> = Object.fromEntries(TUNE_DEFS.map((d) => [d.key, d.def]));

const KEY = 'mar-de-pivetes.tuning.v1';
const listeners = new Set<() => void>();

function load(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const d of TUNE_DEFS) {
      const v = saved[d.key];
      if (typeof v === 'number' && Number.isFinite(v)) TUNING[d.key] = Math.min(d.max, Math.max(d.min, v));
    }
  } catch {
    // sem localStorage ou JSON ruim: fica nos valores do jogo
  }
}
load();

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(TUNING));
  } catch {
    // sem localStorage: o ajuste vale só nesta sessão
  }
}

export function setTuning(key: string, value: number): void {
  const d = TUNE_DEFS.find((t) => t.key === key);
  if (!d || !Number.isFinite(value)) return;
  TUNING[key] = Math.min(d.max, Math.max(d.min, value));
  save();
  listeners.forEach((l) => l());
}

export function resetTuning(): void {
  for (const d of TUNE_DEFS) TUNING[d.key] = d.def;
  save();
  listeners.forEach((l) => l());
}

export function subscribeTuning(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Só o que difere do jogo, em JSON legível: é o que o painel copia para colar na conversa. */
export function tuningChanges(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of TUNE_DEFS) if (Math.abs(TUNING[d.key] - d.def) > 1e-9) out[d.key] = +TUNING[d.key].toFixed(4);
  return out;
}
