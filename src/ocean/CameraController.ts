import * as THREE from 'three';
import { CONTROLS } from '../core/controlSettings';

export interface CameraControllerOptions {
  initialAzimuth?: number;
  initialElevation?: number;
  initialRadius?: number;
  autoRotate?: boolean;
  minElevation?: number;
  maxElevation?: number;
  minRadius?: number;
  maxRadius?: number;
}

export class CameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;

  public azimuth: number;
  public elevation: number;
  public radius: number;
  public autoRotate: boolean;
  public target: THREE.Vector3 = new THREE.Vector3(0, 2, 0);

  private minElevation: number;
  private maxElevation: number;
  private minRadius: number;
  private maxRadius: number;

  private pointers = new Map<number, PointerEvent>();
  private previousDistance = 0;

  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onPointerCancelBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options: CameraControllerOptions = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;

    this.azimuth = options.initialAzimuth ?? 1.95;
    this.elevation = options.initialElevation ?? 0.2;
    this.radius = options.initialRadius ?? 58;
    this.autoRotate = options.autoRotate ?? true;

    this.minElevation = options.minElevation ?? 0.03;
    this.maxElevation = options.maxElevation ?? 1.25;
    this.minRadius = options.minRadius ?? 12;
    this.maxRadius = options.maxRadius ?? 190;

    this.onPointerDownBound = this.onPointerDown.bind(this);
    this.onPointerMoveBound = this.onPointerMove.bind(this);
    this.onPointerUpBound = this.onPointerUp.bind(this);
    this.onPointerCancelBound = this.onPointerCancel.bind(this);
    this.onWheelBound = this.onWheel.bind(this);

    this.attachEvents();
  }

  /** Passa a ouvir outro elemento (o canvas novo quando o renderizador é recriado). */
  setDomElement(el: HTMLElement): void {
    if (el === this.domElement) return;
    this.detachEvents();
    this.domElement = el;
    this.attachEvents();
  }

  private attachEvents(): void {
    this.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    this.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.domElement.addEventListener('pointerup', this.onPointerUpBound);
    this.domElement.addEventListener('pointercancel', this.onPointerCancelBound);
    this.domElement.addEventListener('wheel', this.onWheelBound, { passive: false });
  }

  private onPointerDown(e: PointerEvent): void {
    try {
      this.domElement.setPointerCapture(e.pointerId);
    } catch {
      // Ignorar caso falhe a captura de ponteiro
    }
    this.pointers.set(e.pointerId, e);
    this.previousDistance = 0;
  }

  private onPointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
  }

  private onPointerCancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
  }

  private onPointerMove(e: PointerEvent): void {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;

    if (this.pointers.size === 1) {
      const profile = CONTROLS.freeCam.right;
      const yDir = profile.invertY ? -1 : 1;
      this.azimuth -= (e.clientX - prev.clientX) * 0.006 * profile.sensX;
      this.elevation += (e.clientY - prev.clientY) * 0.004 * profile.sensY * yDir;
    } else if (this.pointers.size === 2) {
      this.pointers.set(e.pointerId, e);
      const [a, b] = Array.from(this.pointers.values());
      const currentDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (this.previousDistance > 0 && currentDist > 0) {
        this.radius *= this.previousDistance / currentDist;
      }
      this.previousDistance = currentDist;
    }

    this.pointers.set(e.pointerId, e);
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.radius *= 1 + e.deltaY * 0.001;
  }

  public applyOrbit(dx: number, dy: number, deltaTime: number): void {
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      const profile = CONTROLS.freeCam.right;
      const yDir = profile.invertY ? -1 : 1;
      this.azimuth -= dx * deltaTime * 2.4 * profile.sensX;
      this.elevation -= dy * deltaTime * 1.6 * profile.sensY * yDir;
      this.autoRotate = false;
    }
  }

  public resetBehindTarget(heading: number): void {
    this.azimuth = heading + Math.PI;
    this.elevation = 0.22;
    this.radius = 55;
    this.autoRotate = false;
  }

  public adjustRadius(factor: number): void {
    this.radius = Math.max(this.minRadius, Math.min(this.maxRadius, this.radius * factor));
  }

  public update(deltaTime: number): void {
    if (this.autoRotate && this.pointers.size === 0) {
      this.azimuth += deltaTime * 0.04;
    }

    this.elevation = Math.max(this.minElevation, Math.min(this.maxElevation, this.elevation));
    this.radius = Math.max(this.minRadius, Math.min(this.maxRadius, this.radius));

    const camX = this.target.x + this.radius * Math.cos(this.elevation) * Math.sin(this.azimuth);
    const camY = Math.max(this.target.y + this.radius * Math.sin(this.elevation), 2.0);
    const camZ = this.target.z + this.radius * Math.cos(this.elevation) * Math.cos(this.azimuth);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld(true);
  }

  public dispose(): void {
    this.detachEvents();
  }

  private detachEvents(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    this.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.domElement.removeEventListener('pointerup', this.onPointerUpBound);
    this.domElement.removeEventListener('pointercancel', this.onPointerCancelBound);
    this.domElement.removeEventListener('wheel', this.onWheelBound);
    this.pointers.clear();
  }
}
