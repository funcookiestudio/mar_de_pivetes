import { anchorState, fpvView, helmState, playerState, shipState } from '../core/state';
import { shipModel } from '../ship/ship';
import { crewState } from './crew';
import { AIR_BIT, LAND_BIT, MODE, NOT_ABOARD, RESPAWN_BIT, type NetState } from './protocol';
import { rebaseState } from '../core/rebaseCore';
import { WORLD_SIZE, wrap } from '../core/torus';

/**
 * PROVISÓRIO (etapa 3 do mundo em toro; a etapa 4 troca por rede e servidor canônicos): o quadro local não tem emenda,
 * então a rede recebe a posição canônica (wrap) e, no primeiro estado depois de cruzar a emenda, o `RESPAWN_BIT`, que a
 * sala aceita como salto (uma vez por 5 s). Sem isso o teste de teleporte da sala congelaria quem cruza a emenda.
 */
const lastImage = { sx: NaN, sz: NaN, px: NaN, pz: NaN };
// (soma o que o rebase já removeu: o rebase em si não é uma travessia)
const imageOf = (v: number, off: number) => Math.round((v + off - wrap(v + off)) / WORLD_SIZE);
/** Imagem mudou desde o último estado? (a primeira chamada só guarda) */
function crossed(key: keyof typeof lastImage, v: number, off: number): boolean {
  const k = imageOf(v, off);
  const was = lastImage[key];
  lastImage[key] = k;
  return was === was && was !== k;
}

/**
 * O próprio estado para mandar à sala. A bordo (no convés ou na escada) a posição do personagem vai nas coordenadas
 * do navio (`fpvView`); nadando ou em terra, no mundo (`playerState.wx/y/wz`).
 */
export function readLocalState(slot: number): NetState {
  const aboard = playerState.m === 'ship' || playerState.m === 'climb';
  // Nadando, `wet` falso é no ar; a bordo, `air` é o pulo
  const airborne = playerState.m === 'swim' ? !playerState.wet : playerState.air;
  let sail = 0;
  for (const s of shipModel.sails) sail += s.d;
  if (shipModel.sails.length) sail /= shipModel.sails.length;
  // Tripulante no navio de outro: de pé no convés dele, nas coordenadas dele
  const crew = crewState.slot >= 0;
  const onFootWorld = !crew && !aboard;
  const cx = crossed('sx', shipState.px, rebaseState.offX), cz = crossed('sz', shipState.pz, rebaseState.offZ);
  let jump = cx || cz;
  if (onFootWorld) {
    const a = crossed('px', playerState.wx, rebaseState.offX), b = crossed('pz', playerState.wz, rebaseState.offZ);
    jump = jump || a || b;
  }
  return {
    sx: wrap(shipState.px),
    sz: wrap(shipState.pz),
    sy: shipState.y,
    hd: shipState.hd,
    v: shipState.v,
    heel: shipState.heel,
    pitch: shipState.pt,
    sail,
    helm: helmState.a,
    anchor: anchorState.d,
    mode: crew
      ? MODE.ship
      : MODE[playerState.m] |
        (playerState.m === 'swim' && playerState.onLand ? LAND_BIT : 0) |
        (airborne ? AIR_BIT : 0) |
        (jump ? RESPAWN_BIT : 0),
    aboard: crew ? crewState.slot : aboard ? slot : NOT_ABOARD,
    px: crew ? crewState.x : aboard ? fpvView.x : wrap(playerState.wx),
    py: crew ? crewState.y : aboard ? fpvView.y : playerState.y,
    pz: crew ? crewState.z : aboard ? fpvView.z : wrap(playerState.wz),
    yaw: crew ? crewState.yaw : fpvView.yaw,
  };
}
