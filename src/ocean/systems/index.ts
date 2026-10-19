import { benchSystem } from './debug/benchSystem';
import { seaClockSystem } from './sea/seaClockSystem';
import { windSystem } from './wind/windSystem';
import { helmSystem } from './ship/helmSystem';
import { shipSystem } from './ship/shipSystem';
import { remoteShipsSystem } from './ship/remoteShipsSystem';
import { combatSystem } from './ship/combatSystem';
import { cameraSystem } from './camera/cameraSystem';
import { crewSystem } from './ship/crewSystem';
import { lightingSystem } from './light/lightingSystem';
import { telemetrySystem } from './world/telemetrySystem';
import { entitiesSystem } from './world/entitiesSystem';
import { skySystem } from './sky/skySystem';
import { lensFlareSystem } from './light/lensFlareSystem';
import { exposureSystem } from './light/exposureSystem';
import { underwaterSystem } from './sea/underwaterSystem';
import { terrainSystem } from './world/terrainSystem';
import { terrainNetSystem } from './world/terrainNetSystem';
import { cameraShakeSystem } from './camera/cameraShakeSystem';
import { debugFlagsSystem } from './debug/debugFlagsSystem';
import { lightBudgetSystem } from './light/lightBudgetSystem';

export type { FrameState, SceneRuntime, SceneSystem } from './types';

/** Sistemas na ordem exata de execução de cada quadro. */
export const SCENE_SYSTEMS = [
  // Benchmark primeiro: durante a rodada ele toma a hora, a câmera e o clima antes dos demais (fora dela não faz nada)
  benchSystem,
  seaClockSystem,
  windSystem,
  helmSystem,
  shipSystem,
  remoteShipsSystem,
  combatSystem,
  cameraSystem,
  crewSystem,
  lightingSystem,
  telemetrySystem,
  entitiesSystem,
  skySystem,
  lensFlareSystem,
  exposureSystem,
  underwaterSystem,
  terrainNetSystem,
  terrainSystem,
  cameraShakeSystem,
  debugFlagsSystem,
  lightBudgetSystem,
] as const;
