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

describe('timão do tripulante', () => {
  it('só ao alcance do timão', async () => {
    const { nearWheel, WHEEL } = await import('../src/net/crew');
    expect(nearWheel(WHEEL.x, WHEEL.y, WHEEL.z)).toBe(true);
    expect(nearWheel(WHEEL.x + 0.8, WHEEL.y, WHEEL.z + 0.5)).toBe(true);
    expect(nearWheel(WHEEL.x + 2, WHEEL.y, WHEEL.z)).toBe(false);
    expect(nearWheel(WHEEL.x, WHEEL.y - 2, WHEEL.z)).toBe(false);
  });
  it('o leme segue A/D, trava em ±1 e volta ao centro solto', async () => {
    const { wheelStep } = await import('../src/net/crew');
    expect(wheelStep(0, 1, 0.1)).toBeCloseTo(0.28);
    expect(wheelStep(0.95, 1, 0.5)).toBe(1);
    expect(wheelStep(-0.5, 0, 0.1)).toBeCloseTo(-0.38);
    expect(wheelStep(0.05, 0, 1)).toBe(0);
  });
  it('sair do navio solta o leme do dono', async () => {
    const { crewWheel, crewOrders, leaveCrew } = await import('../src/net/crew');
    const sent: unknown[] = [];
    crewOrders.send = (c) => sent.push(c);
    crewWheel.on = true;
    leaveCrew();
    expect(sent).toEqual([{ k: 'helm', v: 0 }]);
    expect(crewWheel.on).toBe(false);
    crewOrders.send = null;
  });
});
