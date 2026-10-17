/**
 * Encontro entre navios: cada casco é uma cápsula no plano (segmento ao longo do rumo + raio). Só o navio local
 * reage — cada jogador simula o próprio navio — e é empurrado para fora do outro, perdendo a velocidade de encontro.
 */

/** Meio comprimento do segmento (m) e raio (m) da cápsula do casco. */
export const HULL_CAPSULE = { half: 4.2, radius: 1.5 };

export interface ContactShip {
  px: number;
  pz: number;
  hd: number;
  /** À vante e deriva (m/s), nas coordenadas do navio. */
  v: number;
  sw: number;
}

export interface OtherShip {
  x: number;
  z: number;
  hd: number;
  v: number;
}

/** Pontos mais próximos entre os segmentos p1–q1 e p2–q2 (no plano). */
function closest(
  p1x: number, p1z: number, q1x: number, q1z: number,
  p2x: number, p2z: number, q2x: number, q2z: number
): [number, number, number, number] {
  const d1x = q1x - p1x, d1z = q1z - p1z, d2x = q2x - p2x, d2z = q2z - p2z;
  const rx = p1x - p2x, rz = p1z - p2z;
  const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz;
  const c = d1x * rx + d1z * rz, b = d1x * d2x + d1z * d2z;
  const den = a * e - b * b;
  let s = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
  let t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
  else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
  return [p1x + d1x * s, p1z + d1z * s, p2x + d2x * t, p2z + d2z * t];
}

/** Empurra `me` para fora dos outros navios. Devolve a maior velocidade de encontro (0 sem contato). */
export function resolveShipContact(me: ContactShip, others: Iterable<OtherShip>): number {
  const { half, radius } = HULL_CAPSULE;
  const min = radius * 2;
  let impact = 0;
  for (const o of others) {
    if (Math.abs(o.x - me.px) > half * 2 + min || Math.abs(o.z - me.pz) > half * 2 + min) continue;
    const ch = Math.cos(me.hd), sh = Math.sin(me.hd);
    const oc = Math.cos(o.hd), os = Math.sin(o.hd);
    const [ax, az, bx, bz] = closest(
      me.px - sh * half, me.pz - ch * half, me.px + sh * half, me.pz + ch * half,
      o.x - os * half, o.z - oc * half, o.x + os * half, o.z + oc * half
    );
    let nx = ax - bx, nz = az - bz;
    let d = Math.hypot(nx, nz);
    if (d >= min) continue;
    if (d < 1e-4) {
      // Cascos cruzados: sai pela linha entre os centros (ou pelo lado, se coincidem)
      nx = me.px - o.x; nz = me.pz - o.z;
      const l = Math.hypot(nx, nz);
      if (l > 1e-4) { nx /= l; nz /= l; } else { nx = ch; nz = -sh; }
      d = 0;
    } else {
      nx /= d; nz /= d;
    }
    me.px += nx * (min - d);
    me.pz += nz * (min - d);
    // Velocidade relativa na direção do encontro: tira o que entra (com um pouco de ricochete)
    let vx = me.v * sh + me.sw * ch;
    let vz = me.v * ch - me.sw * sh;
    const rel = (vx - o.v * os) * nx + (vz - o.v * oc) * nz;
    if (rel < 0) {
      vx -= 1.2 * rel * nx;
      vz -= 1.2 * rel * nz;
      impact = Math.max(impact, -rel);
      me.v = vx * sh + vz * ch;
      me.sw = vx * ch - vz * sh;
    }
  }
  return impact;
}
