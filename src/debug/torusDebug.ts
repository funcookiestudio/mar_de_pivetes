import { IS_DEBUG } from '../core/debugProfiler';
import { anchorState, playerState, shipState } from '../core/state';
import { canonicalPos, rebaseIfNeeded, rebaseState, rebaseWorld } from '../core/rebase';
import { WORLD_SIZE } from '../core/torus';
import { SPAWN } from '../world/islands/landmarks';
import { placeShip, remoteShips } from '../ocean/systems/ship/remoteShipsSystem';
import { netClient } from '../net/net';
import { fireCannon } from '../ui/cannonInput';
import { resetPlayer } from '../player/playerController';
import { archipelagoTerrain } from '../world/archipelago';
import type { OceanScene } from '../ocean/OceanScene';

/**
 * Ajudas do mundo em toro (arquivo à parte, baixado sob demanda). A tecla F9 e `goToSeam`/`goHome` valem sempre, para
 * testar também na prévia (que não aceita `?debug=1`); as ajudas de teste (`place`, `net`, `fire`...) só com `?debug=1`.
 */

/** Leva o navio a `dist` m antes da emenda em x (W/2), rumo +x, parado. */
export function goToSeam(scene: OceanScene, dist = 40): void {
  placeShip(scene, WORLD_SIZE / 2 - dist, shipState.pz, Math.PI / 2);
}

/** Linha de texto para o painel: posição local (contínua), canônica e rebases. */
export function torusLine(): string {
  const [cx, cz] = canonicalPos(shipState.px, shipState.pz);
  return `local ${shipState.px.toFixed(1)}, ${shipState.pz.toFixed(1)} | canônica ${cx.toFixed(1)}, ${cz.toFixed(1)} | rebases ${rebaseState.count}`;
}

/** Volta ao píer do posto pirata (vaga de partida), parado. */
export function goHome(scene: OceanScene): void {
  placeShip(scene, SPAWN.x, SPAWN.z, SPAWN.heading);
}

export function installTorusDebug(scene: OceanScene): void {
  const base = { goToSeam: () => goToSeam(scene), goHome: () => goHome(scene), torusLine, WORLD_SIZE };
  const full = { ...base, shipState, playerState, anchorState, rebaseState, rebaseWorld, rebaseIfNeeded, canonicalPos,
    /** Etapa 4 (rede): leva o navio a (x, z) canônicos com o rumo dado (a sala aceita o salto). */
    place: (x: number, z: number, heading: number) => placeShip(scene, x, z, heading),
    net: () => netClient(),
    /** Volta o personagem para o convés do próprio navio (a rede passa a medir a posição pelo navio). */
    board: () => resetPlayer(scene.camera),
    fire: (side: 1 | -1) => fireCannon(side),
    remoteShips: () => remoteShips(),
    terrain: () => archipelagoTerrain };
  (window as unknown as { __torus: typeof full | typeof base }).__torus = IS_DEBUG ? full : base;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F9') {
      e.preventDefault();
      goToSeam(scene);
    }
  });
}
