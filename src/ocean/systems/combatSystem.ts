import * as THREE from 'three';
import { netClient } from '../../net/net';
import type { NetClient } from '../../net/client';
import { pickSpawn } from '../../net/spawn';
import { HULL_HP, SINK_MS, type Shot } from '../../net/protocol';
import { crewState, leaveCrew } from '../../net/crew';
import { shipState } from '../../core/state';
import { shipModel } from '../../ship/ship';
import { CannonRig, type ShotCallback } from '../../combat/cannon/rig';
import { createGameBallisticsEnv } from '../../combat/cannonEnv';
import { FXSystem } from '../../combat/cannon/fx';
import { insideHull } from '../../combat/cannon/ballisticsCore';
import { playCannonSound } from '../../combat/cannon/sfx';
import type { CannonHitResult, HitCallback } from '../../combat/cannon/projectiles';
import { sinkPose } from '../../combat/sinking';
import { ILHAS } from '../../world/archipelago';
import { SPAWN } from '../../world/islands/landmarks';
import { placeShip, remoteShips } from './remoteShipsSystem';
import type { SceneRuntime, SceneSystem } from './types';

/** Até onde (m) as balas dos outros aparecem e até onde se ouvem. */
export const REMOTE_SHOT = { visible: 400, audible: 150 };

/** Tremor de câmera dos acertos no próprio navio (somado em `cameraShakeSystem`). */
export const combatShake = { v: 0 };

let bound: NetClient | null = null;
/** Canhão sem modelo, no mundo, que desenha as balas dos outros com os mesmos efeitos. */
let remoteRig: CannonRig | null = null;
let remoteEnv: ReturnType<typeof createGameBallisticsEnv> | null = null;
/** Manda à sala cada bala do próprio navio (a última de cada disparo). */
let shotHook: ShotCallback | null = null;
/** O próprio navio afundando há tanto tempo (s), ou null. */
let sinkT: number | null = null;
let hud: HTMLDivElement | null = null;
let hudHp = -1;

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

function bind(c: NetClient, rt: SceneRuntime): void {
  bound = c;
  shotHook = (r) => {
    const b = r.balls[r.balls.length - 1];
    if (b) c.sendShot(b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z, b.am, r.env.wind.x, r.env.wind.z);
  };
  c.onShot = (s: Shot) => {
    const d = Math.hypot(s.x - shipState.px, s.z - shipState.pz);
    if (d > REMOTE_SHOT.visible) return;
    ensureRig(rt).fireAt(_a.set(s.x, s.y, s.z), _b.set(s.vx, s.vy, s.vz), s.am, d < REMOTE_SHOT.audible);
  };
  c.onHit = (slot, hp, _by, x, y, z) => {
    const rig = ensureRig(rt);
    const p = _a.set(x, y, z);
    for (let i = 0; i < 14; i++) rig.fx.spark(p, FXSystem.rv(5).add(_b.set(0, 3, 0)), 0x9a6a38, 0.16, 1.1, 9);
    if (Math.hypot(x - shipState.px, z - shipState.pz) < REMOTE_SHOT.audible) playCannonSound('hit');
    if (slot === c.slot) {
      combatShake.v = hp > 0 ? 0.5 : 1;
      if (hp <= 0) sinkT = 0;
    } else {
      const ship = remoteShips()?.ships.get(slot);
      if (ship && hp <= 0) ship.sinkT = 0;
      if (hp <= 0 && crewState.slot === slot) leaveCrew();
    }
  };
  c.onRevive = (slot) => {
    if (slot !== c.slot) {
      const ship = remoteShips()?.ships.get(slot);
      if (ship) ship.sinkT = null;
      return;
    }
    sinkT = null;
    // Renasce numa vaga livre, como ao entrar na sala
    const occupied = c.remotePlayers().flatMap((p) => (p.s ? [{ x: p.s.sx, z: p.s.sz }] : []));
    const spot = pickSpawn(c.slot, occupied, (x, z) => ILHAS.tH(x, z), SPAWN);
    placeShip(rt, spot.x, spot.z, spot.heading);
  };
}

function unbind(): void {
  if (bound) bound.onShot = bound.onHit = bound.onRevive = null;
  bound = null;
  shotHook = null;
  sinkT = null;
  if (hud) hud.style.display = 'none';
}

/** Liga (ou desliga, sem conexão) os canhões do próprio navio à sala. */
function hookRigs(rt: SceneRuntime): void {
  for (const rig of rt.shipCannons?.rigs ?? []) {
    rig.hit = shotHook ? visualHit : null;
    rig.onShot = shotHook;
  }
}

function updateHud(c: NetClient): void {
  if (!hud) {
    hud = document.createElement('div');
    hud.id = 'hull-hp';
    hud.setAttribute('aria-label', 'Casco');
    Object.assign(hud.style, {
      position: 'fixed', top: '8px', left: '50%', transform: 'translateX(-50%)', width: '140px', height: '14px',
      border: '1px solid rgba(255,255,255,0.7)', borderRadius: '7px', background: 'rgba(0,0,0,0.45)', overflow: 'hidden',
      pointerEvents: 'none', zIndex: '20', font: '10px/14px sans-serif', color: '#fff', textAlign: 'center',
    });
    hud.innerHTML = '<div style="position:absolute;inset:0;width:100%;background:#3fb950"></div><span style="position:relative"></span>';
    document.body.appendChild(hud);
  }
  hud.style.display = '';
  const hp = c.hpOf();
  if (hp === hudHp) return;
  hudHp = hp;
  const bar = hud.firstElementChild as HTMLDivElement;
  bar.style.width = `${(100 * hp) / HULL_HP}%`;
  bar.style.background = hp > 50 ? '#3fb950' : hp > 25 ? '#d29922' : '#f85149';
  (hud.lastElementChild as HTMLSpanElement).textContent = hp > 0 ? `Casco ${hp}` : 'Afundando…';
}

/**
 * Combate entre jogadores: as balas do próprio navio vão à sala, as dos outros chegam e são desenhadas; a sala decide
 * os acertos, e aqui ficam o efeito, o afundamento (do próprio e dos outros), o renascer e a barra de vida. Sem
 * conexão não faz nada (o canhão volta a ser só deste jogador).
 */
export const combatSystem: SceneSystem = {
  name: 'combat',
  update(rt, frame) {
    const c = netClient();
    const online = !!c && c.status === 'online';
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
    updateHud(c);
  },
};
