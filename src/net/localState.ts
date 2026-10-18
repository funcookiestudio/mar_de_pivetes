import { anchorState, fpvView, helmState, playerState, shipState } from '../core/state';
import { shipModel } from '../ship/ship';
import { crewState } from './crew';
import { AIR_BIT, LAND_BIT, MODE, NOT_ABOARD, type NetState } from './protocol';
import { wrap } from '../core/torus';

/**
 * O próprio estado para mandar à sala. A bordo (no convés ou na escada) a posição do personagem vai nas coordenadas
 * do navio (`fpvView`); nadando ou em terra, no mundo (`playerState.wx/y/wz`). Mundo em toro: o quadro local é contínuo
 * (sem emenda) e a rede é canônica, então navio e personagem no mundo vão com `wrap`; a sala mede tudo com `wrapDelta`, e
 * cruzar a emenda é um passo comum (sem `RESPAWN_BIT`).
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
        (airborne ? AIR_BIT : 0),
    aboard: crew ? crewState.slot : aboard ? slot : NOT_ABOARD,
    px: crew ? crewState.x : aboard ? fpvView.x : wrap(playerState.wx),
    py: crew ? crewState.y : aboard ? fpvView.y : playerState.y,
    pz: crew ? crewState.z : aboard ? fpvView.z : wrap(playerState.wz),
    yaw: crew ? crewState.yaw : fpvView.yaw,
  };
}
