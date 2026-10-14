import { disposeObject3D } from '../core/disposeObject';
import { buildShipModel } from './build';
export type { InteractionPoint, LanternItem, SailObject, RigObject, LadderObject } from './shipTypes';

type ShipModel = ReturnType<typeof buildShipModel>;

/** Modelo atual do navio, montado em `./build/` (ligação viva do ES; troca depois de `recreateShipModel()`). */
export let shipModel: ShipModel = buildShipModel();

function disposeShipModel(model: ShipModel): void {
  model.ship.removeFromParent();
  disposeObject3D(model.ship, { materials: false });
  for (const material of model.mats) material.dispose();
}

/** Descarta o modelo atual (geometrias e materiais) e monta um navio novo. */
export function recreateShipModel(): ShipModel {
  disposeShipModel(shipModel);
  shipModel = buildShipModel();
  return shipModel;
}
