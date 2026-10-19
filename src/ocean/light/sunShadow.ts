import type * as THREE from 'three';
import { SHADOW_MAP_SIZE, shadowRadiusFor, type GraphicsSettings } from '../../core/graphicsSettings';

/**
 * Aplica os ajustes de sombra ao sol: tamanho do mapa (qualidade), alcance da câmera de sombra em volta do jogador
 * (distância das sombras) e raio do PCF (suavidade). Ligar/desligar as sombras fica em `debugFlagsSystem`.
 */
export function applySunShadow(
  sun: THREE.DirectionalLight,
  g: Pick<GraphicsSettings, 'shadowQuality' | 'shadowDistance' | 'shadowSoftness'>
): void {
  const size = SHADOW_MAP_SIZE[g.shadowQuality];
  if (size > 0 && sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    // O mapa antigo tem o tamanho velho: descarta para o three criar outro no próximo desenho
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  const r = g.shadowDistance;
  const cam = sun.shadow.camera;
  cam.left = -r;
  cam.right = r;
  cam.top = r;
  cam.bottom = -r;
  cam.updateProjectionMatrix();
  sun.shadow.radius = shadowRadiusFor(g.shadowSoftness);
}
