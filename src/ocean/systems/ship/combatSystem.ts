import * as THREE from 'three';
import { onRebase } from '../../../core/rebaseCore';
import { netClient } from '../../../net/net';
import type { NetClient } from '../../../net/client';
import { BODY_HP, HULL_HP, RIG_MAX, SINK_MS, type Shot } from '../../../net/protocol';
import { showOrderToast } from '../../../ui/radialOrders';
import { crewCtl, crewOrders, crewState, leaveCrew } from '../../../net/crew';
import { applyRigRotation, applySailHoist } from '../../../ui/radial/actions';
import { fireCannonLocal } from '../../../ui/cannonInput';
import type { CrewCmd } from '../../../net/protocol';
import { GAME, anchorState, shipState } from '../../../core/state';
import { shipModel } from '../../../ship/ship';
import { CannonRig, type ShotCallback } from '../../../combat/cannon/rig';
import { createGameBallisticsEnv } from '../../../combat/cannonEnv';
import { FXSystem } from '../../../combat/cannon/fx';
import { insideHull } from '../../../combat/cannon/ballisticsCore';
import { playCannonSound } from '../../../combat/cannon/sfx';
import type { CannonHitResult, HitCallback } from '../../../combat/cannon/projectiles';
import { sinkPose } from '../../../combat/sinking';
import { remoteShips, spawnAtBerth } from './remoteShipsSystem';
import { resetPlayer } from '../../../player/playerController';
import type { SceneRuntime, SceneSystem } from '../types';

/** Até onde (m) as balas dos outros aparecem e até onde se ouvem. */
export const REMOTE_SHOT = { visible: 400, audible: 150 };

/** Tremor de câmera dos acertos no próprio navio (somado em `cameraShakeSystem`). */
export const combatShake = { v: 0 };

let bound: NetClient | null = null;
/** Canhão sem modelo, no mundo, que desenha as balas dos outros com os mesmos efeitos. */
let remoteRig: CannonRig | null = null;
onRebase((dx, dz) => remoteRig?.rebase(dx, dz));
let remoteEnv: ReturnType<typeof createGameBallisticsEnv> | null = null;
/** Manda à sala cada bala do próprio navio (a última de cada disparo). */
let shotHook: ShotCallback | null = null;
/** O próprio navio afundando há tanto tempo (s), ou null. */
let sinkT: number | null = null;
let hudHp = -1;
/** Velame do próprio navio no último acerto (avisa só quando cai bastante). */
let lastRig = RIG_MAX;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Acerto visual (a sala decide o dano): a bala para no primeiro casco que atravessa, seja de outro jogador ou o
 * próprio (para as balas dos outros). Cascos a menos de 9 m da boca do canhão não contam (o de quem atirou).
 */
const visualHit: HitCallback = (_q, p, ball) => {
  const hit = (): CannonHitResult[] => [{ point: p.clone(), type: 'hull' }];
  const near = (x: number, z: number) => Math.hypot(ball.o.x - x, ball.o.z - z) < 9;
  const ships = remoteShips();
  if (ships) {
    for (const s of ships.ships.values()) {
      if (s.lod === 'hidden' || s.sinkT !== null || near(s.x, s.z)) continue;
      if (insideHull(p.x, p.y, p.z, s.x, s.group.position.y, s.z, s.hd)) return hit();
    }
  }
  if (sinkT === null && !near(shipState.px, shipState.pz) && insideHull(p.x, p.y, p.z, shipState.px, shipState.y, shipState.pz, shipState.hd))
    return hit();
  return null;
};

function ensureRig(rt: SceneRuntime): CannonRig {
  if (remoteRig) return remoteRig;
  const mount = new THREE.Group();
  rt.scene.add(mount);
  remoteEnv = createGameBallisticsEnv();
  remoteRig = new CannonRig({ mount, world: rt.scene, env: remoteEnv, level: 2 });
  remoteRig.root.visible = false;
  remoteRig.hit = visualHit;
  return remoteRig;
}

/** Ordem de um tripulante a bordo: vale no próprio navio (sem afundar, e só se há controle). */
function applyCrewCmd(cmd: CrewCmd): void {
  if (sinkT !== null) return;
  if (cmd.k === 'helm') {
    crewCtl.helm = cmd.v;
    crewCtl.hold = cmd.v !== 0;
  } else if (cmd.k === 'hoist') applySailHoist(cmd.g, cmd.v);
  else if (cmd.k === 'rig') applyRigRotation(cmd.g, cmd.d);
  else if (cmd.k === 'anchor') anchorState.t = cmd.v;
  else fireCannonLocal(cmd.side);
}

