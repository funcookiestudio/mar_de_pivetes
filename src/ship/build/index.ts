import { buildBase } from './base';
import { buildHull } from './hull';
import { buildDecks } from './decks';
import { buildCabin } from './cabin';
import { buildStairs } from './stairs';
import { buildHold } from './hold';
import { buildStern } from './stern';
import { buildHelmStation } from './helmStation';
import { buildSails } from './sails';
import { buildRigging } from './rigging';
import { buildRopeLadders } from './ropeLadders';
import { buildWalkway } from './walkway';
import { buildTail } from './tail';

/** Monta o modelo 3D do navio e suas áreas interativas. Cada etapa devolve o que as seguintes usam. */
export function buildShipModel() {
  const c0 = buildBase();
  const c1 = { ...c0, ...buildHull(c0) };
  const c2 = { ...c1, ...buildDecks(c1) };
  const c3 = { ...c2, ...buildCabin(c2) };
  const c4 = { ...c3, ...buildStairs(c3), ...buildHold(c3) };
  const c5 = { ...c4, ...buildStern(c4) };
  const c6 = { ...c5, ...buildHelmStation(c5) };
  const c7 = { ...c6, ...buildSails(c6) };
  const c8 = { ...c7, ...buildRigging(c7) };
  const c9 = { ...c8, ...buildRopeLadders(c8) };
  const c10 = { ...c9, ...buildWalkway(c9) };
  return buildTail(c10);
}
