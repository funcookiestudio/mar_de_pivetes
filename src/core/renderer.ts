import * as THREE from 'three';

/**
 * Singleton de gerenciamento de renderização e viewport
 */
export const sc = new THREE.Scene();

export const cam = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 4000);

export let cv: HTMLCanvasElement | null = null;

const _camWorldPos = new THREE.Vector3();
const _camWorldDir = new THREE.Vector3();

export function setCanvas(canvasElement: HTMLCanvasElement): void {
  cv = canvasElement;
}

export function getCameraWorldPosition(): THREE.Vector3 {
  cam.updateMatrixWorld(true);
  return cam.getWorldPosition(_camWorldPos);
}

export function getCameraWorldDirection(): THREE.Vector3 {
  cam.updateMatrixWorld(true);
  return cam.getWorldDirection(_camWorldDir);
}
