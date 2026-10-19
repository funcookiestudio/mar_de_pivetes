import { shipModel } from '../../ship/ship';
import { anchorState, helmState } from '../../core/state';
import { crewOrders, routeCrewCmd } from '../../net/crew';
import type { CrewCmd } from '../../net/protocol';

export { showOrderToast } from './orderToast';

/** Abre as velas do grupo no próprio navio (ordem aplicada; `setSailHoist` decide se vai ao dono do navio). */
export function applySailHoist(group: string, hoistVal: number) {
  if (!shipModel || !shipModel.sails) return;
  shipModel.sails.forEach(so => {
    if (group === 'all') {
      so.t = hoistVal;
    } else if (group === 'front' && so.name === 'Bujarrona') {
      so.t = hoistVal;
    } else if (group === 'grande' && so.name === 'Grande') {
      so.t = hoistVal;
    } else if (group === 'gavea' && so.name === 'Gávea') {
      so.t = hoistVal;
    } else if (group === 'joanete' && so.name === 'Joanete') {
      so.t = hoistVal;
    } else if (group === 'rear' && so.name === 'Mezena') {
      so.t = hoistVal;
    } else if (group === 'main' && (so.name === 'Grande' || so.name === 'Gávea' || so.name === 'Joanete')) {
      so.t = hoistVal;
    }
  });
}

/** Gira as vergas do grupo no próprio navio. */
export function applyRigRotation(group: string, dir: string) {
  if (!shipModel || !shipModel.rigs) return;
  shipModel.rigs.forEach(g => {
    let targetAngle = 0;
    if (dir === 'port') targetAngle = -g.lim;
    else if (dir === 'starboard') targetAngle = g.lim;
    else targetAngle = 0;

    if (group === 'all') {
      g.t = targetAngle;
    } else if (group === 'front' && g.name === 'Bujarrona') {
      g.t = targetAngle;
    } else if (group === 'main' && g.name === 'Principal') {
      g.t = targetAngle;
    } else if (group === 'rear' && g.name === 'Mezena') {
      g.t = targetAngle;
    }
  });
}

/** Ordem de velas: de tripulante a bordo do navio de outro, vai ao dono; senão vale no próprio navio. */
export function setSailHoist(group: string, hoistVal: number) {
  if (routeCrewCmd({ k: 'hoist', g: group as Extract<CrewCmd, { k: 'hoist' }>['g'], v: hoistVal })) return;
  applySailHoist(group, hoistVal);
}

export function setRigRotation(group: string, dir: string) {
  if (routeCrewCmd({ k: 'rig', g: group as Extract<CrewCmd, { k: 'rig' }>['g'], d: dir as 'port' | 'starboard' | 'center' })) return;
  applyRigRotation(group, dir);
}

/** Âncora: 1 lançar, 0 içar; de tripulante vai ao dono. Devolve o estado pedido (para o aviso). */
export function orderAnchor(v: 0 | 1): void {
  if (routeCrewCmd({ k: 'anchor', v })) return;
  anchorState.t = v;
}

/** Âncora lançada agora (0..1) no navio que as ordens comandam: o próprio, ou o do dono a bordo. */
export function commandedAnchor(): number {
  return crewOrders.hostAnchor?.() ?? anchorState.t;
}

/** Leme preso: −1 bombordo .. 1 boreste, 0 centra; de tripulante vai ao dono. */
export function orderHelm(v: number): void {
  if (routeCrewCmd({ k: 'helm', v })) return;
  helmState.t = v;
}
