import { archipelagoTerrain, CELL, MIN_HEIGHT, MAX_HEIGHT } from '../../archipelago';
import { baseH } from '../heightField';
import type { GroundingResult } from '../../../ship/physics/grounding';
import { Audio } from '../../../core/audio';

const SAND_MAX_BASE = 3.0;
const MAX_DEPTH = 0.30;
let impactCd = 0, scrapeCd = 0;

function dig(g: GroundingResult, depth: number, radius: number): void {
  const floorY = g.keelY - 0.1;
  archipelagoTerrain.modifyArea(g.x, g.z, radius, (i, j, r) => {
    if (r >= 1) return;
    const f = Math.pow(1 - r * r, 2);
    const e = archipelagoTerrain.getEdit(i, j, true)!;
    const b = baseH(i * CELL, j * CELL);
    const cur = b + e[0];
    if (cur <= floorY) return;
    const target = Math.max(cur - depth * f, floorY);
    e[0] = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, target)) - b;
    e[1] = Math.min(1, e[1] + f * 0.4);
  });
}

export function onShipGrounding(g: GroundingResult, dt: number): void {
  impactCd = Math.max(0, impactCd - dt);
  scrapeCd = Math.max(0, scrapeCd - dt);
  if (baseH(g.x, g.z) >= SAND_MAX_BASE) return;
  if (g.impactSpeed > 1.0 && impactCd <= 0) {
    impactCd = 0.4;
    dig(g, Math.min(MAX_DEPTH, 0.05 + 0.03 * g.impactSpeed), 1.2 + 0.05 * g.impactSpeed);
    archipelagoTerrain.emitDirt(g.x, g.keelY, g.z, Math.round(4 + 1.5 * g.impactSpeed), 3 + g.impactSpeed);
    Audio.play('dig', { k: Math.min(1, 0.4 + 0.1 * g.impactSpeed) });
  } else if (g.scrapeSpeed > 0.6 && scrapeCd <= 0) {
    scrapeCd = 0.25;
    dig(g, 0.03, 1.0);
    archipelagoTerrain.emitDirt(g.x, g.keelY, g.z, 2, 2);
  }
}