function bind(c: NetClient, rt: SceneRuntime): void {
  bound = c;
  crewOrders.send = (cmd) => void c.sendCrewCmd(cmd);
  crewOrders.hostAnchor = () => c.remotePlayers().find((p) => p.slot === crewState.slot)?.s?.anchor ?? 0;
  c.onCrewCmd = (_from, cmd) => applyCrewCmd(cmd);
  shotHook = (r) => {
    const b = r.balls[r.balls.length - 1];
    if (b) c.sendShot(b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z, b.am, r.env.wind.x, r.env.wind.z);
  };
  c.onShot = (s: Shot) => {
    const d = Math.hypot(s.x - shipState.px, s.z - shipState.pz);
    if (d > REMOTE_SHOT.visible) return;
    ensureRig(rt).fireAt(_a.set(s.x, s.y, s.z), _b.set(s.vx, s.vy, s.vz), s.am, d < REMOTE_SHOT.audible);
  };
  c.onHit = (slot, hp, _by, x, y, z, rigLeft) => {
    const rig = ensureRig(rt);
    const p = _a.set(x, y, z);
    for (let i = 0; i < 14; i++) rig.fx.spark(p, FXSystem.rv(5).add(_b.set(0, 3, 0)), 0x9a6a38, 0.16, 1.1, 9);
    if (Math.hypot(x - shipState.px, z - shipState.pz) < REMOTE_SHOT.audible) playCannonSound('hit');
    if (slot === c.slot) {
      combatShake.v = hp > 0 ? 0.5 : 1;
      if (hp <= 0) sinkT = 0;
      else if (rigLeft < lastRig - 14) showOrderToast(`Capitão: Velame avariado (${Math.round((100 * rigLeft) / RIG_MAX)}%)!`);
      lastRig = rigLeft;
    } else {
      const ship = remoteShips()?.ships.get(slot);
      if (ship && hp <= 0) ship.sinkT = 0;
      if (hp <= 0 && crewState.slot === slot) leaveCrew();
    }
  };
  c.onPersonHit = (slot, hp, _by, x, y, z) => {
    const rig = ensureRig(rt);
    const p = _a.set(x, y, z);
    for (let i = 0; i < 8; i++) rig.fx.spark(p, FXSystem.rv(4).add(_b.set(0, 2, 0)), 0xb03030, 0.12, 0.9, 7);
    if (slot !== c.slot) return;
    combatShake.v = hp > 0 ? 0.4 : 0.8;
    showOrderToast(hp > 0 ? `Você foi atingido! (${hp}%)` : 'Você foi atingido e caiu! Renasce no navio em instantes.');
  };
  c.onPersonRevive = (slot) => {
    // Renasce no convés do próprio navio, como ao entrar
    if (slot === c.slot) resetPlayer(rt.camera);
  };
  c.onRevive = (slot) => {
    if (slot !== c.slot) {
      const ship = remoteShips()?.ships.get(slot);
      if (ship) ship.sinkT = null;
      return;
    }
    sinkT = null;
    lastRig = RIG_MAX;
    // Renasce na própria vaga do píer do lado (ou na próxima livre), de pé ao lado do navio, como ao entrar
    spawnAtBerth(rt, c);
  };
}

function unbind(): void {
  if (bound) bound.onShot = bound.onHit = bound.onRevive = bound.onPersonHit = bound.onPersonRevive = bound.onCrewCmd = null;
  crewOrders.send = crewOrders.hostAnchor = null;
  crewCtl.hold = false;
  bound = null;
  shotHook = null;
  sinkT = null;
  hudHp = -1;
  lastRig = RIG_MAX;
  GAME.rig = 100;
  GAME.body = 100;
}

/** Liga (ou desliga, sem conexão) os canhões do próprio navio à sala. */
function hookRigs(rt: SceneRuntime): void {
  for (const rig of rt.shipCannons?.rigs ?? []) {
    rig.hit = shotHook ? visualHit : null;
    rig.onShot = shotHook;
  }
}

/** A vida do casco que a sala decide aparece no anel da bússola (o mesmo `GAME.hp`, 0..100), só quando muda. */
function updateHud(c: NetClient): void {
  GAME.rig = Math.round((100 * c.rigOf()) / RIG_MAX);
  GAME.body = Math.round((100 * c.bodyOf()) / BODY_HP);
  const hp = c.hpOf();
  if (hp === hudHp) return;
  hudHp = hp;
  GAME.hp = Math.round((100 * hp) / HULL_HP);
}

/**
 * Combate entre jogadores: as balas do próprio navio vão à sala, as dos outros chegam e são desenhadas; a sala decide
 * os acertos, e aqui ficam o efeito, o afundamento (do próprio e dos outros), o renascer e a vida no anel da bússola. Sem
 * conexão não faz nada (o canhão volta a ser só deste jogador).
 */
export const combatSystem: SceneSystem = {
  name: 'combat',
  update(rt, frame) {
    const c = netClient();
    const online = !!c && c.status === 'online';
    GAME.online = online;
    if (!online || !c) {
      if (bound) unbind();
    } else if (bound !== c) bind(c, rt);
    hookRigs(rt);
    if (remoteRig) {
      remoteEnv?.sync();
      remoteRig.update(frame.dt);
    }
    if (!online || !c) return;
    const ships = remoteShips();
    if (ships) {
      ships.localSlot = c.slot;
      ships.localShip = shipModel.ship;
      // Quem entrou já afundado (ou perdeu a mensagem) também afunda
      for (const [slot, s] of ships.ships) {
        const dead = c.hpOf(slot) <= 0;
        if (dead && s.sinkT === null) s.sinkT = SINK_MS / 1000;
        else if (!dead && s.sinkT !== null) s.sinkT = null;
      }
    }
    if (sinkT !== null) {
      sinkT += frame.dt;
      const k = sinkPose(sinkT);
      // O navio para e afunda; a física volta a mandar quando renascer
      shipState.v *= Math.exp(-2 * frame.dt);
      shipModel.ship.position.y = shipState.y + k.dy;
      shipModel.ship.rotation.x = shipState.pt + k.pitch;
      shipModel.ship.rotation.z += -k.roll;
    }
    // Encalhe: o jogo avisa o impacto; a sala calcula o dano e devolve a vida do casco
    if (GAME.groundHit > 0) {
      c.sendGround(GAME.groundHit);
      GAME.groundHit = 0;
    }
    updateHud(c);
  },
};
