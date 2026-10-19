import { archipelagoTerrain, CELL } from '../../world/archipelago';
import { GAME, SEAS } from '../../core/state';
import { groundDamage } from '../../net/protocol';

const KEEL_B = [-0.8, -1.1, -1.3, -1.35, -1.35, -1.3, -1.2, -1.0, -0.7, -0.3, 0.1];
const DRAFT_SCALE = 0.7;
const FREE_ACCEL = 1.5;
const PTS: [number, number][] = [
  [0, 5.6], [-0.5, 4.4], [0.5, 4.4], [-1.0, 2.0], [1.0, 2.0],
  [-1.2, -1.0], [1.2, -1.0], [-1.0, -3.5], [1.0, -3.5], [0, -5.6]
];

function keelAt(z: number): number {
  const f = Math.max(0, Math.min(10 - 1e-6, (z + 6) / 1.2));
  const i = Math.floor(f), t = f - i;
  return KEEL_B[i] * (1 - t) + KEEL_B[i + 1] * t;
}

export function terrainHeightSmooth(x: number, z: number): number {
  const fx = x / CELL, fz = z / CELL;
  const i = Math.floor(fx), j = Math.floor(fz);
  const tx = fx - i, tz = fz - j;
  const h = (a: number, b: number) => archipelagoTerrain.getHeight(a * CELL, b * CELL);
  return (h(i, j) * (1 - tx) + h(i + 1, j) * tx) * (1 - tz) + (h(i, j + 1) * (1 - tx) + h(i + 1, j + 1) * tx) * tz;
}

export interface GroundingInput { px: number; pz: number; hd: number; y: number; v: number; sw: number; helm: number; dt: number; }
export interface GroundingResult {
  px: number; pz: number; v: number; sw: number; rDelta: number; hrDelta: number;
  contact: boolean; stuck: boolean; impactSpeed: number; scrapeSpeed: number;
  x: number; z: number; nx: number; nz: number; keelY: number;
}

export function resolveGrounding(s: GroundingInput): GroundingResult {
  const ch = Math.cos(s.hd), sh = Math.sin(s.hd);
  const out: GroundingResult = { px: s.px, pz: s.pz, v: s.v, sw: s.sw, rDelta: 0, hrDelta: 0,
    contact: false, stuck: false, impactSpeed: 0, scrapeSpeed: 0, x: s.px, z: s.pz, nx: 0, nz: 0, keelY: s.y };

  let maxPen = 0, wSum = 0, ax = 0, az = 0, ky = 0;
  for (const [lx, lz] of PTS) {
    const wx = s.px + lx * ch + lz * sh;
    const wz = s.pz - lx * sh + lz * ch;
    const keelY = s.y + keelAt(lz) * DRAFT_SCALE;
    const pen = terrainHeightSmooth(wx, wz) - keelY;
    if (pen > 0) { ax += wx * pen; az += wz * pen; ky += keelY * pen; wSum += pen; if (pen > maxPen) maxPen = pen; }
  }
  if (wSum <= 0) return out;

  const cx = ax / wSum, cz = az / wSum;
  const gx = terrainHeightSmooth(cx + CELL, cz) - terrainHeightSmooth(cx - CELL, cz);
  const gz = terrainHeightSmooth(cx, cz + CELL) - terrainHeightSmooth(cx, cz - CELL);
  const gl = Math.hypot(gx, gz);
  let vx = s.v * sh + s.sw * ch;
  let vz = s.v * ch - s.sw * sh;
  let nx: number, nz: number;
  if (gl < 1e-3) { const vl = Math.hypot(vx, vz) || 1; nx = -vx / vl; nz = -vz / vl; }
  else { nx = -gx / gl; nz = -gz / gl; }

  const vn = vx * nx + vz * nz;
  let impact = 0;
  if (vn < 0) {
    impact = -vn;
    vx -= 1.1 * vn * nx;
    vz -= 1.1 * vn * nz;
    
    // Apply damage
    // Online a sala decide o dano (o jogo só avisa o impacto); sozinho vale a mesma conta aqui
    const damage = groundDamage(impact);
    if (damage > 0) {
      if (GAME.online) GAME.groundHit = Math.max(GAME.groundHit, impact);
      else GAME.hp = Math.max(0, GAME.hp - damage);
    }
  }

  const stuck = maxPen > 0.5;
  const mu = stuck ? 6.0 : 1.6 + maxPen * 2.0;
  const k = Math.exp(-mu * s.dt);
  const vnA = vx * nx + vz * nz;
  let tx = vx - vnA * nx, tz = vz - vnA * nz;
  const scrape = Math.hypot(tx, tz);
  tx *= k; tz *= k;
  vx = tx + vnA * nx; vz = tz + vnA * nz;

  const hm = Math.abs(s.helm);
  if (hm > 0.3) { vx += nx * FREE_ACCEL * hm * s.dt; vz += nz * FREE_ACCEL * hm * s.dt; }

  const push = Math.min(maxPen * 1.5, 3.0 * s.dt);
  const rx = cx - s.px, rz = cz - s.pz;
  out.px = s.px + nx * push; out.pz = s.pz + nz * push;
  out.v = vx * sh + vz * ch; out.sw = vx * ch - vz * sh;
  out.rDelta = Math.max(-0.5, Math.min(0.5, 0.012 * impact * (rz * nx - rx * nz)));
  out.hrDelta = Math.sin(SEAS.wt * 20) * 0.04 * Math.min(impact, 6);
  out.contact = true; out.stuck = stuck; out.impactSpeed = impact; out.scrapeSpeed = scrape;
  out.x = cx; out.z = cz; out.nx = nx; out.nz = nz; out.keelY = ky / wSum;
  return out;
}
