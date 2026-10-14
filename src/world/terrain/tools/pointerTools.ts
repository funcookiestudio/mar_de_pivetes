import * as THREE from 'three';
import type { TerrainToolMode } from './toolTypes';

/** Parte do ArchipelagoTerrainManager de que as ferramentas de ponteiro dependem. */
export interface TerrainToolHost {
  toolMode: TerrainToolMode;
  raycastTerrain(ray: THREE.Raycaster): THREE.Intersection | null;
  applyToolAt(x: number, y: number, z: number): boolean;
}

const MAX_DIG_DISTANCE = 2.0;
const ndc = new THREE.Vector2();
const camPos = new THREE.Vector3();

/** Escavar e aterrar só valem a até 2 m do jogador; avisa por toast quando está longe. */
function withinReach(host: TerrainToolHost, hit: THREE.Intersection, camera: THREE.Camera): boolean {
  if (host.toolMode !== 'dig' && host.toolMode !== 'fill') return true;
  camera.getWorldPosition(camPos);
  if (Math.hypot(hit.point.x - camPos.x, hit.point.z - camPos.z) <= MAX_DIG_DISTANCE) return true;
  window.dispatchEvent(new CustomEvent('spots-order-toast', {
    detail: '⚠️ Muito longe! Aproxime-se a menos de 2 metros para ' + (host.toolMode === 'dig' ? 'cavar' : 'aterrar') + '.'
  }));
  return false;
}

export function pointerToolAt(
  host: TerrainToolHost,
  raycaster: THREE.Raycaster,
  screenX: number,
  screenY: number,
  camera: THREE.Camera,
  rect: DOMRect
): boolean {
  if (host.toolMode === 'none') return false;
  ndc.set(((screenX - rect.left) / rect.width) * 2 - 1, -((screenY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = host.raycastTerrain(raycaster);
  if (!hit || !withinReach(host, hit, camera)) return false;
  return host.applyToolAt(hit.point.x, hit.point.y, hit.point.z);
}

export function centerToolAt(
  host: TerrainToolHost,
  raycaster: THREE.Raycaster,
  camera: THREE.Camera,
  maxDistance: number
): boolean {
  if (host.toolMode === 'none') return false;
  ndc.set(0, 0);
  raycaster.setFromCamera(ndc, camera);
  raycaster.far = maxDistance;
  const hit = host.raycastTerrain(raycaster);
  raycaster.far = Infinity;
  if (!hit || !withinReach(host, hit, camera)) return false;
  return host.applyToolAt(hit.point.x, hit.point.y, hit.point.z);
}
