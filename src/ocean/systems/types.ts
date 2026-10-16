import * as THREE from 'three';
import type { OceanUniforms } from '../types';
import type { DayNightCycle } from '../DayNightCycle';
import type { CameraController } from '../CameraController';
import type { ProceduralLensFlare } from '../LensFlare';
import type { TerrainHeightmap } from '../TerrainHeightmap';
import type { FarTerrain } from '../../world/terrain';
import type { buildShipCannons } from '../../ship/model/cannons';
import type { AimGuide } from '../../combat/cannon/aimGuide';
import type { IslandProps } from '../../world/islands/islandProps';
import type { NavTelemetry } from '../OceanScene';

/** Dados que os sistemas compartilham dentro de um mesmo quadro. */
export interface FrameState {
  /** Passo de tempo do quadro, em segundos (já limitado). */
  dt: number;
  /** Componentes do vento no ponto do navio (calculados por `windSystem`). */
  vwx: number;
  vwz: number;
  /** Ângulo do vento no ponto do navio, em radianos. */
  wang: number;
}

/** Tudo o que um sistema pode ler ou alterar na cena. Implementado por `OceanScene`. */
export interface SceneRuntime {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly uniforms: OceanUniforms;
  readonly terrainHeightmap: TerrainHeightmap;
  readonly dayNightCycle: DayNightCycle;
  readonly cameraController: CameraController;
  readonly oceanMesh: THREE.Mesh;
  readonly skyMesh: THREE.Mesh;
  readonly cloudMesh: THREE.Mesh;
  readonly lensFlare: ProceduralLensFlare;
  readonly farTerrain: FarTerrain;
  /** Construções, vegetação e píer das ilhas desenhadas. */
  readonly islandProps: IslandProps;
  readonly occluderObjects: THREE.Object3D[];
  readonly shipVel: THREE.Vector3;
  readonly cameraWorldPos: THREE.Vector3;
  readonly cameraWorldDir: THREE.Vector3;
  shipCannons?: ReturnType<typeof buildShipCannons>;
  aimGuide?: AimGuide;
  currentExposure: number;
  telemetryTimer: number;
  onTimeUpdate?: (hour: number, formattedTime: string) => void;
  onNavUpdate?: (telemetry: NavTelemetry) => void;
}

/** Uma etapa do quadro. A ordem de execução está em `SCENE_SYSTEMS`. */
export interface SceneSystem {
  readonly name: string;
  update(rt: SceneRuntime, frame: FrameState): void;
}
