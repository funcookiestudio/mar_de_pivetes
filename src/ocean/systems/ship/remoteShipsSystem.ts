import { nearestImage, wrapDelta } from '../../../core/torus';
import { onRebase } from '../../../core/rebaseCore';
import { netClient, netRespawn } from '../../../net/net';
import type { NetClient } from '../../../net/client';
import { pickBerth } from '../../../net/spawn';
import { anchorState, shipState } from '../../../core/state';
import { GRAPHICS } from '../../../core/graphicsSettings';
import { shipModel } from '../../../ship/ship';
import { cameraXZ, RemoteShips } from '../../../ship/remote/remoteShips';
import { resolveShipContact } from '../../../ship/physics/shipContact';
import { archipelagoTerrain } from '../../../world/archipelago';
import { SPAWN } from '../../../world/islands/landmarks';
import { FACTION_BERTHS, FACTION_HOME } from '../../../world/islands/berths';
import { placeOnFoot } from '../../../player/playerController';
import { applyShipFaction } from '../../../ship/shipFaction';
import type { Faction } from '../../../net/faction';
import { waveHeightAt } from '../../../world/ocean';
import type { SceneRuntime, SceneSystem } from '../types';

let ships: RemoteShips | null = null;
onRebase((dx, dz) => ships?.rebase(dx, dz));
/** Já escolheu onde o navio nasce nesta conexão? E há quanto tempo (s) espera os outros navios aparecerem. */
let spawned = false;
/** Cores do lado já postas no próprio navio (refeitas se o navio é remontado). */
let dressed: { model: typeof shipModel; faction: Faction } | null = null;
let spawnWait = 0;
/** Espera máxima (s) pelo primeiro estado de cada jogador antes de escolher a vaga. */
const SPAWN_WAIT = 1;
/** Só muda de lugar quem ainda está no píer (a menos de tanto): quem já saiu navegando fica onde está. */
const SPAWN_AT_DOCK = 20;
/** Espera máxima (s) pela ilha do próprio lado (a da Marinha chega depois da abertura) antes de pôr alguém no cais. */
const HOME_WAIT = 12;

/** Os navios de quem está na sala (só existem conectado). */
export function remoteShips(): RemoteShips | null {
  return ships;
}

/**
 * Navios dos outros jogadores: cria e tira conforme entram e saem, escolhe o detalhe pela distância e empurra o
 * próprio navio para fora deles. Roda depois do navio local e antes da câmera. Sem conexão não faz nada.
 */
export const remoteShipsSystem: SceneSystem = {
  name: 'remoteShips',
  update(rt, frame) {
    const c = netClient();
    // O próprio navio com as cores do lado escolhido (sem conexão, o de sempre)
    const want: Faction = c ? c.faction : 'pirata';
    if (dressed?.model !== shipModel || dressed.faction !== want) {
      if (dressed || want !== 'pirata') applyShipFaction(shipModel, want);
      dressed = { model: shipModel, faction: want };
    }
    if (!c || c.status !== 'online') {
      if (ships) {
        ships.dispose();
        ships = null;
      }
      spawned = false;
      spawnWait = 0;
      return;
    }
    ships ??= new RemoteShips(rt.scene);
    const players = c.remotePlayers();
    ships.update(players, cameraXZ(rt.camera), frame.dt, GRAPHICS.renderDistance, (slot) => ({ hp: c.hpOf(slot), rig: c.rigOf(slot), body: c.bodyOfSlot(slot) }));

    // Cada jogador nasce na própria vaga do píer do lado dele, de pé no dedo ao lado do navio
    if (!spawned) {
      spawnWait += frame.dt;
      // O cais da Marinha só existe (com chão) quando a ilha dela chega
      const homeReady = rt.islandProps.ensureLoaded(FACTION_HOME[c.faction]) || spawnWait >= HOME_WAIT;
      if (homeReady && (players.every((p) => p.s) || spawnWait >= SPAWN_WAIT)) {
        spawned = true;
        if (atStart(c)) spawnAtBerth(rt, c);
        c.markPlaced();
      }
    }

    const ox = shipState.px, oz = shipState.pz;
    resolveShipContact(shipState, ships.active());
    if (ox !== shipState.px || oz !== shipState.pz) {
      shipModel.ship.position.x = shipState.px;
      shipModel.ship.position.z = shipState.pz;
      rt.uniforms.uShipPos.value.x = shipState.px;
      rt.uniforms.uShipPos.value.z = shipState.pz;
    }
  },
};

/** O navio ainda está onde o jogo começa ou no píer do próprio lado (quem saiu navegando e reconectou fica onde está). */
function atStart(c: NetClient): boolean {
  const near = (x: number, z: number) => Math.hypot(wrapDelta(shipState.px, x), wrapDelta(shipState.pz, z)) < SPAWN_AT_DOCK;
  return near(SPAWN.x, SPAWN.z) || FACTION_BERTHS[c.faction].some((b) => near(b.x, b.z));
}

/**
 * Põe o navio na vaga do jogador (ou na próxima livre do mesmo lado), fundeado e de velas arriadas, e o jogador de pé
 * no dedo do píer ao lado dele. Ao entrar e ao renascer depois de afundar.
 */
export function spawnAtBerth(rt: SceneRuntime, c: NetClient): void {
  const berths = FACTION_BERTHS[c.faction];
  const occupied = c.remotePlayers().flatMap((p) => (p.s ? [{ x: p.s.sx, z: p.s.sz }] : []));
  const b = berths[pickBerth(berths, Math.max(0, c.berth), occupied)];
  placeShip(rt, b.x, b.z, b.heading);
  anchorState.t = anchorState.d = anchorState.set = 1;
  for (const s of shipModel.sails) s.t = s.d = 0;
  placeOnFoot(rt.camera, rt.scene, b.foot.x, b.foot.y, b.foot.z, b.foot.yaw, shipState);
}

/** Leva o navio local (parado, com a âncora no lugar) para (x, z) com o rumo dado; a sala aceita o salto. */
export function placeShip(rt: SceneRuntime, cx: number, cz: number, heading: number): void {
  // Mundo em toro: o alvo é canônico; vai para a imagem mais perto do quadro local atual
  const x = nearestImage(cx, shipState.px), z = nearestImage(cz, shipState.pz);
  if (x === shipState.px && z === shipState.pz) return;
  shipState.px = x;
  shipState.pz = z;
  shipState.hd = heading;
  shipState.v = shipState.sw = shipState.r = 0;
  shipState.y = waveHeightAt(x, z) + 0.15;
  // O ferro fica à frente da proa, como no começo do jogo e em updShipPhysics
  anchorState.ax = x + Math.sin(heading) * 4.8;
  anchorState.az = z + Math.cos(heading) * 4.8;
  shipModel.ship.position.x = x;
  shipModel.ship.position.z = z;
  rt.uniforms.uShipPos.value.x = x;
  rt.uniforms.uShipPos.value.z = z;
  archipelagoTerrain.stream(x, z, true);
  rt.farTerrain.update(x, z);
  rt.terrainHeightmap.update(x, z, true);
  netRespawn();
}
