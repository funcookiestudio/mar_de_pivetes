import * as THREE from 'three';
import { oceanVertexShader, oceanFragmentShader } from './shaders/oceanShader';
import { OceanUniforms } from './types';
import { oceanSegmentsFor, type GraphicsSettings } from '../core/graphicsSettings';

export const DEFAULT_WAVE_PARAMS = [
  { angle: 0.3, length: 70, amplitude: 1.6, steepness: 0.30 },
  { angle: 0.9, length: 45, amplitude: 0.9, steepness: 0.22 },
  { angle: -0.5, length: 28, amplitude: 0.55, steepness: 0.18 },
  { angle: 1.5, length: 18, amplitude: 0.3, steepness: 0.14 },
  { angle: -1.1, length: 12, amplitude: 0.18, steepness: 0.10 },
  { angle: 0.1, length: 9.5, amplitude: 0.08, steepness: 0.06 }
];

export function initWaveUniforms(uniforms: OceanUniforms): void {
  uniforms.uWa.value = [];
  uniforms.uWb.value = [];

  DEFAULT_WAVE_PARAMS.forEach(({ angle, length, amplitude, steepness }) => {
    const k = (2 * Math.PI) / length;
    const w = Math.sqrt(9.8 * k) * 0.85;
    uniforms.uWa.value.push(new THREE.Vector4(Math.cos(angle), Math.sin(angle), k, w));
    uniforms.uWb.value.push(new THREE.Vector2(amplitude, steepness));
  });
}

/**
 * Cria a malha do oceano com grade deformada não-uniforme
 * (mais densa próximo ao centro e espaçada até o horizonte).
 */
export function createOceanGeometry(gridSegments: number = 160, extent: number = 420): THREE.BufferGeometry {
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  const warp = (u: number) => extent * (0.25 * u + 0.75 * u * u * u);
  const V: number[] = [];

  for (let i = 0; i <= gridSegments; i++) {
    for (let j = 0; j <= gridSegments; j++) {
      const u = (i + (rnd() - 0.5) * 0.7 - gridSegments / 2) / (gridSegments / 2);
      const v = (j + (rnd() - 0.5) * 0.7 - gridSegments / 2) / (gridSegments / 2);
      V.push(warp(u), warp(v));
    }
  }

  const positions: number[] = [];
  const centroids: number[] = [];
  const getIndex = (i: number, j: number) => (i * (gridSegments + 1) + j) * 2;

  const pushTriangle = (a: number, b: number, c: number) => {
    let cx = 0;
    let cz = 0;
    [a, b, c].forEach((k) => {
      positions.push(V[k], 0, V[k + 1]);
      cx += V[k] / 3;
      cz += V[k + 1] / 3;
    });
    for (let m = 0; m < 3; m++) {
      centroids.push(cx, cz);
    }
  };

  for (let i = 0; i < gridSegments; i++) {
    for (let j = 0; j < gridSegments; j++) {
      const a = getIndex(i, j);
      const b = getIndex(i + 1, j);
      const c = getIndex(i, j + 1);
      const d = getIndex(i + 1, j + 1);

      if (rnd() < 0.5) {
        pushTriangle(a, b, d);
        pushTriangle(a, d, c);
      } else {
        pushTriangle(a, b, c);
        pushTriangle(b, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(centroids), 2));

  return geometry;
}

export function createOceanMesh(uniforms: OceanUniforms, waveQuality = 2): THREE.Mesh {
  initWaveUniforms(uniforms);
  const geometry = createOceanGeometry(oceanSegmentsFor(waveQuality));
  geometry.userData.segments = oceanSegmentsFor(waveQuality);

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: oceanVertexShader,
    fragmentShader: oceanFragmentShader,
    side: THREE.DoubleSide,
    // Transparente no raso (o shader decide o quanto pela profundidade)
    transparent: true
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Ajustes do mar: a qualidade das ondas troca a densidade da grade (recria a malha só quando muda) e o reflexo
 * liga/desliga o céu e o brilho do sol na água.
 */
export function applyOceanGraphics(
  mesh: THREE.Mesh,
  uniforms: OceanUniforms,
  g: Pick<GraphicsSettings, 'waveQuality' | 'reflection'>
): void {
  const seg = oceanSegmentsFor(g.waveQuality);
  if (mesh.geometry.userData.segments !== seg) {
    mesh.geometry.dispose();
    mesh.geometry = createOceanGeometry(seg);
    mesh.geometry.userData.segments = seg;
  }
  uniforms.uRefl.value = g.reflection === 'off' ? 0 : 1;
}
