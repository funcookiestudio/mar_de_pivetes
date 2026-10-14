import { buildShipModel } from './build';
export type { InteractionPoint, LanternItem, SailObject, RigObject, LadderObject } from './shipTypes';

/** Modelo do navio (singleton). Montado em `./build/`. */
export const shipModel = buildShipModel();
export const ship = shipModel.ship;
export const fl = shipModel.fl;
