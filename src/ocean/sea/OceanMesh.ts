import * as THREE from 'three';
import { oceanVertexShader, oceanFragmentShader } from '../shaders/oceanShader';
import { OceanUniforms } from '../types';
import { WORLD_SIZE } from '../../core/torus';
import { WAVE_COUNT, WAVE_DESIGN, WAVE_SLOTS, waveSlots, waveState } from '../../world/waveLattice';
import { oceanSegmentsFor, type GraphicsSettings } from '../../core/graphicsSettings';

/** Ondas de projeto (antes de quantizar à rede do toro). As usadas de fato estão em world/waveLattice.ts. */
export const DEFAULT_WAVE_PARAMS = WAVE_DESIGN;

/** Cria os uniformes das ondas (12 vagas: 6 principais + 6 de transição do mar girando) e os preenche. */
export function initWaveUniforms(uniforms: OceanUniforms): void {
  uniforms.uWa.value = [];
  uniforms.uWb.value = [];
  for (let i = 0; i < WAVE_SLOTS; i++) {
    uniforms.uWa.value.push(new THREE.Vector4());
    uniforms.uWb.value.push(new THREE.Vector2());
  }
  uniforms.uWn.value = WAVE_COUNT;
  syncWaveUniforms(uniforms, true);
}

let syncedVersion = -1;

/** Copia as vagas de world/waveLattice.ts (as mesmas que a CPU soma) para os uniformes do shader. Só mexe se algo mudou. */
export function syncWaveUniforms(uniforms: OceanUniforms, force = false): void {
  if (!force && syncedVersion === waveState.version) return;
  syncedVersion = waveState.version;
  const wa = uniforms.uWa.value;
  const wb = uniforms.uWb.value;
  for (let i = 0; i < WAVE_SLOTS; i++) {
    const w = waveSlots[i];
    wa[i].set(w.dx, w.dy, w.k, w.w);
    wb[i].set(w.A, w.s);
  }
  uniforms.uWn.value = waveState.active;
}

/**
 * Espaçamento (m) da grade no centro da malha; o mar só se desloca em múltiplos de 2x isso. Ajustado para que
 * W / (2·espaçamento) seja inteiro (o mar tem período W: a malha e o jitter fecham a volta do mundo sem emenda); a
 * mudança é de ~0,02%.
 */
export const oceanCellSize = (gridSegments: number, extent: number = 420): number => {
  const raw = (0.25 * extent) / (gridSegments / 2);
  return WORLD_SIZE / (2 * Math.round(WORLD_SIZE / (2 * raw)));
};

/** Células da grade por volta do mundo (W / espaçamento): período, em índices do reticulado, do jitter e dos sorteios por triângulo. */
export const oceanPeriodCells = (cell: number): number => Math.round(WORLD_SIZE / cell);

function setCell(uniforms: OceanUniforms, cell: number): void {
  uniforms.uCellS.value = cell;
  uniforms.uPer.value = oceanPeriodCells(cell);
}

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

export function createOceanMesh(uniforms: OceanUniforms, waveQuality = 2, custom = 0): THREE.Mesh {
  initWaveUniforms(uniforms);
  const geometry = createOceanGeometry(oceanSegmentsFor(waveQuality, custom));
  geometry.userData.segments = oceanSegmentsFor(waveQuality, custom);
  setCell(uniforms, geometry.userData.cell);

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
  g: Pick<GraphicsSettings, 'waveQuality' | 'oceanSegments' | 'reflection'>
): void {
  const seg = oceanSegmentsFor(g.waveQuality, g.oceanSegments);
  if (mesh.geometry.userData.segments !== seg) {
    mesh.geometry.dispose();
    mesh.geometry = createOceanGeometry(seg);
    mesh.geometry.userData.segments = seg;
    setCell(uniforms, mesh.geometry.userData.cell);
  }
  uniforms.uRefl.value = g.reflection === 'off' ? 0 : 1;
}
