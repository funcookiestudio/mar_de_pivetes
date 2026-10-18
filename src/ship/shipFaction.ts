import * as THREE from 'three';
import type { Faction } from '../net/faction';
import { FACTION_STYLE, paintStripe } from './factionStyle';
import type { shipModel as ShipModelValue } from './ship';

type ShipModel = typeof ShipModelValue;

/**
 * Veste o próprio navio com as cores do lado: bandeira (troca qual das duas aparece), cor das velas (uma cor de
 * material) e faixa do casco (cor por vértice da malha fundida). Nada de malha ou desenho a mais.
 */
export function applyShipFaction(model: ShipModel, f: Faction): void {
  const { flagJolly, flagNavy, sail, vc } = model.faction;
  flagJolly.visible = f === 'pirata';
  flagNavy.visible = f === 'marinha';
  (sail as THREE.MeshStandardMaterial).color.setHex(FACTION_STYLE[f].sail);
  model.ship.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== vc) return;
    const col = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (col && paintStripe(col.array as Float32Array, f) > 0) col.needsUpdate = true;
  });
}
