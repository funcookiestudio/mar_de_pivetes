import { seaClockSystem } from './seaClockSystem';
import { windSystem } from './windSystem';
import { helmSystem } from './helmSystem';
import { shipSystem } from './shipSystem';
import { remoteShipsSystem } from './remoteShipsSystem';
import { combatSystem } from './combatSystem';
import { cameraSystem } from './cameraSystem';
import { crewSystem } from './crewSystem';
import { lightingSystem } from './lightingSystem';
import { telemetrySystem } from './telemetrySystem';
import { entitiesSystem } from './entitiesSystem';
import { skySystem } from './skySystem';
import { lensFlareSystem } from './lensFlareSystem';
import { exposureSystem } from './exposureSystem';
import { underwaterSystem } from './underwaterSystem';
import { terrainSystem } from './terrainSystem';
import { terrainNetSystem } from './terrainNetSystem';
import { cameraShakeSystem } from './cameraShakeSystem';
import { debugFlagsSystem } from './debugFlagsSystem';
import { lightBudgetSystem } from './lightBudgetSystem';

export type { FrameState, SceneRuntime, SceneSystem } from './types';

/** Sistemas na ordem exata de execução de cada quadro. */
export const SCENE_SYSTEMS = [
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
