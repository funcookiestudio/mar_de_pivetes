import { netClient } from '../../../net/net';
import type { NetClient } from '../../../net/client';
import { cellIndex, type FxKind } from '../../../net/protocol';
import { TerrainOutbox } from '../../../net/terrainSync';
import { playerState, shipState } from '../../../core/state';
import { archipelagoTerrain, type ArchipelagoTerrainManager } from '../../../world/archipelago';
import type { SceneSystem } from '../types';

/** Até onde (m) os efeitos das ferramentas dos outros aparecem e até onde se ouvem. */
export const REMOTE_FX = { visible: 200, audible: 70 };

/** Onde o jogador está, como a sala confere o alcance: o personagem fora do navio, o navio a bordo. */
function where(): { x: number; z: number } {
  return playerState.m === 'swim' ? { x: playerState.wx, z: playerState.wz } : { x: shipState.px, z: shipState.pz };
}

let bound: NetClient | null = null;
let outbox: TerrainOutbox | null = null;
/** Entrada na sala e instância do terreno em que o mundo da sala já foi aplicado. */
let appliedSession = -1;
let appliedTerrain: ArchipelagoTerrainManager | null = null;

const onCells = (coarse: number[], fine: number[]) => outbox?.mark(coarse, fine);
const onFx = (k: FxKind, x: number, y: number, z: number) => bound?.sendFx(k, x, y, z);

function bind(c: NetClient): void {
  bound = c;
  outbox = new TerrainOutbox({
    readCoarse: (k) => archipelagoTerrain.edits.get(k) ?? null,
    readFine: (k) => {
      const [a, b] = cellIndex(k);
      return archipelagoTerrain.fine.get(a, b) ?? null;
    },
    where,
    send: (coarse, fine) => c.sendTerrain(coarse, fine),
    now: () => performance.now(),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
  });
  c.onTerrain = (coarse, fine) => {
    // Antes de aplicar o mundo da sala, o que chega já está no espelho do cliente e vem junto com ele
    if (appliedSession === c.session && appliedTerrain === archipelagoTerrain) archipelagoTerrain.applyCells(coarse, fine);
  };
  c.onFx = (k, x, y, z) => {
    const p = where();
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < REMOTE_FX.visible) archipelagoTerrain.remoteFx(k, x, y, z, d < REMOTE_FX.audible);
  };
}

/** Desliga os ganchos do terreno (sem conexão o terreno volta a ser só deste jogador). */
function unhook(): void {
  if (archipelagoTerrain.onCellsChanged === onCells) archipelagoTerrain.onCellsChanged = undefined;
  if (archipelagoTerrain.onFx === onFx) archipelagoTerrain.onFx = undefined;
  outbox?.clear();
  appliedSession = -1;
  appliedTerrain = null;
}

/**
 * Terreno compartilhado: ao entrar na sala, o mundo dela substitui as alterações locais; o que este jogador cava,
 * aterra, pica ou explode vai à sala (células e efeito), e o que os outros fazem chega e é aplicado aqui.
 */
export const terrainNetSystem: SceneSystem = {
  name: 'terrainNet',
  update() {
    const c = netClient();
    if (!c || c.status !== 'online') return unhook();
    if (bound !== c) bind(c);
    if (appliedSession !== c.session || appliedTerrain !== archipelagoTerrain) {
      outbox?.clear();
      archipelagoTerrain.replaceWorld(c.worldSnapshot());
      appliedSession = c.session;
      appliedTerrain = archipelagoTerrain;
    }
    archipelagoTerrain.onCellsChanged = onCells;
    archipelagoTerrain.onFx = onFx;
  },
};
