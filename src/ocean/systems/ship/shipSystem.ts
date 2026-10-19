import * as THREE from 'three';
import { shipModel } from '../../../ship/ship';
import { shipLocalMatrix } from '../../sea/shipLocal';
import { updShipPhysics } from '../../../ship/updShipPhysics';
import { shipState } from '../../../core/state';
import { onShipGrounding } from '../../../world/terrain/tools/shipImpact';
import { CANNON_CTRL } from '../../../combat/cannon/cannonState';
import type { SceneSystem } from '../types';

/** Navio: física, orientação do casco, canhões e uniforms do shader do oceano. */
export const shipSystem: SceneSystem = {
  name: 'ship',
  update(rt, frame) {
    const { dt } = frame;
    const { vwx, vwz, wang } = frame;
    // 2. Atualiza hidrodinâmica e aerodinâmica do navio com vetor dinâmico de vento
    const phys = updShipPhysics(dt, 0.4, 1.0, wang, vwx, vwz);
    if (phys.ground) onShipGrounding(phys.ground, dt);

    // Atualiza rotação e posição do casco do navio com base na hidrostática e ondas
    const sdt = Math.min(dt, 0.05);
    const kA = 3.5, cA = 1.8;
    const targetPitch = -Math.atan2(phys.hb - phys.hs, 10.4);
    shipState.ptv += (kA * (targetPitch - shipState.pt) - cA * shipState.ptv) * sdt;
    shipState.pt = THREE.MathUtils.clamp(shipState.pt + shipState.ptv * sdt, -0.20, 0.20);
    const targetWaveRoll = Math.atan2(phys.hp - phys.ht, 4.4);
    shipState.wrv += (kA * (targetWaveRoll - shipState.wr) - cA * shipState.wrv) * sdt;
    shipState.wr = THREE.MathUtils.clamp(shipState.wr + shipState.wrv * sdt, -0.15, 0.15);
    // Inclinação combinada (vento + ondas) limitada para nunca deitar no mar
    const targetRoll = THREE.MathUtils.clamp(shipState.heel + shipState.wr, -0.45, 0.45);

    shipModel.ship.position.set(shipState.px, shipState.y, shipState.pz);
    shipModel.ship.rotation.set(shipState.pt, shipState.hd, -targetRoll, 'YXZ');

    rt.shipVel.set(shipState.svx, 0, shipState.svz);
    rt.shipCannons?.update(dt, rt.shipVel);
    if (rt.shipCannons) rt.aimGuide?.update(dt, rt.shipCannons.entries, rt.shipVel);
    // Sem canhões ativos não há o que mirar: a mira volta ao leme.
    if (!CANNON_CTRL.active) CANNON_CTRL.aimMode = false;

    // Atualiza uniforms do navio no shader do oceano
    rt.uniforms.uShipPos.value.set(shipState.px, shipState.y, shipState.pz);
    shipLocalMatrix(rt.uniforms.uShipInv.value, shipState.hd, shipState.pt, -targetRoll);
    rt.uniforms.uShipSpeed.value = Math.max(0, shipState.v);
  },
};
