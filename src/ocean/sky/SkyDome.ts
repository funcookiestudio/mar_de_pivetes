import * as THREE from 'three';
import { skyVertexShader, skyFragmentShader } from '../shaders/skyShader';
import { OceanUniforms } from '../types';

/**
 * Cria a cúpula celeste esférica com materiais de sombreamento de atmosfera,
 * Sol e Lua facetada.
 */
export function createSkyDome(uniforms: OceanUniforms, radius: number = 1800): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(radius, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}
