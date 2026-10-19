import { clamp, wrapA } from '../core/math';
import { SEAS, GAME, shipState, windState, helmState, anchorState, ladderState } from '../core/state';
import { rigFactor } from '../net/protocol';
import { ANCHOR } from './build/walkway';

/** Última ordem dada à âncora (para as escadas acompanharem cada nova ordem). */
let lastAnchorOrder: number | null = null;
import { waveHeightAt, getWaveDisplacement } from '../world/ocean';
import { resolveGrounding, GroundingResult } from './physics/grounding';
import { shipModel } from './ship';
import { Audio } from '../core/audio';
import { spawnSplash, spawnRipple } from '../world/weather';
import { pointOfSail, sailPowerFactor } from '../world/wind';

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
  for (const o of shipModel.sails) {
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

/** Banda (rad) por unidade de força lateral do velame (Fz/AT x componente lateral do vento aparente). */
const HEEL_PER_FORCE = 0.005;
/** Banda máxima por vento (rad, ~17°). A das ondas soma por cima em shipSystem. */
const MAX_HEEL = 0.3;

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
  for (const g of shipModel.rigs) {
    g.a += (g.t - g.a) * (1 - Math.exp(-dt * 2.2));
    if (g.piv) g.piv.rotation.y = g.a;
  }

  for (const x of shipModel.sails) {
    x.d += (x.t - x.d) * (1 - Math.exp(-dt * 2.4));
    if (Math.abs(x.t - x.d) < 0.002) x.d = x.t;
  }

  ladderState.d += (ladderState.t - ladderState.d) * (1 - Math.exp(-dt * 2.4));
  if (Math.abs(ladderState.t - ladderState.d) < 0.002) ladderState.d = ladderState.t;

  // 1b. Dinâmica, interpolação e animação 3D da âncora (0 = recolhida, 1 = lançada/fundeada)
  const prevAnchorD = anchorState.d;
  if (anchorState.t > 0.5) {
    // Soltando a âncora: desce com rapidez e gravidade (~1.2s para fundear)
    anchorState.d = Math.min(1.0, anchorState.d + dt * 0.95);
  } else {
    // Içando a âncora: cabrestante recolhe (~2.2s para recolher totalmente)
    anchorState.d = Math.max(0.0, anchorState.d - dt * 0.45);
    if (anchorState.d < 0.01) {
      anchorState.set = 0;
    }
  }

  // Rotação do cabrestante proporcional ao desenrolar / enrolar da amarra
  const deltaAnchorD = anchorState.d - prevAnchorD;
  if (Math.abs(deltaAnchorD) > 1e-5 && shipModel.cap) {
    shipModel.cap.rotation.y += deltaAnchorD * 22.0;
  }

  // Animação 3D do ferro da âncora e da amarra / corrente
  if (shipModel.anc) {
    // Guardada pendurada no turco, por fora da amurada de estibordo (ANCHOR); lançada, desce até o mar (-4.2 m)
    const anchorY = ANCHOR.y - anchorState.d * 4.8;
    shipModel.anc.position.set(ANCHOR.x, anchorY, ANCHOR.z);

    if (anchorState.d > 0.05) {
      shipModel.anc.rotation.z = Math.sin(SEAS.wt * 2.0) * 0.06 * anchorState.d;
      shipModel.anc.rotation.x = Math.cos(SEAS.wt * 1.6) * 0.06 * anchorState.d;
    } else {
      shipModel.anc.rotation.z = 0;
      shipModel.anc.rotation.x = 0;
    }
  }

  if (shipModel.arope) {
    // Amarra: do turco até o anel da âncora
    const ringY = ANCHOR.y - anchorState.d * 4.8 + 0.82;
    const ropeLen = Math.max(0.08, ANCHOR.davitY - ringY);
    shipModel.arope.scale.set(1, ropeLen, 1);
    shipModel.arope.position.set(ANCHOR.x, ANCHOR.davitY - ropeLen / 2, ANCHOR.z);
    shipModel.arope.visible = anchorState.d > 0.01;
  }

  // Efeito de impacto e espirro d'água ao atingir a água
  if (prevAnchorD < 0.22 && anchorState.d >= 0.22) {
    const chAnc = Math.cos(shipState.hd);
    const shAnc = Math.sin(shipState.hd);
    const ancWx = shipState.px + ANCHOR.x * chAnc + ANCHOR.z * shAnc;
    const ancWz = shipState.pz - ANCHOR.x * shAnc + ANCHOR.z * chAnc;
    spawnSplash(ancWx, ancWz, 1.2);
    spawnRipple(ancWx, ancWz, 1.4);
    Audio.play('splash', { k: 1.2 });
  }

  // As escadas descem quando se lança a âncora e sobem quando ela é içada; entre uma ordem e outra, o menu de
  // ordens (Baixar/Subir escada) manda nelas.
  if (lastAnchorOrder !== anchorState.t) {
    if (lastAnchorOrder !== null) ladderState.t = anchorState.t > 0.5 ? 1 : 0;
    lastAnchorOrder = anchorState.t;
  }
  for (const l of shipModel.ladders) {
    l.upd(dt, SEAS.wt, shipState.heel, shipState.pt, shipState.svx, shipState.svz, vwx, vwz);
  }

  // 2. Ondas sob o casco (referencial girado pelo rumo do navio)
  const ch = Math.cos(shipState.hd);
  const sh = Math.sin(shipState.hd);
  const hw = (lx: number, lz: number) => waveHeightAt(shipState.px + lx * ch + lz * sh, shipState.pz - lx * sh + lz * ch);
  const hb = hw(0, 5.2);    // Proa (bow)
  const hs = hw(0, -5.2);   // Popa (stern)
  const hp = hw(-2.2, 0);   // Bombordo (port)
  const ht = hw(2.2, 0);    // Estibordo (starboard)
  const hw0 = hw(0, 0);     // Centro (midships)

  // Média ponderada da superfície da água sob a área do casco
  const hwMean = hb * 0.25 + hs * 0.25 + hp * 0.15 + ht * 0.15 + hw0 * 0.20;

  // Flutuação com inércia e amortecimento hidrostático (Heave Dynamics)
  const targetHullY = hwMean + 0.15;
  if (!shipState.y && shipState.y !== 0) shipState.y = targetHullY;
  const dy = targetHullY - shipState.y;
  const springK = 5.0;   // Rigidez da mola de empuxo
  const dampingK = 3.0;   // Amortecimento viscoso da água
  const ay = springK * dy - dampingK * shipState.vy;
  shipState.vy += ay * dt;
  shipState.vy = clamp(shipState.vy, -5.0, 5.0);
  shipState.y += shipState.vy * dt;

  // Forças de declividade e empuxo orbital das ondas (Surge e Sway)
  const waveSurgeSlope = (hs - hb) * 0.18; // Popa mais alta que proa = descendo onda = empurra para a frente (+Z)
  const waveSwaySlope = (hp - ht) * 0.22;  // Bombordo mais alto que estibordo = empurra para estibordo (+X)

  // Movimento orbital de partículas de Gerstner sob o casco
  const dispNow = getWaveDisplacement(shipState.px, shipState.pz);
  // Janela de derivada e divisor precisam ser o mesmo valor, senão a força muda com a taxa de quadros
  const orbDt = Math.max(dt, 0.016);
  const dispPrev = getWaveDisplacement(shipState.px, shipState.pz, SEAS.wt - orbDt);
  const orbVx = (dispNow.x - dispPrev.x) / orbDt;
  const orbVz = (dispNow.z - dispPrev.z) / orbDt;
  const orbSurge = orbVx * sh + orbVz * ch;
  const orbSway = orbVx * ch - orbVz * sh;

  const waveDriftDamp = anchorState.set ? 0.05 : anchorState.d > 0.9 ? 0.25 : 1.0;
  // hb/hs/hp/ht e o deslocamento orbital já são proporcionais à amplitude: não multiplicar por SEAS.amp de novo
  const waveSurgeForce = (waveSurgeSlope + orbSurge * 0.35) * waveDriftDamp;
  const waveSwayForce = (waveSwaySlope + orbSway * 0.35) * waveDriftDamp;

  shipState.surge += (waveSurgeForce - shipState.surge) * Math.min(1, dt * 5.0);
  shipState.sway += (waveSwayForce - shipState.sway) * Math.min(1, dt * 5.0);

  // 3. Vento + dinâmica: vento por altura, sustentação, estol, deriva, leme, banda
  helmState.a += (helmState.t - helmState.a) * (1 - Math.exp(-dt * 3));
  shipModel.wh.rotation.z = helmState.a * 1.6;

  const wlx = vwx * ch - vwz * sh;
  const wlz = vwx * sh + vwz * ch;
  const ax = wlx - shipState.sw;
  const az = wlz - shipState.v;

  let Fx = 0, Fz = 0, Ty = 0, AT = 0, lf = 0;
  for (const x of shipModel.sails) {
    const sp = SP[x.name] || [6, 4, 0];
    const yc = sp[0] - (sp[0] - sp[1]) * x.d;
    const hs2 = clamp(Math.pow(yc / 10, 0.11), 0.8, 1.05);
    const gst = 1; // Fator normalizado de rajada na altura da vela
    const bxx = hs2 * gst * wlx - shipState.sw;
    const bzz = hs2 * gst * wlz - shipState.v;
    const shk = shade(x, bxx, bzz, yc);
    const wx = bxx * shk;
    const wz = bzz * shk;
    const W = Math.hypot(wx, wz) + 0.001;
    const a = x.rg.a;
    const Ar = x.ar * x.d;

    let nx: number, nz: number;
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
    const fz = dynPressure * thrustEfficiency * 0.42;
    const fx = dynPressure * lateralFactor * 0.20;

    x.pt = clamp(pressure, -1, 1);
    const windAlignmentFactor = x.sq ? ux * nx + uz * nz : 0;
    const isLuffing = windAlignmentFactor < 0.2;
    x.fl = 0.10 + 0.75 * clamp(1 - Math.max(0, windAlignmentFactor), 0, 1) * clamp(W / 5, 0.25, 1.2) + (isLuffing ? 0.25 : 0) + 0.2 * windState.s;

    Fx += Ar * fx;
    Fz += Ar * fz;
    Ty += Ar * fx * (sp[2] - 0.3);
    AT += x.ar;

    if (x.d > 0.2 && Math.abs(x.pt) < 0.1) lf++;
    x.ps += (x.pt - x.ps) * (1 - Math.exp(-dt * 2.8));
    if (x.tan === undefined) x.tan = 0;
    x.tan += ((x.tanTarget || 0) - x.tan) * (1 - Math.exp(-dt * 2.8));
    x.upd(SEAS.wt, x.ps, x.fl, x.tan);
  }
  shipState.fl = lf;

  const spl = Math.abs(shipState.heel) > 0.25 ? Math.max(0.1, 1 - (Math.abs(shipState.heel) - 0.25) * 3) : 1;
  const eff = Math.cos(clamp(shipState.heel * 1.6, -1.2, 1.2)) * spl;

  // Propulsão calibrada de galeão pirata (6-12 nós em cruzeiro, máx ~13.5 nós com vento favorável)
  const kF = 0.010;
  const ar0 = Math.abs(shipState.v);
  const Vw2 = shipState.v * shipState.v + shipState.sw * shipState.sw;
  const al = Math.atan2(Math.abs(shipState.sw), ar0 + 0.3);
  const CLk = 2.8 * Math.sin(al) * (al < 0.35 ? 1 : Math.max(0.3, 1 - (al - 0.35) * 1.8));
  const Fk = 0.016 * Vw2 * CLk;

  // Média de abertura de todas as velas (0 = arriadas, 1 = todo pano)
  let avgHoist = 0;
  for (const s of shipModel.sails) avgHoist += s.d;
  avgHoist = shipModel.sails.length > 0 ? avgHoist / shipModel.sails.length : 0;

  // Frenagem passiva da água quando o velame está recolhido (permite parar o navio ao arriar as velas)
  const furledBrake = (1 - avgHoist) * 0.07 * ar0;

  // Resistência hidrodinâmica do casco com barreira de ondas proporcional
  const waveDrag = 0.010 * Math.pow(Math.max(0, ar0 - 8.5), 2);
  const hullDrag = (0.012 * ar0 + 0.0022 * (1 + 0.3 * sw) * ar0 * ar0 + waveDrag + furledBrake + 0.005 * Math.abs(helmState.a) * ar0 * ar0) * Math.sign(shipState.v);
  // A inclinação da onda já empurra o casco via `surge`; aqui fica só o arrasto de mar de proa
  const waveResist = 0.002 * SEAS.amp * SEAS.amp * 0.4 * (1 - (sh * Math.sin(wang) + ch * Math.cos(wang))) * ar0 * Math.sign(shipState.v);

  // Impulso suave apenas quando as velas estão abertas (sem impulso forçado fantasma)
  const baseArcadeThrust = avgHoist > 0.05 ? 0.05 * avgHoist : 0;
  // Zona morta: contra o vento as velas não impulsionam (antes o navio andava mais rápido de proa que de popa)
  const sailPower = sailPowerFactor(pointOfSail(shipState.hd, wang).twa);
  // Velame avariado (balas de corrente e metralha, online) rende menos
  const forwardThrust = ((AT > 0.1 ? (kF * Fz * eff * sailPower) / AT : 0) + baseArcadeThrust * sailPower) * rigFactor(GAME.rig);
  const acc = forwardThrust - hullDrag - Fk * Math.sin(al) * Math.sign(shipState.v) - waveResist + shipState.surge * 0.50;

  let newV = shipState.v + (acc + shipState.sw * shipState.r) * dt;
  if (forwardThrust > 0 && newV < 0 && anchorState.d < 0.5) {
    newV = Math.max(0, newV + dt * 1.2);
  }
  // Limite realista de velocidade (máximo 13.5 nós)
  shipState.v = clamp(newV, -2.0, 13.5);
  shipState.sw += (((kF * Fx * eff) / AT - (shipState.sw > 0 ? 1 : -1) * Fk * Math.cos(al) - 0.25 * shipState.sw - 0.22 * shipState.sw * Math.abs(shipState.sw) - shipState.v * shipState.r) + shipState.sway * 0.35) * dt;

  // Arrasto e retenção da âncora + "Anchor Turn" estilo Sea of Thieves
  if (anchorState.d > 0.85) {
    // Manobra "Anchor Turn": lançamento da âncora em velocidade com leme esterçado causa giro brusco e drift
    if (!anchorState.set && Math.abs(shipState.v) > 3.0 && Math.abs(helmState.a) > 0.2) {
      const anchorSpin = -Math.sign(helmState.a) * 0.95 * Math.min(2.0, Math.abs(shipState.v) / 6.0);
      shipState.r += anchorSpin * dt * 4.5;
      shipState.heel += -Math.sign(helmState.a) * 0.22 * dt;
    }

    const k = anchorState.set ? 4.5 : 2.2;
    shipState.v *= Math.exp(-k * dt);
    shipState.sw *= Math.exp(-k * dt);
    if (!anchorState.set && Math.abs(shipState.v) < 1.0 && Math.abs(shipState.sw) < 1.0) {
      anchorState.set = 1;
      anchorState.ax = shipState.px + sh * 4.8;
      anchorState.az = shipState.pz + ch * 4.8;
      Audio.play('anchor_set');
      spawnRipple(anchorState.ax, anchorState.az, 2.0);
    }
  } else {
    anchorState.set = 0;
  }

  // Dinâmica de rotação do leme e proa (resposta ágil e direta)
  if (anchorState.set) {
    const targetHeading = Math.atan2(anchorState.ax - shipState.px, anchorState.az - shipState.pz);
    const hDiff = wrapA(targetHeading - shipState.hd);
    if (Math.abs(hDiff) > 0.002) {
      shipState.hd += hDiff * (1 - Math.exp(-dt * 3.5));
    }
    shipState.r = 0;
  } else {
    // Força e resposta do leme estilo arcade (ágil mesmo em manobras e velocidades baixas)
    // No referencial 3D do navio (proa voltada para +Z), rotação positiva em Y (+hd) direciona a proa para +X (Bombordo/Esquerda),
    // enquanto rotação negativa em Y (-hd) direciona a proa para -X (Estibordo/Direita).
    // Assim, leme para Bombordo (HM.a < 0) deve gerar rud > 0, e leme para Estibordo (HM.a > 0) deve gerar rud < 0.
    const speedFactor = Math.min(18.0, Math.max(3.0, Math.abs(shipState.v)));
    const rudPower = 0.14 * speedFactor * Math.sign(shipState.v >= -0.3 ? 1 : -1);
    const rud = -Math.sin(helmState.a * 0.8) * (1 - 0.15 * Math.max(0, Math.abs(helmState.a) - 0.7)) * rudPower;

    // Divisor reduzido de 7 para 2.4 para resposta imediata de manobra
    shipState.r += (((-3e-4 * Ty) / AT + 0.005 * SEAS.amp * Math.sin(SEAS.wt * 0.35) + rud - (1.6 + 0.08 * ar0) * shipState.r) / 2.4) * dt;
    shipState.hd += shipState.r * dt;
  }

  // Deslocamento no mundo
  const sx = shipState.v * sh + shipState.sw * ch;
  const sz = shipState.v * ch - shipState.sw * sh;
  const vx = sx;
  const vz = sz;
  const ox = shipState.px;
  const oz = shipState.pz;
  const driftDamp = anchorState.set ? 0.05 : anchorState.d > 0.9 ? 0.25 : 1.0;
  const cvx = (0.025 * vwx + 0.06 * SEAS.amp * Math.sin(wang)) * driftDamp;
  const cvz = (0.025 * vwz + 0.06 * SEAS.amp * Math.cos(wang)) * driftDamp;
  shipState.px += (sx + cvx) * dt;
  shipState.pz += (sz + cvz) * dt;
  shipState.svx = vx + cvx;
  shipState.svz = vz + cvz;

  const gr = resolveGrounding({ px: shipState.px, pz: shipState.pz, hd: shipState.hd, y: shipState.y, v: shipState.v, sw: shipState.sw, helm: helmState.a, dt });
  if (gr.contact) {
    shipState.px = gr.px; shipState.pz = gr.pz; shipState.v = gr.v; shipState.sw = gr.sw;
    shipState.r += gr.rDelta; shipState.hr += gr.hrDelta;
    if (dt > 1e-4) {
      shipState.svx = (shipState.px - ox) / dt;
      shipState.svz = (shipState.pz - oz) / dt;
    }
  }

  // Cabo e raio da âncora fundeada
  if (anchorState.set) {
    const tx = shipState.px + sh * 4.8 - anchorState.ax;
    const tz = shipState.pz + ch * 4.8 - anchorState.az;
    const tr = Math.hypot(tx, tz);
    const Lc = 3.5;
    if (tr > Lc) {
      const tnx = tx / tr;
      const tnz = tz / tr;
      shipState.px -= tnx * (tr - Lc);
      shipState.pz -= tnz * (tr - Lc);
      let wx2 = shipState.v * sh + shipState.sw * ch;
      let wz2 = shipState.v * ch - shipState.sw * sh;
      const out = wx2 * tnx + wz2 * tnz;
      if (out > 0) {
        wx2 -= out * tnx;
        wz2 -= out * tnz;
        shipState.v = wx2 * sh + wz2 * ch;
        shipState.sw = wx2 * ch - wz2 * sh;
        shipState.svx = wx2;
        shipState.svz = wz2;
      }
    }
  }

  // Banda (Adernamento / Heel) e momento restaurador calibrados
  // Impede que o barco deite na água: inclinação suave, proporcional e elegante (~10° a 12° máx)
  // A banda vem da força lateral do vento aparente sobre o velame, para o lado de sotavento (heel > 0 = sotavento a +X)
  const apparent = Math.hypot(ax, az) + 0.001;
  const sideForce = AT > 0.1 ? (Fz / AT) * (ax / apparent) : 0;
  const heelTarget = clamp(HEEL_PER_FORCE * sideForce, -MAX_HEEL, MAX_HEEL);
  const Hm = -2.4 * Math.sin(heelTarget) - 0.04 * shipState.v * shipState.r;
  const ph = shipState.heel;
  // Rigidez restauradora de lastro/quilha: puxa o barco de volta para a vertical com firmeza
  const R = 2.4 * Math.sin(ph);
  // Amortecimento viscoso aprimorado para evitar oscilações bruscas
  shipState.hr += ((-Hm - R) - (2.4 + (8 * Math.abs(Hm)) / Math.max(2, Math.hypot(ax, az))) * shipState.hr) * 1.5 * dt;
  // Trava de segurança: inclinação máxima ~20° a 23°, nunca deitando lateralmente
  shipState.heel = clamp(ph + shipState.hr * dt, -MAX_HEEL - 0.05, MAX_HEEL + 0.05);

  return { hb, hs, hp, ht, hw0: hw(0, 0), shipY: shipState.y, ax, az, waveSurge: shipState.surge, waveSway: shipState.sway, ground: gr.contact ? gr : null };
}
