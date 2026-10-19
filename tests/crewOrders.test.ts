import { afterEach, describe, expect, it } from 'vitest';
import { anchorState, helmState } from '../src/core/state';
import { crewOrders, crewState, routeCrewCmd } from '../src/net/crew';
import { commandedAnchor, orderAnchor, orderHelm, setRigRotation, setSailHoist } from '../src/ui/radial/actions';
import type { CrewCmd } from '../src/net/protocol';

const sent: CrewCmd[] = [];

afterEach(() => {
  crewState.slot = -1;
  crewOrders.send = crewOrders.hostAnchor = null;
  sent.length = 0;
  anchorState.t = 0;
  helmState.t = 0;
});

describe('ordens do tripulante', () => {
  it('sem ser tripulante as ordens valem no próprio navio', () => {
    expect(routeCrewCmd({ k: 'anchor', v: 1 })).toBe(false);
    orderAnchor(1);
    orderHelm(-0.6);
    expect(anchorState.t).toBe(1);
    expect(helmState.t).toBe(-0.6);
    expect(commandedAnchor()).toBe(1);
  });

  it('a bordo do navio de outro, as ordens vão ao dono e o próprio navio não muda', () => {
    crewState.slot = 3;
    crewOrders.send = (c) => void sent.push(c);
    crewOrders.hostAnchor = () => 0.2;
    orderAnchor(1);
    orderHelm(0.6);
    setSailHoist('gavea', 1);
    setRigRotation('main', 'starboard');
    expect(sent).toEqual([
      { k: 'anchor', v: 1 },
      { k: 'helm', v: 0.6 },
      { k: 'hoist', g: 'gavea', v: 1 },
      { k: 'rig', g: 'main', d: 'starboard' },
    ]);
    expect(anchorState.t).toBe(0);
    expect(helmState.t).toBe(0);
    expect(commandedAnchor()).toBe(0.2);
  });

  it('sem conexão (sem destino) a ordem não some: vale no próprio navio', () => {
    crewState.slot = 3;
    orderAnchor(1);
    expect(anchorState.t).toBe(1);
  });
});
