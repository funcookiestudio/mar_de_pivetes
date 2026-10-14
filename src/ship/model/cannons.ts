import * as THREE from 'three';
import { CannonRig } from '../../combat/cannon/rig';
import { createGameBallisticsEnv } from '../../combat/cannonEnv';
import { CANNON_CTRL, SLEW_AZ, SLEW_ELEV } from '../../combat/cannon/cannonState';
import { rigAzimuth } from '../../combat/cannon/cannonAim';
import { shipModel } from '../ship';

export const CANNON_SLOTS = [
  { side: 1, z: 0.3 },
  { side: -1, z: 0.3 }
];
export const CANNON_DEFAULT_LEVEL = 2;
export const CANNON_DEBUG_AUTOFIRE = false;
export const CANNON_SCALE = 0.72;

export interface ShipCannonEntry {
  rig: CannonRig;
  side: 1 | -1;
}

export function getGunwaleSlotPos(side: number, z: number): { x: number; y: number; z: number } {
  const s = shipModel.walk.rY(z);
  const w = shipModel.walk.edge(z, s);
  return {
    x: side * (w - 0.02),
    y: s + 0.03,
    z
  };
}

export function buildShipCannons(
  mount: THREE.Object3D,
  world: THREE.Scene,
  walkObstacles: number[][],
  interactions: any[] = []
): {
  rigs: CannonRig[];
  entries: ShipCannonEntry[];
  fireSide(side: 1 | -1, shipVel: THREE.Vector3): boolean;
  reload(side: 1 | -1): { progress: number; stage: string; ready: boolean };
  update(dt: number, shipVel: THREE.Vector3): void;
  dispose(): void;
} {
  const env = createGameBallisticsEnv();
  const addedObstacles: number[][] = [];
  const addedInteractions: any[] = [];

  const cannonEntries: ShipCannonEntry[] = CANNON_SLOTS.map((slot) => {
    const rig = new CannonRig({
      mount,
      world,
      env,
      level: CANNON_DEFAULT_LEVEL,
      elev: CANNON_CTRL.elevDeg,
      az: 0,
      ammo: CANNON_CTRL.ammo,
      charge: CANNON_CTRL.charge
    });

    const pos = getGunwaleSlotPos(slot.side, slot.z);
    rig.root.position.set(pos.x, pos.y, pos.z);
    rig.root.rotation.y = slot.side > 0 ? 0 : Math.PI;
    rig.root.scale.setScalar(CANNON_SCALE);

    const it = {
      t: 'cannon',
      side: slot.side,
      pos: new THREE.Vector3(slot.side * (Math.abs(pos.x) - 0.35), pos.y - 0.1, slot.z),
      label: slot.side > 0 ? 'Canhão · Bombordo' : 'Canhão · Estibordo'
    };
    interactions.push(it);
    addedInteractions.push(it);

    // Obstáculo sutil próximo à borda para evitar atravessar o pedestal
    const o = [slot.side * (Math.abs(pos.x) - 0.22), slot.z, 0.32];
    walkObstacles.push(o);
    addedObstacles.push(o);

    return { rig, side: slot.side as (1 | -1) };
  });

  const rigs = cannonEntries.map((e) => e.rig);

  let salvoTimer = 0;
  let salvoQueue: Array<{ rig: CannonRig; delay: number }> = [];

  return {
    rigs,
    entries: cannonEntries,
    fireSide(side: 1 | -1, shipVel: THREE.Vector3): boolean {
      let firedAny = false;
      for (const entry of cannonEntries) {
        if (entry.side === side) {
          if (entry.rig.reload <= 0) {
            const didFire = entry.rig.fire(shipVel);
            if (didFire) firedAny = true;
          }
        }
      }
      return firedAny;
    },
    reload(side: 1 | -1): { progress: number; stage: string; ready: boolean } {
      const entry = cannonEntries.find((e) => e.side === side);
      if (!entry) {
        return { progress: 1, stage: 'Pronto', ready: true };
      }
      return {
        progress: entry.rig.progress,
        stage: entry.rig.stageName,
        ready: entry.rig.reload <= 0
      };
    },
    update(dt: number, shipVel: THREE.Vector3): void {
      const approach = (cur: number, target: number, maxStep: number) => Math.abs(target - cur) <= maxStep ? target : cur + Math.sign(target - cur) * maxStep;
      for (const entry of cannonEntries) {
        const rig = entry.rig;
        rig.ammo = CANNON_CTRL.ammo;
        rig.charge = CANNON_CTRL.charge;
        const e = approach(rig.elev, CANNON_CTRL.elevDeg, SLEW_ELEV * dt);
        const a = approach(rig.az, rigAzimuth(entry.side, CANNON_CTRL.azDeg), SLEW_AZ * dt);
        if (e !== rig.elev || a !== rig.az) rig.aim(e, a);
      }

      env.sync();
      for (const entry of cannonEntries) {
        entry.rig.update(dt);
      }

      if (CANNON_DEBUG_AUTOFIRE) {
        salvoTimer += dt;
        if (salvoTimer >= 5) {
          salvoTimer = 0;
          salvoQueue = rigs.map((rig, i) => ({ rig, delay: i * 0.25 }));
        }

        if (salvoQueue.length > 0) {
          for (let i = salvoQueue.length - 1; i >= 0; i--) {
            salvoQueue[i].delay -= dt;
            if (salvoQueue[i].delay <= 0) {
              salvoQueue[i].rig.fire(shipVel);
              salvoQueue.splice(i, 1);
            }
          }
        }
      }
    },
    dispose(): void {
      salvoQueue.length = 0;
      for (const entry of cannonEntries) {
        entry.rig.dispose();
      }
      for (const o of addedObstacles) {
        const idx = walkObstacles.indexOf(o);
        if (idx !== -1) {
          walkObstacles.splice(idx, 1);
        }
      }
      for (const it of addedInteractions) {
        const idx = interactions.indexOf(it);
        if (idx !== -1) {
          interactions.splice(idx, 1);
        }
      }
    }
  };
}
