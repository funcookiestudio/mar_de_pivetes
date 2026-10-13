import { clamp, wrapA } from '../core/math';
import { SEAS, ST, WI, HM, AN, LD } from '../core/state';
import { H, getWaveDisplacement } from '../world/ocean';
import { resolveGrounding, GroundingResult } from './physics/grounding';
import { SH } from './ship';
import { Audio } from '../core/audio';
import { spawnSplash, spawnRipple } from '../world/weather';

// Matrizes de características e posições das velas
const SP: Record<string, [number, number, number]> = {
  Grande: [5.1, 3.65, 0.5],
  'Gávea': [7.9, 6.75, 0.5],
  Joanete: [9.6, 9.0, 0.5],
  Bujarrona: [7.5, 4.6, 4.5],
  Mezena: [8.55, 6.65, -4.2]
};

const SDm: Record<string, [number, number, number]> = {
  Grande: [0.2, 6.2, 1.45],
  'Gávea': [0.2, 4.8, 1.15],
  Joanete: [0.2, 3.2, 0.6],
  Bujarrona: [4.8, 1.5, 2.2],
  Mezena: [-4.3, 1.5, 1.9]
};

const ycOf = (o: { name: string; d: number }) => {
  const p = SP[o.name] || [6, 4, 0];
  return p[0] - (p[0] - p[1]) * o.d;
};

const shade = (x: { name: string; d: number }, wx: number, wz: number, yc: number) => {
  const W = Math.hypot(wx, wz) + 0.001;
  const ux = wx / W;
  const uz = wz / W;
  const me = SDm[x.name];
  if (!me || Math.abs(uz) < 0.1) return 1;
  let k = 1;
  for (const o of SH.sails) {
    const ot = SDm[o.name];
    if (o === x || o.d < 0.2 || !ot) continue;
    const dz = me[0] - ot[0];
    if (Math.abs(dz) < 1 || dz * uz <= 0) continue;
    const ds = Math.abs(dz);
    const miss = Math.abs((dz * ux) / uz);
    const half = ot[1] / 2 + me[1] / 2 + 0.3 * ds;
    const fl = clamp(1 - Math.pow(miss / half, 2), 0, 1);
    const ho = clamp(1 - Math.abs(ycOf(o) - yc) / (ot[2] + me[2]), 0, 1);
    k *= 1 - 0.4 * Math.exp(-ds / 9) * fl * ho * o.d;
  }
  return k;
};

export interface ShipPhysicsResult {
  hb: number;
  hs: number;
  hp: number;
  ht: number;
  hw0: number;
  shipY: number;
  ax: number;
  az: number;
  waveSurge: number;
  waveSway: number;
  ground: GroundingResult | null;
}

/**
 * Atualiza toda a hidrodinâmica, aerodinâmica e dinâmica de casco do navio
 */
