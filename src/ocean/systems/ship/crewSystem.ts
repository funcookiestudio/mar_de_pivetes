import * as THREE from 'three';
import { netClient } from '../../../net/net';
import { crewOrders, crewState, crewWheel, leaveCrew, nearWheel, wheelStep } from '../../../net/crew';
import { CREW_BOUNDS } from '../../../net/protocol';
import { cameraState, fpvView, interactionState, joy, keys, playerState } from '../../../core/state';
import { shipModel } from '../../../ship/ship';
import { hudMode } from '../../../player/playerController';
import { TUNING } from '../../../core/tuning';
import { remoteShips } from './remoteShipsSystem';
import type { RemoteShip } from '../../../ship/remote/remoteShips';
import type { SceneSystem } from '../types';

/** Distância (m) além do costado do navio de outro em que dá para subir a bordo. */
export const BOARD_REACH = 1.4;

const _v = new THREE.Vector3();
let ePrev = false;
let jumpPrev = false;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** O navio de outro jogador ao alcance de quem está nadando, com o ponto no convés onde ele sobe. */
function boardable(): { ship: RemoteShip; x: number; z: number } | null {
  const ships = remoteShips();
  if (!ships) return null;
  const W = shipModel.walk;
  for (const s of ships.ships.values()) {
    if (s.lod !== 'detail' || s.sinkT !== null) continue;
    if (Math.hypot(playerState.wx - s.x, playerState.wz - s.z) > 9) continue;
    s.group.updateMatrixWorld();
    const l = s.group.worldToLocal(_v.set(playerState.wx, playerState.y, playerState.wz));
    if (l.z < -5.5 || l.z > 5 || l.y < -2.5 || l.y > 3) continue;
    const z = clamp(l.z, -1.2, 4.1);
    const edge = W.edge(z, 0.35);
    if (Math.abs(l.x) > edge + BOARD_REACH) continue;
    let x = Math.sign(l.x || 1) * (edge - 0.4);
    for (let i = 0; i < 8 && !W.ok(x, z, x, z, 0.35); i++) x -= Math.sign(x) * 0.2;
    return { ship: s, x, z };
  }
  return null;
}

/**
 * Tripulante: nadando ao lado do navio de outro jogador, [E] sobe a bordo; lá ele anda no convés (as mesmas contas
 * do convés do próprio navio, o modelo é igual) e vai junto com o navio. Pular sai pela borda. Só a bordo e de
 * passageiro: leme, velas e canhões do navio dos outros ficam com o dono.
 */
export const crewSystem: SceneSystem = {
  name: 'crew',
  update(rt, frame) {
    const c = netClient();
    const e = !!(keys.KeyE || interactionState.tHold);
    const jump = !!(keys.Space || interactionState.tJump);
    const press = e && !ePrev, jumpPress = jump && !jumpPrev;
    ePrev = e;
    jumpPrev = jump;
    if (!c || c.status !== 'online' || !cameraState.fpv || playerState.m !== 'swim') return leaveCrew();

    if (crewState.slot < 0) {
      const b = boardable();
      if (!b) return;
      hudMode('Subir a bordo [E]', 'Subir');
      if (!press) return;
      crewState.slot = b.ship.slot;
      crewState.x = b.x;
      crewState.z = b.z;
      crewState.y = shipModel.walk.g(b.x, b.z, 0.35);
    }

    const host = remoteShips()?.ships.get(crewState.slot);
    if (!host || host.sinkT !== null || host.lod !== 'detail') return leaveCrew();
    const W = shipModel.walk;
    crewState.yaw = fpvView.yaw - host.hd;

    // No timão: A/D guiam o navio do dono (ordem de leme), E solta; parado, sem andar
    const wheel = nearWheel(crewState.x, crewState.y, crewState.z);
    if (crewWheel.on && !wheel) crewWheel.on = false;
    if (!crewWheel.on && wheel && press) {
      crewWheel.on = true;
      crewWheel.v = 0;
    } else if (crewWheel.on && press) {
      crewWheel.on = false;
      crewOrders.send?.({ k: 'helm', v: 0 });
      crewWheel.v = crewWheel.sent = 0;
    }
    if (crewWheel.on) {
      const steer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
      crewWheel.v = wheelStep(crewWheel.v, Math.max(-1, Math.min(1, steer)), frame.dt);
      crewWheel.sentAt += frame.dt;
      if (crewWheel.sentAt >= 0.12 && Math.abs(crewWheel.v - crewWheel.sent) >= 0.04) {
        crewOrders.send?.({ k: 'helm', v: Math.round(crewWheel.v * 100) / 100 });
        crewWheel.sent = crewWheel.v;
        crewWheel.sentAt = 0;
      }
    }

    // Andar no convés do outro: a mesma regra do convés do próprio navio
    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy;
    let r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
    const l = Math.hypot(f, r);
    if (l > 1) {
      f /= l;
      r /= l;
    }
    const sn = Math.sin(crewState.yaw), cs = Math.cos(crewState.yaw), sp = TUNING.shipWalkSpeed, dt = frame.dt;
    if (crewWheel.on) f = r = 0;
    const nx = crewState.x + (-sn * f + cs * r) * sp * dt;
    const nz = crewState.z + (-cs * f - sn * r) * sp * dt;
    const b = CREW_BOUNDS;
    if (Math.abs(nx) < b.x && W.ok(nx, crewState.z, crewState.x, crewState.z, crewState.y)) crewState.x = nx;
    if (Math.abs(nz) < b.z && W.ok(crewState.x, nz, crewState.x, crewState.z, crewState.y)) crewState.z = nz;
    crewState.y += (W.g(crewState.x, crewState.z, crewState.y) - crewState.y) * Math.min(1, dt * 10);

    // O personagem continua no mundo (modo nadando), preso ao convés do outro navio
    host.group.updateMatrixWorld();
    const w = host.group.localToWorld(_v.set(crewState.x, crewState.y, crewState.z));
    playerState.wx = w.x;
    playerState.y = w.y;
    playerState.wz = w.z;
    playerState.vx = playerState.vy = playerState.vz = 0;
    playerState.air = false;
    playerState.wet = true;
    playerState.onLand = true;
    rt.camera.position.set(w.x, w.y + 1.65, w.z);
    rt.camera.updateMatrixWorld(true);
    rt.camera.getWorldPosition(rt.cameraWorldPos);

    if (jumpPress) {
      // Pula pela borda: a física de nadar continua dali
      leaveCrew();
      playerState.vy = 3;
      playerState.air = true;
      playerState.wet = false;
      playerState.onLand = false;
      return;
    }
    hudMode(
      crewWheel.on
        ? `No timão de ${host.name} · A/D guiam · [E] soltar`
        : wheel
          ? 'Assumir o timão [E]'
          : `A bordo de ${host.name} · Pular para sair`,
      null,
    );
    document.getElementById('gj')?.classList.add('on');
  },
};
