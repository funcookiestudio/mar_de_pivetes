import { anchorState, fpvView, helmState, playerState, shipState } from '../core/state';
import { shipModel } from '../ship/ship';
import { AIR_BIT, LAND_BIT, MODE, NOT_ABOARD, type NetState } from './protocol';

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
  return {
    sx: shipState.px,
    sz: shipState.pz,
    sy: shipState.y,
    hd: shipState.hd,
    v: shipState.v,
    heel: shipState.heel,
    pitch: shipState.pt,
    sail,
    helm: helmState.a,
    anchor: anchorState.d,
    mode:
      MODE[playerState.m] | (playerState.m === 'swim' && playerState.onLand ? LAND_BIT : 0) | (airborne ? AIR_BIT : 0),
    aboard: aboard ? slot : NOT_ABOARD,
    px: aboard ? fpvView.x : playerState.wx,
    py: aboard ? fpvView.y : playerState.y,
    pz: aboard ? fpvView.z : playerState.wz,
    yaw: fpvView.yaw,
  };
}
