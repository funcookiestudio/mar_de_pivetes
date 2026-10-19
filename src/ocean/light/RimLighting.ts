import * as THREE from 'three';
import { OceanUniforms } from '../types';

/**
 * Módulo desativado para evitar sobreposição aditiva não-física nos materiais.
 * O Three.js já calcula iluminação PBR natural (sol, lua e hemisfério) com sombras e relevo corretos.
 */
export function applyRimLighting(_material: THREE.Material, _uniforms: OceanUniforms): void {
  // Intencionalmente no-op para evitar artefatos de feixe em FPV e brilho fantasmagórico à noite
}

/**
 * Aplica rim lighting a todos os materiais de uma hierarquia de objetos (no-op seguro)
 */
export function applyRimLightingToHierarchy(_root: THREE.Object3D, _uniforms: OceanUniforms): void {
  // Intencionalmente no-op
}
