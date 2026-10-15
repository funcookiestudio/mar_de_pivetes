/** Espécies já pescadas (índices do Bestiário), guardadas no aparelho para não se perderem ao recarregar. */
const STORAGE_KEY = 'pirate_discovered_species_v1';

export function parseDiscoveredSpecies(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: number[] = [];
    for (const v of parsed) if (Number.isInteger(v) && v >= 0 && !out.includes(v)) out.push(v);
    return out;
  } catch {
    return [];
  }
}

export function loadDiscoveredSpecies(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    return parseDiscoveredSpecies(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveDiscoveredSpecies(list: readonly number[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // armazenamento indisponível (modo privado, cheio): segue sem salvar
  }
}
