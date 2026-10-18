import * as THREE from 'three';
import { CannonRig } from './rig';
import { CANNON_CTRL } from './cannonState';
import { interactionState, cameraState } from '../../core/state';

export interface GuideTarget { rig: CannonRig; side: 1 | -1; }
const MAX_PTS = 200;
interface Guide { line: THREE.Line; ring: THREE.Mesh; }

export class AimGuide {
  private guides: Guide[] = [];
  private acc = 0;
  constructor(private world: THREE.Scene) {
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PTS * 3), 3));
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, depthTest: false }));
      line.frustumCulled = false; line.renderOrder = 20; line.visible = false;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 20), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false }));
      ring.rotation.x = -Math.PI / 2; ring.renderOrder = 20; ring.visible = false;
      world.add(line); world.add(ring);
      this.guides.push({ line, ring });
    }
  }

  /** Quais bordos mostram o arco: o canhão agarrado, ou o(s) bordo(s) escolhido(s) no radial. */
  private sidesToShow(): Array<1 | -1> {
    if (interactionState.grab && interactionState.grab.t === 'cannon') return [interactionState.grab.side as 1 | -1];
    if (CANNON_CTRL.battery === 'port') return [1];
    if (CANNON_CTRL.battery === 'starboard') return [-1];
    return [1, -1];
  }

  update(dt: number, targets: GuideTarget[], shipVel: THREE.Vector3): void {
    const showGuide = (!cameraState.fpv && CANNON_CTRL.active) || (!!interactionState.grab && interactionState.grab.t === 'cannon');
    if (!showGuide) {
      for (const g of this.guides) { g.line.visible = false; g.ring.visible = false; }
      return;
    }
    this.acc += dt;
    if (this.acc < 0.1) return;           // 10 vezes por segundo: a simulação é cara
    this.acc = 0;
    const sides = this.sidesToShow();
    this.guides.forEach((g, i) => {
      const side = sides[i];
      const t = side !== undefined ? targets.find((x) => x.side === side) : undefined;
      if (!t) { g.line.visible = false; g.ring.visible = false; return; }
      const s = t.rig.preview(shipVel);
      const n = Math.min(s.pts.length, MAX_PTS);
      const attr = g.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < n; k++) attr.setXYZ(k, s.pts[k].x, s.pts[k].y, s.pts[k].z);
      attr.needsUpdate = true;
      g.line.geometry.setDrawRange(0, n);
      g.ring.position.set(s.land.x, s.land.y + 0.15, s.land.z);
      g.ring.scale.setScalar(1 + s.rng * 0.01);
      g.line.visible = true; g.ring.visible = true;
    });
  }

  /** Rebase do quadro local: o arco guardado ficou no quadro antigo; recalcula já no próximo quadro. */
  rebase(): void {
    this.acc = 1;
  }

  dispose(): void {
    for (const g of this.guides) {
      this.world.remove(g.line); this.world.remove(g.ring);
      g.line.geometry.dispose(); (g.line.material as THREE.Material).dispose();
      g.ring.geometry.dispose(); (g.ring.material as THREE.Material).dispose();
    }
    this.guides.length = 0;
  }
}
