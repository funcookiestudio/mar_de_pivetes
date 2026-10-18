import { netClient, netRespawn } from '../../net/net';
import { pickSpawn } from '../../net/spawn';
import { anchorState, shipState } from '../../core/state';
import { GRAPHICS } from '../../core/graphicsSettings';
import { shipModel } from '../../ship/ship';
import { cameraXZ, RemoteShips } from '../../ship/remote/remoteShips';
import { resolveShipContact } from '../../ship/physics/shipContact';
import { archipelagoTerrain, ILHAS } from '../../world/archipelago';
import { DOCK_SPAWNS, SPAWN } from '../../world/islands/landmarks';
import { waveHeightAt } from '../../world/ocean';
import type { SceneRuntime, SceneSystem } from './types';

let ships: RemoteShips | null = null;
/** Já escolheu onde o navio nasce nesta conexão? E há quanto tempo (s) espera os outros navios aparecerem. */
let spawned = false;
let spawnWait = 0;
/** Espera máxima (s) pelo primeiro estado de cada jogador antes de escolher a vaga. */
const SPAWN_WAIT = 1;
/** Só muda de lugar quem ainda está no píer (a menos de tanto): quem já saiu navegando fica onde está. */
const SPAWN_AT_DOCK = 20;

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
    ships.update(players, cameraXZ(rt.camera), frame.dt, GRAPHICS.renderDistance);

    // Todos nascem no mesmo píer: cada jogador vai para a própria vaga, longe dos outros navios
    if (!spawned) {
      spawnWait += frame.dt;
      if (players.every((p) => p.s) || spawnWait >= SPAWN_WAIT) {
        spawned = true;
        if (Math.hypot(shipState.px - SPAWN.x, shipState.pz - SPAWN.z) < SPAWN_AT_DOCK) {
          const occupied = players.flatMap((p) => (p.s ? [{ x: p.s.sx, z: p.s.sz }] : []));
          const spot = pickSpawn(c.slot, occupied, (x, z) => ILHAS.tH(x, z), DOCK_SPAWNS);
          placeShip(rt, spot.x, spot.z, spot.heading);
        }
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

/** Leva o navio local (parado, com a âncora no lugar) para (x, z) com o rumo dado; a sala aceita o salto. */
export function placeShip(rt: SceneRuntime, x: number, z: number, heading: number): void {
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