export function updShipPhysics(
  dt: number,
  sw: number,
  gu: number,
  wang: number,
  vwx: number,
  vwz: number
): ShipPhysicsResult {
  // 1. Rotação suave das vergas e abertura das velas
  for (const g of SH.rigs) {
    g.a += (g.t - g.a) * (1 - Math.exp(-dt * 2.2));
    if (g.piv) g.piv.rotation.y = g.a;
  }

  for (const x of SH.sails) {
    x.d += (x.t - x.d) * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(x.t - x.d) < 0.002) x.d = x.t;
  }

  LD.d += (LD.t - LD.d) * (1 - Math.exp(-dt * 2.4));
  if (Math.abs(LD.t - LD.d) < 0.002) LD.d = LD.t;

  // 1b. Dinâmica, interpolação e animação 3D da âncora (0 = recolhida, 1 = lançada/fundeada)
  const prevAnchorD = AN.d;
  if (AN.t > 0.5) {
    // Soltando a âncora: desce com rapidez e gravidade (~1.2s para fundear)
    AN.d = Math.min(1.0, AN.d + dt * 0.95);
  } else {
    // Içando a âncora: cabrestante recolhe (~2.2s para recolher totalmente)
    AN.d = Math.max(0.0, AN.d - dt * 0.45);
    if (AN.d < 0.01) {
      AN.set = 0;
    }
  }

  // Rotação do cabrestante proporcional ao desenrolar / enrolar da amarra
  const deltaAnchorD = AN.d - prevAnchorD;
  if (Math.abs(deltaAnchorD) > 1e-5 && SH.cap) {
    SH.cap.rotation.y += deltaAnchorD * 22.0;
  }

  // Animação 3D do ferro da âncora e da amarra / corrente
  if (SH.anc) {
    // Posição base guardada no convés/proa a estibordo: (0.88, 0.85, 3.9)
    // Conforme é baixada, desce pelo escovém até o mar (-4.2m)
    const anchorY = 0.85 - AN.d * 4.8;
    SH.anc.position.set(0.88, anchorY, 3.9);

    if (AN.d > 0.05) {
      SH.anc.rotation.z = Math.sin(SEAS.wt * 2.0) * 0.06 * AN.d;
      SH.anc.rotation.x = Math.cos(SEAS.wt * 1.6) * 0.06 * AN.d;
    } else {
      SH.anc.rotation.z = 0;
      SH.anc.rotation.x = 0;
    }
  }

  if (SH.arope) {
    // Amarra (cabo/corrente) se estende do escovém (y ~ 0.95) até o anel da âncora
    const ropeLen = Math.max(0.08, 0.95 - (0.85 - AN.d * 4.8) + 0.6);
    SH.arope.scale.set(1, ropeLen, 1);
    SH.arope.position.set(0.88, 0.95 - ropeLen / 2, 3.9);
    SH.arope.visible = AN.d > 0.01;
  }

  // Efeito de impacto e espirro d'água ao atingir a água
  if (prevAnchorD < 0.22 && AN.d >= 0.22) {
    const chAnc = Math.cos(ST.hd);
    const shAnc = Math.sin(ST.hd);
    const ancWx = ST.px + 0.88 * chAnc + 3.9 * shAnc;
    const ancWz = ST.pz - 0.88 * shAnc + 3.9 * chAnc;
    spawnSplash(ancWx, ancWz, 1.2);
    spawnRipple(ancWx, ancWz, 1.4);
    Audio.play('splash', { k: 1.2 });
  }

  for (const l of SH.ladders) {
    l.upd(dt, SEAS.wt, ST.heel, ST.pt, ST.svx, ST.svz, vwx, vwz);
    // Link ladder unroll (0 to 1) to anchor extension (0 to 1)
    // Ladder should be unrolled (d=1) when anchor is lowered (d=1)
    // Ladder should be rolled up (d=0) when anchor is raised (d=0)
    // LD.d is used by ladder.upd inside LadderObject, but actually the LD object is used in updShipPhysics line 89 to update LD.d.
    // Let's set LD.t to be AN.d, so the ladder unrolls with the anchor.
    LD.t = AN.d;
  }

  // 2. Ondas sob o casco (referencial girado pelo rumo do navio)
  const ch = Math.cos(ST.hd);
  const sh = Math.sin(ST.hd);
  const hw = (lx: number, lz: number) => H(ST.px + lx * ch + lz * sh, ST.pz - lx * sh + lz * ch);
  const hb = hw(0, 5.2);    // Proa (bow)
  const hs = hw(0, -5.2);   // Popa (stern)
  const hp = hw(-2.2, 0);   // Bombordo (port)
  const ht = hw(2.2, 0);    // Estibordo (starboard)
  const hw0 = hw(0, 0);     // Centro (midships)

  // Média ponderada da superfície da água sob a área do casco
  const hwMean = hb * 0.25 + hs * 0.25 + hp * 0.15 + ht * 0.15 + hw0 * 0.20;

  // Flutuação com inércia e amortecimento hidrostático (Heave Dynamics)
  const targetHullY = hwMean + 0.15;
  if (!ST.y && ST.y !== 0) ST.y = targetHullY;
  const dy = targetHullY - ST.y;
  const springK = 5.0;   // Rigidez da mola de empuxo
  const dampingK = 3.0;   // Amortecimento viscoso da água
  const ay = springK * dy - dampingK * ST.vy;
  ST.vy += ay * dt;
  ST.vy = clamp(ST.vy, -5.0, 5.0);
  ST.y += ST.vy * dt;

  // Forças de declividade e empuxo orbital das ondas (Surge e Sway)
  const waveSurgeSlope = (hs - hb) * 0.18; // Popa mais alta que proa = descendo onda = empurra para a frente (+Z)
  const waveSwaySlope = (hp - ht) * 0.22;  // Bombordo mais alto que estibordo = empurra para estibordo (+X)

  // Movimento orbital de partículas de Gerstner sob o casco
  const dispNow = getWaveDisplacement(ST.px, ST.pz);
  const dispPrev = getWaveDisplacement(ST.px, ST.pz, SEAS.wt - Math.max(dt, 0.016));
  const orbVx = (dispNow.x - dispPrev.x) / Math.max(dt, 0.001);
  const orbVz = (dispNow.z - dispPrev.z) / Math.max(dt, 0.001);
  const orbSurge = orbVx * sh + orbVz * ch;
  const orbSway = orbVx * ch - orbVz * sh;

  const waveDriftDamp = AN.set ? 0.05 : AN.d > 0.9 ? 0.25 : 1.0;
  const waveSurgeForce = (waveSurgeSlope + orbSurge * 0.35) * SEAS.amp * waveDriftDamp;
  const waveSwayForce = (waveSwaySlope + orbSway * 0.35) * SEAS.amp * waveDriftDamp;

  ST.surge += (waveSurgeForce - ST.surge) * Math.min(1, dt * 5.0);
  ST.sway += (waveSwayForce - ST.sway) * Math.min(1, dt * 5.0);

  // 3. Vento + dinâmica: vento por altura, sustentação, estol, deriva, leme, banda
  HM.a += (HM.t - HM.a) * (1 - Math.exp(-dt * 3));
  SH.wh.rotation.z = HM.a * 1.6;

  const wlx = vwx * ch - vwz * sh;
  const wlz = vwx * sh + vwz * ch;
  const ax = wlx - ST.sw;
  const az = wlz - ST.v;

  let Fx = 0, Fz = 0, Mh = 0, Ty = 0, AT = 0, lf = 0;
  for (const x of SH.sails) {
    const sp = SP[x.name] || [6, 4, 0];
    const yc = sp[0] - (sp[0] - sp[1]) * x.d;
    const hs2 = clamp(Math.pow(yc / 10, 0.11), 0.8, 1.05);
    const gst = 1; // Fator normalizado de rajada na altura da vela
    const bxx = hs2 * gst * wlx - ST.sw;
    const bzz = hs2 * gst * wlz - ST.v;
    const shk = shade(x, bxx, bzz, yc);
    const wx = bxx * shk;
    const wz = bzz * shk;
    const W = Math.hypot(wx, wz) + 0.001;
    const a = x.rg.a;
    const Ar = x.ar * x.d;

    let nx: number, nz: number, fx: number, fz: number;
    const ux = wx / W;
    const uz = wz / W; // Vetor unitário do vento aparente
    let thrustEfficiency = 0;
    let lateralFactor = 0;
    let pressure = 0;

    if (x.sq) {
      // Velas Redondas / Vergas (Mastro Grande, Gávea, Joanete)
      nx = Math.sin(a);
      nz = Math.cos(a);
      const alignment = ux * nx + uz * nz;
      const tanFlow = ux * nz - uz * nx;

      if (alignment >= 0) {
        // Vento favorável (empurra a lona para FRENTE +Z)
        const catchBonus = Math.pow(alignment, 1.2);
        thrustEfficiency = 0.55 + 0.65 * catchBonus;
        lateralFactor = tanFlow * 0.35;
        pressure = 0.30 + 0.70 * catchBonus;
      } else {
        // Vento desfavorável / de proa (empurra a lona para TRÁS -Z)
        const tackingAlignment = Math.abs(tanFlow);
        thrustEfficiency = 0.42 + 0.42 * Math.pow(tackingAlignment, 1.3);
        lateralFactor = -Math.sign(a || 1) * 0.25;
        pressure = alignment * (0.35 + 0.55 * Math.abs(alignment));
      }
      x.tanTarget = clamp(tanFlow, -1, 1);
    } else {
      // Velas Triangulares / Estais (Bujarrona na proa e Mezena na popa)
      nx = Math.cos(a);
      nz = -Math.sin(a);
      const crossFlow = ux * Math.cos(a) + uz * Math.sin(a);
      const absCross = Math.abs(crossFlow);
      const headwindForward = uz < 0 ? 0.48 : 0.55 + 0.45 * Math.max(0, uz);
      thrustEfficiency = headwindForward * (0.6 + 0.5 * absCross);
      lateralFactor = (ux * nz - uz * nx) * 0.4;

      const side = absCross > 0.05 ? Math.sign(crossFlow) : a !== 0 ? Math.sign(a) : 1;
      pressure = side * (0.30 + 0.70 * Math.min(1, absCross * 1.5));
      x.tanTarget = 0;
    }

    // Força para frente (fz) e lateral (fx) calibradas para escala náutica realista
    const dynPressure = W * W;
    fz = dynPressure * thrustEfficiency * 0.42;
    fx = dynPressure * lateralFactor * 0.20;

    x.pt = clamp(pressure, -1, 1);
    const windAlignmentFactor = x.sq ? ux * nx + uz * nz : 0;
    const isLuffing = windAlignmentFactor < 0.2;
    x.fl = 0.10 + 0.75 * clamp(1 - Math.max(0, windAlignmentFactor), 0, 1) * clamp(W / 5, 0.25, 1.2) + (isLuffing ? 0.25 : 0) + 0.2 * WI.s;

    Fx += Ar * fx;
    Fz += Ar * fz;
    Mh += Ar * fx * yc;
    Ty += Ar * fx * (sp[2] - 0.3);
    AT += x.ar;

    if (x.d > 0.2 && Math.abs(x.pt) < 0.1) lf++;
    x.ps += (x.pt - x.ps) * (1 - Math.exp(-dt * 2.8));
    if (x.tan === undefined) x.tan = 0;
    x.tan += ((x.tanTarget || 0) - x.tan) * (1 - Math.exp(-dt * 2.8));
    x.upd(SEAS.wt, x.ps, x.fl, x.tan);
  }
  ST.fl = lf;

  const spl = Math.abs(ST.heel) > 0.15 ? Math.max(0.1, 1 - (Math.abs(ST.heel) - 0.15) * 3) : 1;
  const eff = Math.cos(clamp(ST.heel * 1.6, -1.2, 1.2)) * spl;

  // Propulsão calibrada de galeão pirata (6-12 nós em cruzeiro, máx ~13.5 nós com vento favorável)
  const kF = 0.010;
  const ar0 = Math.abs(ST.v);
  const Vw2 = ST.v * ST.v + ST.sw * ST.sw;
  const al = Math.atan2(Math.abs(ST.sw), ar0 + 0.3);
  const CLk = 2.8 * Math.sin(al) * (al < 0.35 ? 1 : Math.max(0.3, 1 - (al - 0.35) * 1.8));
  const Fk = 0.016 * Vw2 * CLk;

  // Média de abertura de todas as velas (0 = arriadas, 1 = todo pano)
  let avgHoist = 0;
  for (const s of SH.sails) avgHoist += s.d;
  avgHoist = SH.sails.length > 0 ? avgHoist / SH.sails.length : 0;

  // Frenagem passiva da água quando o velame está recolhido (permite parar o navio ao arriar as velas)
  const furledBrake = (1 - avgHoist) * 0.07 * ar0;

  // Resistência hidrodinâmica do casco com barreira de ondas proporcional
  const waveDrag = 0.010 * Math.pow(Math.max(0, ar0 - 8.5), 2);
  const hullDrag = (0.012 * ar0 + 0.0022 * (1 + 0.3 * sw) * ar0 * ar0 + waveDrag + furledBrake + 0.005 * Math.abs(HM.a) * ar0 * ar0) * Math.sign(ST.v);
  const waveResist = ((hb - hs) / 10) * 0.12 + 0.002 * SEAS.amp * SEAS.amp * 0.4 * (1 - (sh * Math.sin(wang) + ch * Math.cos(wang))) * ar0 * Math.sign(ST.v);

  // Impulso suave apenas quando as velas estão abertas (sem impulso forçado fantasma)
  const baseArcadeThrust = avgHoist > 0.05 ? 0.05 * avgHoist : 0;
  const forwardThrust = (AT > 0.1 ? (kF * Fz * eff) / AT : 0) + baseArcadeThrust;
  const acc = forwardThrust - hullDrag - Fk * Math.sin(al) * Math.sign(ST.v) - waveResist + ST.surge * 0.50;

  let newV = ST.v + (acc + ST.sw * ST.r) * dt;
  if (forwardThrust > 0 && newV < 0 && AN.d < 0.5) {
    newV = Math.max(0, newV + dt * 1.2);
  }
  // Limite realista de velocidade (máximo 13.5 nós)
  ST.v = clamp(newV, -2.0, 13.5);
  ST.sw += (((kF * Fx * eff) / AT - (ST.sw > 0 ? 1 : -1) * Fk * Math.cos(al) - 0.25 * ST.sw - 0.22 * ST.sw * Math.abs(ST.sw) - ST.v * ST.r) + ST.sway * 0.35) * dt;

  // Arrasto e retenção da âncora + "Anchor Turn" estilo Sea of Thieves
  if (AN.d > 0.85) {
    // Manobra "Anchor Turn": lançamento da âncora em velocidade com leme esterçado causa giro brusco e drift
    if (!AN.set && Math.abs(ST.v) > 3.0 && Math.abs(HM.a) > 0.2) {
      const anchorSpin = -Math.sign(HM.a) * 0.95 * Math.min(2.0, Math.abs(ST.v) / 6.0);
      ST.r += anchorSpin * dt * 4.5;
      ST.heel += -Math.sign(HM.a) * 0.22 * dt;
    }

    const k = AN.set ? 4.5 : 2.2;
    ST.v *= Math.exp(-k * dt);
    ST.sw *= Math.exp(-k * dt);
    if (!AN.set && Math.abs(ST.v) < 1.0 && Math.abs(ST.sw) < 1.0) {
      AN.set = 1;
      AN.ax = ST.px + sh * 4.8;
      AN.az = ST.pz + ch * 4.8;
      Audio.play('anchor_set');
      spawnRipple(AN.ax, AN.az, 2.0);
    }
  } else {
    AN.set = 0;
  }

  // Dinâmica de rotação do leme e proa (resposta ágil e direta)
  if (AN.set) {
    const targetHeading = Math.atan2(AN.ax - ST.px, AN.az - ST.pz);
    const hDiff = wrapA(targetHeading - ST.hd);
    if (Math.abs(hDiff) > 0.002) {
      ST.hd += hDiff * (1 - Math.exp(-dt * 3.5));
    }
    ST.r = 0;
  } else {
    // Força e resposta do leme estilo arcade (ágil mesmo em manobras e velocidades baixas)
    // No referencial 3D do navio (proa voltada para +Z), rotação positiva em Y (+hd) direciona a proa para +X (Bombordo/Esquerda),
    // enquanto rotação negativa em Y (-hd) direciona a proa para -X (Estibordo/Direita).
    // Assim, leme para Bombordo (HM.a < 0) deve gerar rud > 0, e leme para Estibordo (HM.a > 0) deve gerar rud < 0.
    const speedFactor = Math.min(18.0, Math.max(3.0, Math.abs(ST.v)));
    const rudPower = 0.14 * speedFactor * Math.sign(ST.v >= -0.3 ? 1 : -1);
    const rud = -Math.sin(HM.a * 0.8) * (1 - 0.15 * Math.max(0, Math.abs(HM.a) - 0.7)) * rudPower;

    // Divisor reduzido de 7 para 2.4 para resposta imediata de manobra
    ST.r += (((-3e-4 * Ty) / AT + 0.005 * SEAS.amp * Math.sin(SEAS.wt * 0.35) + rud - (1.6 + 0.08 * ar0) * ST.r) / 2.4) * dt;
    ST.hd += ST.r * dt;
  }

  // Deslocamento no mundo
  const sx = ST.v * sh + ST.sw * ch;
  const sz = ST.v * ch - ST.sw * sh;
  let vx = sx;
  let vz = sz;
  const ox = ST.px;
  const oz = ST.pz;
  const driftDamp = AN.set ? 0.05 : AN.d > 0.9 ? 0.25 : 1.0;
  const cvx = (0.025 * vwx + 0.06 * SEAS.amp * Math.sin(wang)) * driftDamp;
  const cvz = (0.025 * vwz + 0.06 * SEAS.amp * Math.cos(wang)) * driftDamp;
  ST.px += (sx + cvx) * dt;
  ST.pz += (sz + cvz) * dt;
  ST.svx = vx + cvx;
  ST.svz = vz + cvz;

  const gr = resolveGrounding({ px: ST.px, pz: ST.pz, hd: ST.hd, y: ST.y, v: ST.v, sw: ST.sw, helm: HM.a, dt });
  if (gr.contact) {
    ST.px = gr.px; ST.pz = gr.pz; ST.v = gr.v; ST.sw = gr.sw;
    ST.r += gr.rDelta; ST.hr += gr.hrDelta;
    ST.svx = (ST.px - ox) / dt;
    ST.svz = (ST.pz - oz) / dt;
  }

  // Cabo e raio da âncora fundeada
  if (AN.set) {
    const tx = ST.px + sh * 4.8 - AN.ax;
    const tz = ST.pz + ch * 4.8 - AN.az;
    const tr = Math.hypot(tx, tz);
    const Lc = 3.5;
    if (tr > Lc) {
      const tnx = tx / tr;
      const tnz = tz / tr;
      ST.px -= tnx * (tr - Lc);
      ST.pz -= tnz * (tr - Lc);
      let wx2 = ST.v * sh + ST.sw * ch;
      let wz2 = ST.v * ch - ST.sw * sh;
      const out = wx2 * tnx + wz2 * tnz;
      if (out > 0) {
        wx2 -= out * tnx;
        wz2 -= out * tnz;
        ST.v = wx2 * sh + wz2 * ch;
        ST.sw = wx2 * ch - wz2 * sh;
        ST.svx = wx2;
        ST.svz = wz2;
      }
    }
  }

  // Banda (Adernamento / Heel) e momento restaurador calibrados
  // Impede que o barco deite na água: inclinação suave, proporcional e elegante (~10° a 12° máx)
  const Hm = (Mh / AT) * 0.000038 * spl - 0.04 * ST.v * ST.r;
  const ph = ST.heel;
  // Rigidez restauradora de lastro/quilha: puxa o barco de volta para a vertical com firmeza
  const R = 2.4 * Math.sin(ph);
  // Amortecimento viscoso aprimorado para evitar oscilações bruscas
  ST.hr += ((-Hm - R) - (2.4 + (8 * Math.abs(Hm)) / Math.max(2, Math.hypot(ax, az))) * ST.hr) * 1.5 * dt;
  // Trava de segurança: inclinação máxima entre -0.22 e +0.22 rad (~12.6°), nunca deitando lateralmente
  ST.heel = clamp(ph + ST.hr * dt, -0.22, 0.22);

  return { hb, hs, hp, ht, hw0: hw(0, 0), shipY: ST.y, ax, az, waveSurge: ST.surge, waveSway: ST.sway, ground: gr.contact ? gr : null };
}
