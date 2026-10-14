import * as THREE from 'three';
import { shipModel } from '../ship/ship';
import { shipState } from '../core/state';
import { CannonRig } from '../combat/cannon/rig';
import { createGameBallisticsEnv } from '../combat/cannonEnv';
import { CANNON_SCALE } from '../ship/model/cannons';

export enum PirateShipState {
  ROAMING,
  ATTACKING,
  RAMMING,
  SINKING,
  DEAD
}

export class PirateShip {
  public group: THREE.Group = new THREE.Group();
  public state: PirateShipState = PirateShipState.ROAMING;
  public hp: number = 100;
  private speed: number = 2.0;
  private turnSpeed: number = 0.5;
  private target: THREE.Vector3 | null = null;
  private detectionRadius: number = 50.0;
  private attackRadius: number = 20.0;
  private cannons: CannonRig[] = [];

  constructor(private world: THREE.Scene, position: THREE.Vector3) {
    this.group.position.copy(position);
    this.group.rotation.y = Math.random() * Math.PI * 2;
    
    // Add visual model (using base ship mesh for now as placeholder)
    const visual = shipModel.ship.clone(true);
    this.group.add(visual);
    this.world.add(this.group);

    // Initialize cannons (simplified)
    const env = createGameBallisticsEnv();
    for (let i = 0; i < 2; i++) {
        const rig = new CannonRig({
            mount: this.group,
            world: this.world,
            env,
            level: 1,
        });
        rig.root.position.set(i === 0 ? 1 : -1, 0.5, 0);
        rig.root.scale.setScalar(CANNON_SCALE);
        this.cannons.push(rig);
    }
  }

  public update(dt: number, playerPos: THREE.Vector3) {
    if (this.state === PirateShipState.DEAD || this.state === PirateShipState.SINKING) {
        if (this.state === PirateShipState.SINKING) {
            this.group.position.y -= dt * 0.5;
            if (this.group.position.y < -5) this.state = PirateShipState.DEAD;
        }
        return;
    }

    const distToPlayer = this.group.position.distanceTo(playerPos);

    // AI Logic
    switch (this.state) {
        case PirateShipState.ROAMING:
            if (distToPlayer < this.detectionRadius) {
                this.state = PirateShipState.ATTACKING;
            } else {
                this.group.rotation.y += Math.sin(Date.now() * 0.001) * 0.01;
                this.group.translateZ(this.speed * dt);
            }
            break;
        case PirateShipState.ATTACKING:
            if (distToPlayer > this.detectionRadius + 20) {
                this.state = PirateShipState.ROAMING;
            } else if (distToPlayer < this.attackRadius) {
                this.state = PirateShipState.RAMMING;
            } else {
                // Move towards player
                this.rotateTowards(playerPos, dt);
                this.group.translateZ(this.speed * dt);
                // Fire cannons
                this.cannons.forEach(c => c.fire(new THREE.Vector3(0,0,0))); // Placeholder ship velocity
            }
            break;
        case PirateShipState.RAMMING:
            this.rotateTowards(playerPos, dt);
            this.group.translateZ(this.speed * 2 * dt);
            if (distToPlayer > this.attackRadius + 5) this.state = PirateShipState.ATTACKING;
            break;
    }

    // Update Cannons
    this.cannons.forEach(c => c.update(dt));
  }

  private rotateTowards(target: THREE.Vector3, dt: number) {
    const direction = new THREE.Vector3().subVectors(target, this.group.position).normalize();
    const targetRotation = Math.atan2(direction.x, direction.z);
    this.group.rotation.y += (targetRotation - this.group.rotation.y) * this.turnSpeed * dt;
  }

  public takeDamage(amount: number) {
    this.hp -= amount;
    if (this.hp <= 0 && this.state !== PirateShipState.SINKING) {
        this.state = PirateShipState.SINKING;
    }
  }

  public dispose() {
    this.world.remove(this.group);
    this.cannons.forEach(c => c.dispose());
  }
}
