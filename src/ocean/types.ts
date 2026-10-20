import * as THREE from 'three';

export interface WaveParameter {
  angle: number;
  length: number;
  amplitude: number;
  steepness: number;
}

export interface OceanUniforms {
  uT: { value: number };
  uH: { value: number };
  uC: { value: number };
  uF: { value: number };
  uMeshOffset: { value: THREE.Vector2 };
  uMeshCell: { value: THREE.Vector2 };
  uCellS: { value: number };
  uFlat: { value: number };
  uSpecGain: { value: number };
  uSpecPow: { value: number };
  uReflK: { value: number };
  uSlopeK: { value: number };
  uLit: { value: number };
  uNight: { value: number };
  uTop: { value: THREE.Color };
  uHor: { value: THREE.Color };
  uSunC: { value: THREE.Color };
  uSunD: { value: THREE.Vector3 };
  uMoonD: { value: THREE.Vector3 };
  uMoonC: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uShal: { value: THREE.Color };
  uWa: { value: THREE.Vector4[] };
  uWb: { value: THREE.Vector2[] };
  /** Quantas vagas somar: 6 em repouso, 12 enquanto o mar troca de direção. */
  uWn: { value: number };
  /** Período do mundo em células da malha (W / uCellS), inteiro: o jitter e os sorteios por triângulo repetem a cada W. */
  uPer: { value: number };
  uShipPos: { value: THREE.Vector3 };
  /** Inverso das rotações do navio (heading, pitch, roll), composto na CPU a cada quadro (ver `shipLocal.ts`). */
  uShipInv: { value: THREE.Matrix3 };
  uShipSpeed: { value: number };
  uPlayerPos: { value: THREE.Vector3 };
  uPlayerSpeed: { value: number };
  uPlayerYaw: { value: number };
  uPlayerInWater: { value: number };
  uCamDir: { value: THREE.Vector3 };
  /** Partes do shader do mar desligadas (bits de `OCEAN_FX`, painel de FPS). */
  uOff: { value: number };
  /** Nuvens volumétricas do céu: 1 = ligadas. */
  uClouds: { value: number };
  /** Posição mundial da câmera: ancora as nuvens no mundo. */
  uCamPos: { value: THREE.Vector3 };
  uMoonScale: { value: number };
  uMoonDiskC: { value: THREE.Color };
  uMoonPhase: { value: number };
  uGreenFlash: { value: number };
  uTerrainHeightmap: { value: THREE.DataTexture | null };
  uTerrainBounds: { value: THREE.Vector4 };
  uTerrainHeightRange: { value: THREE.Vector2 };
  uTerrainHeightmapReady: { value: number };
  uFogActive: { value: number };
  uFogDensity: { value: number };
  /** Reflexo do céu e do sol no mar (1 = ligado, 0 = desligado nos Ajustes). */
  uRefl: { value: number };
  /** 1 com a câmera embaixo d'água (mergulho). */
  uUnder: { value: number };
  /** Cor da água embaixo d'água, já na saída da tela (o shader do mar não passa pelo tone mapping). */
  uUnderC: { value: THREE.Color };
  /** Cáusticas no fundo raso do mar (0..1), vistas mergulhando e de fora pela água transparente. */
  uCaustic: { value: number };
  /** Absorção por metro e transparência máxima da água vista de cima (ver `waterClarity.ts`). */
  uWaterK: { value: number };
  uWaterT: { value: number };
  [key: string]: THREE.IUniform;
}

export interface OceanConfig {
  waveHeight: number;
  choppiness: number;
  foam: number;
  timeOfDay: number;
  timeSpeed: number;
  autoTime: boolean;
  autoCamera: boolean;
}

export interface DayNightPalette {
  uTop: THREE.Color[];
  uHor: THREE.Color[];
  uSunC: THREE.Color[];
  uDeep: THREE.Color[];
  uShal: THREE.Color[];
}
