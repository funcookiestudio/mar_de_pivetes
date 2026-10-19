import { wrapDelta } from '../../core/torus';
import type { Faction } from '../../net/faction';
import { FACTION_HOME } from './berths';
import { LAYOUT } from './layout';

/** Marcadores de ilhas da bússola: contas puras (sem React, sem 3D) e descoberta guardada no aparelho. */

export type IslandId = keyof typeof LAYOUT;
export const ISLAND_IDS = Object.keys(LAYOUT) as IslandId[];
export const ISLAND_NAMES: Record<IslandId, string> = {
  kraken: 'Kraken', pirate: 'Pirata', marinha: 'Marinha', caveira: 'Caveira', lua: 'Lua', volcano: 'Vulcão',
};

/** Distância (m) em que a ilha passa a ser conhecida. */
export const DISCOVERY_RADIUS = 600;
/** A ilha só aparece na bússola a até tantos metros (mais longe ficaria poluindo o anel). */
export const SHOW_RADIUS = 400;
/** No máximo tantas ilhas na bússola. */
export const MAX_MARKS = 5;
export const DISCOVERED_KEY = 'mar-de-pivetes:discovered';

/** O próprio navio na bússola de quem está fora dele. */
export const SHIP_MARK = 'ship';
export interface IslandMark {
  id: IslandId | typeof SHIP_MARK;
  /** Rumo da ilha em relação à proa, graus em [-180, 180). */
  bearing: number;
  /** Distância (m) pelo caminho mais curto do toro. */
  distance: number;
  /** Texto da distância: exata (m/km) se descoberta, faixa grossa se não. */
  band: string;
  discovered: boolean;
}

export function distanceLabel(d: number, discovered: boolean): string {
  if (discovered) return d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`;
  if (d < 1000) return '< 1 km';
  if (d < 2000) return '~1–2 km';
  if (d < 4000) return '~2–4 km';
  return '> 4 km';
}

/** Ilhas a até `SHOW_RADIUS`, da mais perto para a mais longe (até `MAX_MARKS`), com rumo relativo à proa (`headingRad`; proa = (sin hd, cos hd)). */
export function islandBearings(shipX: number, shipZ: number, headingRad: number, discovered: ReadonlySet<string>): IslandMark[] {
  return allBearings(shipX, shipZ, headingRad, discovered).filter((m) => m.distance <= SHOW_RADIUS).slice(0, MAX_MARKS);
}

/** Todas as ilhas, da mais perto para a mais longe, sem o corte por distância. */
export function allBearings(shipX: number, shipZ: number, headingRad: number, discovered: ReadonlySet<string>): IslandMark[] {
  const out: IslandMark[] = ISLAND_IDS.map((id) => {
    const dx = wrapDelta(shipX, LAYOUT[id].x), dz = wrapDelta(shipZ, LAYOUT[id].z);
    const distance = Math.hypot(dx, dz);
    let b = ((Math.atan2(dx, dz) - headingRad) * 180) / Math.PI;
    b = b - 360 * Math.floor((b + 180) / 360);
    const d = discovered.has(id);
    return { id, bearing: b, distance, band: distanceLabel(distance, d), discovered: d };
  });
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

/** Marcador do próprio navio visto de (x, z), a qualquer distância (rumo relativo à proa `headingRad`, como as ilhas). */
export function shipMark(x: number, z: number, shipX: number, shipZ: number, headingRad: number): IslandMark {
  const dx = wrapDelta(x, shipX), dz = wrapDelta(z, shipZ);
  const distance = Math.hypot(dx, dz);
  let b = ((Math.atan2(dx, dz) - headingRad) * 180) / Math.PI;
  b = b - 360 * Math.floor((b + 180) / 360);
  return { id: SHIP_MARK, bearing: b, distance, band: distanceLabel(distance, true), discovered: true };
}

/** Ilhas que nascem descobertas: o posto pirata e o da própria facção. */
export function initialDiscovered(faction: Faction): Set<string> {
  return new Set(['pirate', FACTION_HOME[faction].id]);
}

export function loadDiscovered(faction: Faction): Set<string> {
  const s = initialDiscovered(faction);
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DISCOVERED_KEY) ?? '[]');
    if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string' && id in LAYOUT) s.add(id);
  } catch { /* guardado corrompido ou sem acesso: só os iniciais */ }
  return s;
}

export function saveDiscovered(s: ReadonlySet<string>): void {
  try { localStorage.setItem(DISCOVERED_KEY, JSON.stringify([...s])); } catch { /* sem armazenamento */ }
}

/** Marca como descobertas as ilhas a ≤ `DISCOVERY_RADIUS` de algum dos pontos. Devolve true se algo novo entrou. */
export function discoverNear(s: Set<string>, pts: readonly { x: number; z: number }[]): boolean {
  let added = false;
  for (const id of ISLAND_IDS) {
    if (s.has(id)) continue;
    for (const p of pts) {
      if (Math.hypot(wrapDelta(p.x, LAYOUT[id].x), wrapDelta(p.z, LAYOUT[id].z)) <= DISCOVERY_RADIUS) { s.add(id); added = true; break; }
    }
  }
  return added;
}

/** Mudou o que se vê? Rumo ≥ 1°, ou outra ilha/ordem/texto/estado de descoberta. */
export function marksChanged(prev: readonly IslandMark[] | undefined, next: readonly IslandMark[]): boolean {
  if (!prev || prev.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) {
    const a = prev[i], b = next[i];
    if (a.id !== b.id || a.band !== b.band || a.discovered !== b.discovered) return true;
    const d = Math.abs(a.bearing - b.bearing);
    if (Math.min(d, 360 - d) >= 1) return true;
  }
  return false;
}

/** Rumo (graus, como a proa do navio) de quem olha com a guinada `yaw` da câmera em 1ª pessoa: ela olha para −Z com guinada 0. */
export function viewHeadingDeg(yaw: number): number {
  return ((yaw + Math.PI) * 180) / Math.PI;
}
