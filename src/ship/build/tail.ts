import { mergeStaticMeshes } from './mergeStatic';
import { disableTinyShadows, TINY_SHADOW_RADIUS } from '../../core/shadowCull';
import { helmState } from '../../core/state';
import type { buildBase } from './base';
import type { buildHull } from './hull';
import type { buildDecks } from './decks';
import type { buildCabin } from './cabin';
import type { buildStairs } from './stairs';
import type { buildStern } from './stern';
import type { buildHelmStation } from './helmStation';
import type { buildSails } from './sails';
import type { buildRigging } from './rigging';
import type { buildRopeLadders } from './ropeLadders';
import type { buildWalkway } from './walkway';

/** Fecha o navio e devolve o modelo com todas as peças expostas. */
export function buildTail(c: ReturnType<typeof buildBase> & ReturnType<typeof buildHull> & ReturnType<typeof buildDecks> & ReturnType<typeof buildCabin> & ReturnType<typeof buildStairs> & ReturnType<typeof buildStern> & ReturnType<typeof buildHelmStation> & ReturnType<typeof buildSails> & ReturnType<typeof buildRigging> & ReturnType<typeof buildRopeLadders> & ReturnType<typeof buildWalkway>) {
  const { G, anc, arope, cap, fl, flagJolly, flagNavy, inter, ladderDims, ladders, lanterns, mats, rigs, sailM, sails, ship, vc, walk, wh, whm } = c;

  ship.rotation.order = 'YXZ';

  const model = {
    ship,
    fl,
    /** Lado (multiplayer): as duas bandeiras, o pano das velas e o material da cor por vértice (faixa do casco). */
    faction: { flagJolly, flagNavy, sail: sailM, vc },
    mats,
    sails,
    rigs,
    walk,
    inter,
    wh,
    helm: helmState,
    anc,
    arope,
    cap,
    lad: ladderDims,
    ladders,
    whg: whm.map((o) => G(o, 'h')),
    lanterns
  };

  // Último passo: tudo que o jogo referencia (model) fica intacto; o resto vira uma malha por material.
  const { ship: _root, ...refs } = model;
  mergeStaticMeshes(ship, refs);
  // Vergas: o que é fixo em cada pivô (verga, pontas, apoio) vira uma malha por material dentro dele
  for (const r of rigs) {
    if (r.piv) mergeStaticMeshes(r.piv, {}, (m) => m.userData.staticInPivot === true);
  }
  // Peças pequenas e lisas não dão sombra que se note (a sombra dobra a chamada de desenho de cada uma)
  disableTinyShadows(ship, TINY_SHADOW_RADIUS);
  return model;
}
