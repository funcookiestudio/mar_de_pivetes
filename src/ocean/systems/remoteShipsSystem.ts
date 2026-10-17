import { netClient } from '../../net/net';
import { shipState } from '../../core/state';
import { GRAPHICS } from '../../core/graphicsSettings';
import { shipModel } from '../../ship/ship';
import { cameraXZ, RemoteShips } from '../../ship/remote/remoteShips';
import { resolveShipContact } from '../../ship/physics/shipContact';
import type { SceneSystem } from './types';

let ships: RemoteShips | null = null;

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
      return;
    }
    ships ??= new RemoteShips(rt.scene);
    ships.update(c.remotePlayers(), cameraXZ(rt.camera), frame.dt, GRAPHICS.renderDistance);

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
