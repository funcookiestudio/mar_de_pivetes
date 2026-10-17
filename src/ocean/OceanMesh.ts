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

/** Espaçamento (m) da grade no centro da malha; o mar só se desloca em múltiplos de 2x isso. */
export const oceanCellSize = (gridSegments: number, extent: number = 420): number => (0.25 * extent) / (gridSegments / 2);

/**
 * Cria a malha do oceano: grade densa e regular no centro (cada vértice tem um índice de reticulado `aL`) que vai
 * espaçando até o horizonte. O mar só anda em saltos de 2 células, então os vértices ficam parados no mundo enquanto
 * a câmera caminha (sem o "glitch" de triângulos). O jitter low-poly é calculado no shader pelo índice mundial.
 */
export function createOceanGeometry(gridSegments: number = 160, extent: number = 420): THREE.BufferGeometry {
  const half = gridSegments / 2;
  const cell = oceanCellSize(gridSegments, extent);
  const core = Math.floor(half / 2);
  const outer = extent - core * cell;
  const a = (cell * (half - core)) / outer;
  const axis = (idx: number): number => {
    const m = Math.abs(idx);
    if (m <= core) return idx * cell;
    const t = (m - core) / (half - core);
    return Math.sign(idx) * (core * cell + outer * (a * t + (1 - a) * t * t * t));
  };
  const jitterW = (i: number, j: number): number => {
    const m = Math.max(Math.abs(i), Math.abs(j));
    return m <= core - 6 ? 1 : m >= core ? 0 : (core - m) / 6;
  };

  const positions: number[] = [];
  const centroids: number[] = [];
  const lattice: number[] = [];

  const pushTriangle = (v: [number, number][]) => {
    const cx = (axis(v[0][0]) + axis(v[1][0]) + axis(v[2][0])) / 3;
    const cz = (axis(v[0][1]) + axis(v[1][1]) + axis(v[2][1])) / 3;
    for (const [i, j] of v) {
      positions.push(axis(i), 0, axis(j));
      centroids.push(cx, cz);
      lattice.push(i, j, jitterW(i, j));
    }
  };

  for (let i = -half; i < half; i++) {
    for (let j = -half; j < half; j++) {
      const a0: [number, number] = [i, j];
      const b0: [number, number] = [i + 1, j];
      const c0: [number, number] = [i, j + 1];
      const d0: [number, number] = [i + 1, j + 1];
      // Diagonal por paridade (período 2): continua igual quando a malha salta 2 células
      if (((i ^ j) & 1) === 0) {
        pushTriangle([a0, b0, d0]);
        pushTriangle([a0, d0, c0]);
      } else {
        pushTriangle([a0, b0, c0]);
        pushTriangle([b0, d0, c0]);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(centroids), 2));
  geometry.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(lattice), 3));
  geometry.userData.cell = cell;

  return geometry;
}

export function createOceanMesh(uniforms: OceanUniforms, waveQuality = 2): THREE.Mesh {
  initWaveUniforms(uniforms);
  const geometry = createOceanGeometry(oceanSegmentsFor(waveQuality));
  geometry.userData.segments = oceanSegmentsFor(waveQuality);
  uniforms.uCellS.value = geometry.userData.cell;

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
    uniforms.uCellS.value = mesh.geometry.userData.cell;
  }
  uniforms.uRefl.value = g.reflection === 'off' ? 0 : 1;
}
