import * as THREE from 'three';
import { OceanUniforms } from './types';
import { applyOceanGraphics, createOceanMesh } from './sea/OceanMesh';
import { applySunShadow } from './light/sunShadow';
import { FrameLimiter } from '../core/frameLimiter';
import { DynamicResolution, dynResState } from '../core/dynamicResolution';
import { createSkyDome } from './sky/SkyDome';
import { CloudPass } from './sky/CloudPass';
import { DayNightCycle } from './light/DayNightCycle';
import { setUserSea } from './sea/seaControl';
import { CameraController } from './CameraController';
import { shipModel } from '../ship/ship';
import { archipelagoTerrain, createArchipelagoMesh } from '../world/archipelago';
import { SEAS, shipState, cameraState, fpvView, keys, interactionState, anchorState, helmState, ladderState } from '../core/state';
import { onRebase, rebaseIfNeeded } from '../core/rebase';
import { nearestImage } from '../core/torus';
import { START } from '../core/startConditions';
import { SPAWN } from '../world/islands/landmarks';
import { IslandProps } from '../world/islands/islandProps';
import { WATER_K, WATER_T } from './sea/waterClarity';
import { CONTROLS } from '../core/controlSettings';
import { waveHeightAt } from '../world/ocean';
import { setCanvas, worldScene, cam } from '../core/renderer';
import { setFpv } from '../player/playerController';
import { fishManager } from '../world/fish';
import { getRipplesCount, getSplashesCount } from '../world/weather';
import { debugProfiler, IS_DEBUG, isAdvancedDebug } from '../core/debugProfiler';
import { WIND, WIND_CFG, pointOfSail, seaAmpForWind } from '../world/wind';
import { playerEquipment } from '../ship/playerEquipment';
import { ProceduralLensFlare } from './light/LensFlare';
import { Audio } from '../core/audio';
import { TerrainHeightmap } from './sea/TerrainHeightmap';
import { FarTerrain } from '../world/terrain';
import { parseTerrainWorld } from '../world/terrain/worldState';
import { applyWetSand } from '../world/terrain/wetSand';
import { buildShipCannons } from '../ship/model/cannons';
import { setupCannonInput } from '../ui/cannonInput';
import { AimGuide } from '../combat/cannon/aimGuide';
import { resetGameServices } from '../core/services';
import { GRAPHICS, fogScaleFor, subscribeGraphicsSettings } from '../core/graphicsSettings';
import { copyRendererConfig, needsRendererRecreate } from './rendererSwap';
import { SCENE_SYSTEMS, type FrameState, type SceneRuntime } from './systems';
import { setupPerfMetrics, setPerfRenderer, perfFrame, perfBeginFrame, perfBeforeRender } from '../debug/perfMetrics';
import { resOverride } from '../debug/perfDiag';
import { gpuTimer } from '../debug/gpuTimer';
import { perfStalls } from '../debug/perfMetrics';
import { ensureLightSlots } from './systems/light/lightBudgetSystem';
import { compileFor, warmupShaders, withTimeout } from './shaderWarmup';
import { loadingState, type LoadingState } from './warmupProgress';
import { RemoteShip } from '../ship/remote/remoteShips';
import { spawnRipple, spawnSplash } from '../world/weather';

/** Teto da pré-compilação de shaders na abertura: passou disso, o jogo começa assim mesmo. */
const WARMUP_TIMEOUT_MS = 15000;
/** Tempo máximo (ms) esperando as ilhas sob demanda na abertura (ver `warmup`). */
const ISLANDS_WARMUP_MS = 12000;

export interface NavTelemetry {
  speedKnots: number;
  headingDeg: number;
  windSpeed: number;
  windDirDeg: number;
  beaufort?: number;
  pointOfSail?: string;
  anchorDown: boolean;
  anchorSet: boolean;
  playerMode: 'ship' | 'swim' | 'climb';
  sailsPercent?: number;
  isFpv?: boolean;
}

export interface TerrainStats {
  chunks: number;
  edits: number;
}

export interface OceanSceneOptions {
  initialHour?: number;
  waveHeight?: number;
  choppiness?: number;
  foam?: number;
  dayDurationSec?: number;
  autoCamera?: boolean;
  autoTime?: boolean;
  initialWindSpeed?: number;
  initialWindDirDeg?: number;
  onTimeUpdate?: (hour: number, formattedTime: string) => void;
  onNavUpdate?: (telemetry: NavTelemetry) => void;
  onTerrainUpdate?: (stats: TerrainStats) => void;
  onFpvChange?: (isFpv: boolean) => void;
  /** Tela de carregamento: etapa e progresso medido, ou null quando o jogo começou. */
  onLoading?: (state: LoadingState | null) => void;
}

export class OceanScene implements SceneRuntime {
  private container: HTMLElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public uniforms: OceanUniforms;
  public terrainHeightmap: TerrainHeightmap;

  readonly oceanMesh: THREE.Mesh;
  public skyMesh: THREE.Mesh;
  private cloudPass: CloudPass;

  public dayNightCycle: DayNightCycle;
  public cameraController: CameraController;

  private timer = new THREE.Timer();
  private frame: FrameState = { dt: 0, vwx: 0, vwz: 0, wang: 0 };
  private animationFrameId: number | null = null;
  private isDestroyed = false;

  private maxPixelRatio = 2;
  /** Nova resolução escolhida nos Ajustes; só é aplicada no início do próximo quadro, antes do render. */
  private pendingPixelRatio: number | null = null;
  /** Resolução dinâmica (opcional) e o último pixelRatio de fato aplicado ao renderizador. */
  private dynRes = new DynamicResolution();
  private appliedRatio = NaN;
  private lastFrameNow = 0;
  private terrainCounter = 0;
  /** Teto de FPS escolhido nos Ajustes. */
  private frameLimiter = new FrameLimiter(GRAPHICS.maxFps);
  private sun!: THREE.DirectionalLight;
  public telemetryTimer = 0;
  public cameraWorldPos = new THREE.Vector3();
  public cameraWorldDir = new THREE.Vector3();
  private wakeTimer = 0;
  public lensFlare: ProceduralLensFlare;
  public farTerrain: FarTerrain;
  public islandProps: IslandProps;
  public occluderObjects: THREE.Object3D[] = [];
  public currentExposure = 1.0;
  public shipCannons?: ReturnType<typeof buildShipCannons>;
  public aimGuide?: AimGuide;
  public shipVel = new THREE.Vector3();

  public onTimeUpdate?: (hour: number, formattedTime: string) => void;
  public onNavUpdate?: (telemetry: NavTelemetry) => void;
  public onTerrainUpdate?: (stats: TerrainStats) => void;
  public onFpvChange?: (isFpv: boolean) => void;
  public onLoading?: (state: LoadingState | null) => void;
  /** Fica true quando a pré-compilação de shaders termina (ou estoura o tempo) e a tela de carregamento sai. */
  public gameStarted = false;

  private onResizeBound: () => void;
  private unsubscribeGraphics?: () => void;
  private unsubscribeRebase?: () => void;

  constructor(container: HTMLElement, options: OceanSceneOptions = {}) {
    this.container = container;
    setUserSea({ amp: options.waveHeight ?? 1.0, chop: options.choppiness ?? 0.85 });
    this.onTimeUpdate = options.onTimeUpdate;
    this.onNavUpdate = options.onNavUpdate;
    this.onTerrainUpdate = options.onTerrainUpdate;
    this.onFpvChange = options.onFpvChange;
    this.onLoading = options.onLoading;
    archipelagoTerrain.toolMode = 'none';

    if (options.initialWindSpeed !== undefined) {
      WIND_CFG.speed = Math.max(WIND_CFG.minSpeed, Math.min(WIND_CFG.maxSpeed, options.initialWindSpeed));
    }
    // O mar já começa na altura que esse vento sustenta (senão desceria aos poucos de um mar padrão nos primeiros segundos).
    WIND.seaAmp = seaAmpForWind(WIND_CFG.speed);
    if (options.initialWindDirDeg !== undefined) {
      const rad = (options.initialWindDirDeg * Math.PI) / 180;
      WIND_CFG.dir = Math.atan2(Math.sin(rad), Math.cos(rad));
    }

    // 1. Inicializar renderizador WebGL
    this.renderer = this.createRenderer(GRAPHICS.antialias);
    this.renderer.shadowMap.enabled = GRAPHICS.shadowQuality !== 'low';
    // PCF (o PCFSoft saiu do three): a suavidade vem de `shadow.radius`
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    // A resolução é fixa: a que o jogador escolheu nos Ajustes, limitada pelo aparelho. O jogo nunca a reduz sozinho.
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, /Android|iPhone|iPad/i.test(navigator.userAgent) ? 1.5 : 2);
    this.renderer.setPixelRatio(Math.min(GRAPHICS.pixelRatio, this.maxPixelRatio));

    this.container.appendChild(this.renderer.domElement);

    // 2. Inicializar Cena, Câmera e Nevoeiro
    this.scene = new THREE.Scene();
    this.scene.add(worldScene);
    this.camera = cam;
    // A densidade vem do ciclo dia/noite (escalada pela distância de renderização)
    const fog = new THREE.FogExp2(0xffffff, 0.0043);
    this.scene.fog = fog;

    gpuTimer.attach(this.renderer.getContext());
    setupPerfMetrics({
      renderer: this.renderer,
      scene: this.scene,
      getExtra: () => ({
        chunks: archipelagoTerrain.chunks.size,
        edits: archipelagoTerrain.edits.size,
        tParticles: (archipelagoTerrain as any).particles?.length ?? 0,
        balls: this.shipCannons ? this.shipCannons.rigs.reduce((n, r) => n + r.balls.length, 0) : 0
      }),
      // Histórico de 10 s (sempre ligado): as mesmas contagens do modo avançado
      getEffects: () => {
        const rigs = this.shipCannons?.rigs ?? [];
        return {
          ripples: getRipplesCount(),
          splashes: getSplashesCount(),
          sparks: rigs.reduce((acc, r) => acc + (r.fx as any).sparks.length, 0),
          balls: rigs.reduce((acc, r) => acc + r.balls.length, 0),
          smoke: rigs.reduce((acc, r) => acc + (r as any).puffs.length, 0),
          fish: fishManager.getFishCount(),
          parts: archipelagoTerrain.getParticleCount(),
        };
      },
    });

    // 3. Inicializar Textura de Altura do Terreno e Uniforms
    this.terrainHeightmap = new TerrainHeightmap();

    this.uniforms = {
      uT: { value: 0 },
      uH: { value: options.waveHeight ?? 1.0 },
      uC: { value: options.choppiness ?? 0.85 },
      uF: { value: options.foam ?? 1.0 },
      uMeshOffset: { value: new THREE.Vector2(0, 0) },
      uMeshCell: { value: new THREE.Vector2(0, 0) },
      uCellS: { value: 1.3125 },
      uFlat: { value: 1 },
      uSpecGain: { value: 2.2 },
      uSpecPow: { value: 260 },
      uReflK: { value: 1 },
      uSlopeK: { value: 1 },
      uLit: { value: 1 },
      uNight: { value: 0 },
      uTop: { value: new THREE.Color() },
      uHor: { value: new THREE.Color() },
      uSunC: { value: new THREE.Color() },
      uSunD: { value: new THREE.Vector3() },
      uMoonD: { value: new THREE.Vector3() },
      uMoonC: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
      uShal: { value: new THREE.Color() },
      uWa: { value: [] },
      uWb: { value: [] },
      uWn: { value: 6 },
      uPer: { value: 6240 },
      uShipPos: { value: new THREE.Vector3(0, 0, 0) },
      uShipInv: { value: new THREE.Matrix3() },
      uShipSpeed: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlayerSpeed: { value: 0 },
      uPlayerYaw: { value: 0 },
      uPlayerInWater: { value: 0 },
      uCamDir: { value: new THREE.Vector3(0, 0, -1) },
      uOff: { value: 0 },
      uClouds: { value: GRAPHICS.cloudsAndSky ? 1 : 0 },
      uCamPos: { value: new THREE.Vector3() },
      uMoonScale: { value: 1.0 },
      uMoonDiskC: { value: new THREE.Color('#a8c0ff') },
      uMoonPhase: { value: 0.55 },
      uGreenFlash: { value: 0.0 },
      uFogActive: { value: 1.0 },
      uFogDensity: { value: fog.density * fog.density },
      uRefl: { value: GRAPHICS.reflection === 'off' ? 0 : 1 },
      uUnder: { value: 0 },
      uUnderC: { value: new THREE.Color() },
      uCaustic: { value: 1 },
      uWaterK: WATER_K,
      uWaterT: WATER_T,
      uTerrainHeightmap: this.terrainHeightmap.uniforms.uTerrainHeightmap,
      uTerrainBounds: this.terrainHeightmap.uniforms.uTerrainBounds,
      uTerrainHeightRange: this.terrainHeightmap.uniforms.uTerrainHeightRange,
      uTerrainHeightmapReady: this.terrainHeightmap.uniforms.uTerrainHeightmapReady
    };

    // Conecta evento de deformação do terreno para atualizar o heightmap do shader
    archipelagoTerrain.onModified = (x, z, r) => {
      this.terrainHeightmap.notifyTerrainModified(x, z, r);
    };

    // 4. Luzes
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 2000;
    // Mapa, alcance e suavidade conforme os Ajustes
    applySunShadow(sun, GRAPHICS);
    this.sun = sun;
    
    const moon = new THREE.DirectionalLight(0x9db8ff, 0);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x1a5a70, 0.6);
    this.scene.add(sun, moon, hemi);
    this.scene.add(sun.target, moon.target);

    // 5. Instanciar Módulos Visuais
    this.skyMesh = createSkyDome(this.uniforms);
    this.scene.add(this.skyMesh);
    this.cloudPass = new CloudPass(this.uniforms, this.skyMesh.material as THREE.ShaderMaterial);

    this.oceanMesh = createOceanMesh(this.uniforms, GRAPHICS.waveQuality, GRAPHICS.oceanSegments);
    this.scene.add(this.oceanMesh);

    // Inicializa o terreno procedural infinito com deformação
    this.scene.add(createArchipelagoMesh());
    this.farTerrain = new FarTerrain();
    applyWetSand(archipelagoTerrain.getMaterial(), this.uniforms, 'near');
    this.farTerrain.materials.forEach((m, i) => applyWetSand(m, this.uniforms, 'far' + i));
    this.scene.add(this.farTerrain.group);
    this.scene.add(playerEquipment.thrownBombsGroup);

    // Posto pirata de partida: o píer (o relevo da ilha já vem de baseH) e o navio atracado na vaga, proa para o mar.
    this.islandProps = new IslandProps();
    this.scene.add(this.islandProps.group);
    shipState.px = SPAWN.x;
    shipState.pz = SPAWN.z;
    shipState.hd = SPAWN.heading;

    // Assegura que o navio inicie em águas navegáveis
    if (archipelagoTerrain.getHeight(shipState.px, shipState.pz) > -2.0) {
      for (let r = 30; r < 600; r += 20) {
        let found = false;
        for (let a = 0; a < 8; a++) {
          // em volta da vaga de partida (a origem do mundo é a Ilha do Kraken)
          const tx = SPAWN.x + Math.cos(a * Math.PI / 4) * r;
          const tz = SPAWN.z + Math.sin(a * Math.PI / 4) * r;
          if (archipelagoTerrain.getHeight(tx, tz) < -4.0) {
            shipState.px = tx;
            shipState.pz = tz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
    archipelagoTerrain.stream(shipState.px, shipState.pz, true);
    this.farTerrain.update(shipState.px, shipState.pz);

    // Adiciona o navio pirata à cena
    shipState.y = waveHeightAt(shipState.px, shipState.pz) + 0.15;
    this.scene.add(shipModel.ship);
    this.shipCannons = buildShipCannons(shipModel.ship, this.scene, shipModel.walk.ob, shipModel.inter);
    this.aimGuide = new AimGuide(this.scene);
    setupCannonInput(() => this.shipCannons, () => this.shipVel);

    // Começo calmo: velas arriadas e navio fundeado (START em core/startConditions.ts)
    for (const s of shipModel.sails) {
      s.t = START.sailHoist;
      s.d = START.sailHoist;
    }
    if (START.anchored) {
      // Já no fundo, sem a animação de lançar nem o som de "fundeou"; o ferro fica à frente da proa, como em updShipPhysics.
      anchorState.t = anchorState.d = 1;
      anchorState.set = 1;
      anchorState.ax = shipState.px + Math.sin(shipState.hd) * 4.8;
      anchorState.az = shipState.pz + Math.cos(shipState.hd) * 4.8;
      ladderState.t = ladderState.d = 1;
    }

    // Oclusor para o teste de oclusão do Lens Flare (navio e montanhas do terreno)
    this.occluderObjects = [shipModel.ship, archipelagoTerrain.group];

    // Inicializa sistema de Lens Flare procedural na câmera
    this.lensFlare = new ProceduralLensFlare();
    this.lensFlare.group.visible = GRAPHICS.lensFlare;
    this.camera.add(this.lensFlare.group);
    this.scene.add(this.camera);

    this.unsubscribeGraphics = subscribeGraphicsSettings((g) => {
      // Nova escolha de resolução: aplicada no início do próximo quadro (sem quadro vazio).
      this.pendingPixelRatio = Math.min(g.pixelRatio, this.maxPixelRatio);
      if (needsRendererRecreate(this.rendererAntialias, g.antialias)) this.recreateRenderer(g.antialias);
      // Ligar/desligar as sombras (com recompilação dos materiais) fica em debugFlagsSystem
      applySunShadow(this.sun, g);
      applyOceanGraphics(this.oceanMesh, this.uniforms, g);
      this.frameLimiter.maxFps = g.maxFps;
      // Neblina do dia/noite acompanha a distância (a densidade é recalculada já, mesmo com o tempo parado)
      this.dayNightCycle.fogScale = fogScaleFor(g.renderDistance);
      this.dayNightCycle.setTime(this.dayNightCycle.hour, this.cameraWorldPos);
      this.uniforms.uClouds.value = g.cloudsAndSky ? 1 : 0;
      if (this.lensFlare && !g.lensFlare) this.lensFlare.group.visible = false;
    });

    setCanvas(this.renderer.domElement);
    if (typeof window !== 'undefined') {
      if (IS_DEBUG) (window as any).oceanScene = this;
      // F9 e os botões "Ir à emenda" valem sempre (a prévia não aceita `?debug=1`); as ajudas de teste só com `?debug=1`
      void import('../debug/torusDebug').then((m) => m.installTorusDebug(this));
    }

    // Inicializa o ecossistema marinho procedural com as 15 espécies
    fishManager.spawnEcosystem(shipState.px, shipState.pz);

    // 6. Gerenciador de Ciclo Dia/Noite
    this.dayNightCycle = new DayNightCycle(
      this.uniforms,
      { sun, moon, hemi, fog },
      options.initialHour ?? 17.5,
      options.dayDurationSec ?? 100
    );
    this.dayNightCycle.isPlaying = options.autoTime ?? true;
    this.dayNightCycle.fogScale = fogScaleFor(GRAPHICS.renderDistance);
    this.dayNightCycle.setTime(this.dayNightCycle.hour);

    // 7. Controlador de Câmera
    this.cameraController = new CameraController(this.camera, this.renderer.domElement, {
      autoRotate: options.autoCamera ?? true
    });

    // 8. Eventos de Redimensionamento e Entrada
    this.onResizeBound = this.handleResize.bind(this);
    window.addEventListener('resize', this.onResizeBound);
    this.handleResize();

    this.setupInputListeners();

    // O jogo abre em primeira pessoa, no convés (sem prender o mouse: isso exige um gesto do jogador)
    if (START.fpv) {
      setFpv(true, this.camera, this.renderer.domElement, false);
      // Acorda na cabine do capitão
      fpvView.x = START.spawn.x;
      fpvView.z = START.spawn.z;
      fpvView.y = shipModel.walk.g(START.spawn.x, START.spawn.z, 0.35);
      fpvView.yaw = START.spawn.yaw;
      fpvView.pit = 0;
      this.onFpvChange?.(true);
    }

    // Luzes de serviço já na cena: o número de luzes pontuais entra na chave dos shaders compilados abaixo
    ensureLightSlots(this.scene);
    // Ilhas que chegam depois (baixadas sob demanda) compilam os shaders antes de entrar na cena
    this.islandProps.prepare = (root) => withTimeout(compileFor(this.renderer, root, this.camera, this.scene), 5000);

    // 9. Iniciar Loop de Renderização (por trás da tela de carregamento) e pré-compilar os shaders
    // Rebase do quadro local (core/rebase.ts): o que esta cena guarda em coordenadas do mundo anda junto
    this.unsubscribeRebase = onRebase((dx, dz) => {
      this.terrainHeightmap.rebase(dx, dz);
      this.farTerrain.rebase(dx, dz);
      for (const rig of this.shipCannons?.rigs ?? []) rig.rebase(dx, dz);
      this.aimGuide?.rebase();
      this.cameraWorldPos.x -= dx;
      this.cameraWorldPos.z -= dz;
      this.cameraController.target.x -= dx;
      this.cameraController.target.z -= dz;
      this.skyMesh.position.x -= dx;
      this.skyMesh.position.z -= dz;
      shipModel.ship.position.x -= dx;
      shipModel.ship.position.z -= dz;
      const u = this.uniforms;
      u.uShipPos.value.x -= dx;
      u.uShipPos.value.z -= dz;
      u.uPlayerPos.value.x -= dx;
      u.uPlayerPos.value.z -= dz;
    });

    this.startLoop();
    void this.warmup();
  }

  /**
   * Tela de carregamento: deixa os sistemas rodarem uns quadros (ilha, peixes, terreno e luzes nascem neles), cria
   * amostras do que só aparece no meio do jogo e compila tudo (`shaderWarmup.ts`). Só então o jogo começa.
   */
  /** Amostras do que só nasce no meio do jogo, para a pré-compilação (ficam guardadas em `shaderWarmup`). */
  private collectWarmupSamples(samples: THREE.Object3D[]): void {
    for (const rig of this.shipCannons?.rigs ?? []) {
      samples.push(...rig.warmupSamples());
      break; // os canhões dividem as mesmas combinações de material
    }
    samples.push(...playerEquipment.warmupSamples());
    // Navio e pirata de outro jogador (fica guardado, sem nunca entrar na cena)
    const remote = new RemoteShip(-1, ' ');
    remote.group.visible = true;
    remote.setLod('detail');
    samples.push(remote.group, remote.far, remote.label, remote.character.rig.root, remote.character.label);
    // Ondulação e respingo na água (os materiais são fixos; só as malhas nascem no uso)
    spawnRipple(shipState.px, shipState.pz, 0.01, 0.2);
    spawnSplash(shipState.px, shipState.pz, 1, 0.1);
  }

  /** Pré-compilação em curso (uma troca de renderizador no meio começa outra; só a última encerra a tela). */
  private warmupRun = 0;

  private async warmup(rewarm = false): Promise<void> {
    const run = ++this.warmupRun;
    const t0 = performance.now();
    this.gameStarted = false;
    const stale = () => this.isDestroyed || run !== this.warmupRun;
    // Depois do tempo estourado, a compilação que ainda termina não pode trazer a tela de volta
    let timedOut = false;
    const report = (s: LoadingState) => {
      if (!stale() && !timedOut) this.onLoading?.(s);
    };
    const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    const WORLD_FRAMES = 3;
    report(loadingState('world', 0, WORLD_FRAMES));
    for (let i = 0; i < WORLD_FRAMES; i++) {
      await frame();
      report(loadingState('world', i + 1, WORLD_FRAMES));
    }
    if (stale()) return;
    // As ilhas que viriam sob demanda (Caveira, Lua, Vulcão, Kraken, Posto da Marinha) são montadas já, por trás da tela
    // de carregamento: os shaders delas entram na pré-compilação e nada compila no meio do jogo quando alguém chega
    // perto, ou quando um jogador entra na sala e o jogo baixa a ilha do lado dele. Passado o tempo, o jogo começa e
    // as que faltarem seguem o caminho de sempre (baixadas e compiladas antes de entrar na cena).
    if (!rewarm) await withTimeout(this.islandProps.loadAll(), ISLANDS_WARMUP_MS).catch(() => undefined);
    if (stale()) return;
    try {
      const samples: THREE.Object3D[] = [];
      if (!rewarm) this.collectWarmupSamples(samples);
      const res = await withTimeout(
        warmupShaders({
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          samples,
          onProgress: report,
          cancelled: () => timedOut || stale()
        }),
        WARMUP_TIMEOUT_MS
      );
      if (res === 'timeout') {
        timedOut = true;
        console.warn('[shaders] pré-compilação passou de ' + WARMUP_TIMEOUT_MS + ' ms; o jogo começa assim mesmo');
      }
    } catch (err) {
      console.warn('[shaders] falha na pré-compilação', err);
    }
    // Um quadro com tudo compilado (as sombras e a câmera de sombra desenham aqui) antes de mostrar
    if (!stale()) this.onLoading?.(loadingState('final', 0, 1));
    await frame();
    if (this.isDestroyed || run !== this.warmupRun) return;
    this.gameStarted = true;
    perfStalls.markStart(this.renderer.info.programs?.length ?? 0);
    this.onLoading?.(null);
  }

  private onKeyDownBound?: (e: KeyboardEvent) => void;
  private onKeyUpBound?: (e: KeyboardEvent) => void;
  private onMouseMoveBound?: (e: MouseEvent) => void;
  private onPointerDownBound?: (e: PointerEvent) => void;
  private onPointerMoveBound?: (e: PointerEvent) => void;
  private onPointerUpBound?: (e: PointerEvent) => void;
  private pointerDownPos: { x: number; y: number } | null = null;
  private lastFpvDragPos: { x: number; y: number } | null = null;

  private setupInputListeners(): void {
    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (!this.gameStarted) return; // ainda na tela de carregamento
      keys[e.code] = 1;
      if (e.code === 'KeyV') {
        this.toggleFpv();
      } else if (e.code === 'Space') {
        if (!cameraState.fpv) {
          // Alterna âncora rapidamente em 3ª pessoa (Anchor Turn / Fundeio estilo Sea of Thieves)
          this.toggleAnchor();
        } else if (interactionState.grab && interactionState.grab.t === 'anchor') {
          // Alterna âncora no cabrestante em 1ª pessoa
          this.toggleAnchor();
        } else if (interactionState.grab && interactionState.grab.t === 'cannon') {
          this.shipCannons?.fireSide(interactionState.grab.side, this.shipVel);
        }
      }
    };
    this.onKeyUpBound = (e: KeyboardEvent) => {
      keys[e.code] = 0;
    };
    this.onMouseMoveBound = (e: MouseEvent) => {
      if (cameraState.fpv && document.pointerLockElement) {
        const profile = CONTROLS.fpv.right;
        const yDir = profile.invertY ? -1 : 1;
        fpvView.yaw -= e.movementX * 0.0024 * profile.sensX;
        fpvView.pit = Math.max(-1.4, Math.min(1.4, fpvView.pit - e.movementY * 0.0024 * profile.sensY * yDir));
        interactionState.pX += e.movementX;
        interactionState.pY += e.movementY;
      }
    };
    this.onPointerDownBound = (e: PointerEvent) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastFpvDragPos = { x: e.clientX, y: e.clientY };
      // Mouse preso (primeira pessoa): clicar usa a ferramenta na mira; segurar repete
      if (cameraState.fpv && document.pointerLockElement && playerEquipment.currentTool !== 'none') {
        playerEquipment.toolHeld = true;
        playerEquipment.useTool();
      }
    };
    this.onPointerMoveBound = (e: PointerEvent) => {
      if (cameraState.fpv && this.lastFpvDragPos && !document.pointerLockElement) {
        const dx = e.clientX - this.lastFpvDragPos.x;
        const dy = e.clientY - this.lastFpvDragPos.y;
        this.lastFpvDragPos = { x: e.clientX, y: e.clientY };
        if (Math.abs(dx) < 180 && Math.abs(dy) < 180) {
          const profile = CONTROLS.fpv.right;
          const yDir = profile.invertY ? -1 : 1;
          fpvView.yaw -= dx * 0.0035 * profile.sensX;
          fpvView.pit = Math.max(-1.4, Math.min(1.4, fpvView.pit - dy * 0.003 * profile.sensY * yDir));
          interactionState.pX += dx;
          interactionState.pY += dy;
        }
      }
    };
    this.onPointerUpBound = (e: PointerEvent) => {
      this.lastFpvDragPos = null;
      const held = playerEquipment.toolHeld;
      playerEquipment.toolHeld = false;
      if (this.pointerDownPos) {
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        this.pointerDownPos = null;
        // Clique sem arrastar (mouse solto): usa a ferramenta na mira do centro da tela
        if (dist < 6 && !held && cameraState.fpv) playerEquipment.useTool();
      }
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
  }

  /** Antialiasing com que o renderizador atual foi criado (atributo do contexto WebGL). */
  private rendererAntialias = false;

  private createRenderer(antialias: boolean): THREE.WebGLRenderer {
    this.rendererAntialias = antialias;
    const r = new THREE.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
    const st = r.domElement.style;
    st.position = 'fixed';
    st.inset = '0';
    st.width = '100%';
    st.height = '100%';
    st.display = 'block';
    st.touchAction = 'none';
    st.cursor = 'grab';
    return r;
  }

  /**
   * Troca o renderizador (MSAA só muda com um contexto novo) sem perder o jogo: canvas novo no lugar do antigo,
   * mesma configuração, ouvintes e referências apontando para ele; o antigo é descartado depois da troca. Geometrias,
   * texturas e alvos de render são reenviados à GPU pelo renderizador novo no primeiro uso.
   */
  public recreateRenderer(antialias: boolean): void {
    if (this.isDestroyed) return;
    const old = this.renderer;
    const oldCanvas = old.domElement;
    const next = this.createRenderer(antialias);
    copyRendererConfig(old, next);
    next.setPixelRatio(old.getPixelRatio());
    const size = old.getSize(new THREE.Vector2());
    next.setSize(size.x, size.y, false);
    const canvas = next.domElement;
    canvas.style.cursor = oldCanvas.style.cursor;

    // Ouvintes presos ao canvas
    if (this.onPointerDownBound) {
      oldCanvas.removeEventListener('pointerdown', this.onPointerDownBound);
      canvas.addEventListener('pointerdown', this.onPointerDownBound);
    }
    if (this.onPointerUpBound) {
      oldCanvas.removeEventListener('pointerup', this.onPointerUpBound);
      canvas.addEventListener('pointerup', this.onPointerUpBound);
    }
    this.cameraController.setDomElement(canvas);

    const hadLock = document.pointerLockElement === oldCanvas;
    if (oldCanvas.parentNode) oldCanvas.parentNode.replaceChild(canvas, oldCanvas);
    else this.container.appendChild(canvas);

    this.renderer = next;
    setCanvas(canvas);
    gpuTimer.attach(next.getContext());
    setPerfRenderer(next);
    if (hadLock) {
      try {
        const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        p?.catch?.(() => {});
      } catch (_) {
        /* sem gesto do jogador: o próximo clique prende de novo */
      }
    }

    old.dispose();
    old.forceContextLoss();
    // Contexto novo, sem nenhum programa: compila tudo de novo por trás da tela de carregamento (as amostras do que
    // nasce no meio do jogo já estão guardadas em `shaderWarmup`)
    void this.warmup(true);
  }

  public toggleFpv(): void {
    setFpv(!cameraState.fpv, this.camera, this.renderer.domElement);
    if (this.onFpvChange) {
      this.onFpvChange(cameraState.fpv);
    }
  }

  public handleResize(): void {
    if (this.isDestroyed) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private startLoop(): void {
    const loop = (now: number) => {
      if (this.isDestroyed) return;
      // Teto de FPS: quadro cedo demais é pulado (o relógio do jogo só anda nos quadros desenhados)
      if (!this.frameLimiter.shouldRender(now)) {
        this.animationFrameId = requestAnimationFrame(loop);
        return;
      }
      perfBeginFrame();

      // Troca de resolução pedida nos Ajustes: aplicada aqui, antes de qualquer desenho, para o buffer novo
      // ser pintado neste mesmo quadro (trocar depois do render mostraria um quadro vazio).
      // Resolução de teste do painel de FPS (não salva): vale por cima da dos Ajustes até ser desfeita
      if (resOverride.dirty) {
        resOverride.dirty = false;
        this.pendingPixelRatio = Math.min(GRAPHICS.pixelRatio, this.maxPixelRatio);
      }
      // Resolução dinâmica: tempo desde o quadro desenhado anterior (pausas e aba escondida são ignoradas pelo controlador).
      // O teto de FPS dos Ajustes entra na meta, senão ele seria confundido com carga.
      const frameMs = this.lastFrameNow > 0 && !document.hidden ? now - this.lastFrameNow : 0;
      this.lastFrameNow = now;
      const base = Math.min(GRAPHICS.pixelRatio, this.maxPixelRatio);
      const target = GRAPHICS.maxFps > 0 ? Math.min(GRAPHICS.dynamicResolutionTarget, GRAPHICS.maxFps) : GRAPHICS.dynamicResolutionTarget;
      const dynRatio = this.dynRes.update(frameMs, {
        enabled: GRAPHICS.dynamicResolution,
        base,
        minScale: GRAPHICS.dynamicResolutionMin,
        targetFps: target,
        paused: resOverride.ratio !== null // o teste manual do painel de FPS vence
      });
      if (this.pendingPixelRatio !== null) {
        this.pendingPixelRatio = null;
        this.appliedRatio = NaN;
      }
      const wantRatio = resOverride.ratio ?? dynRatio;
      if (wantRatio !== this.appliedRatio) {
        this.renderer.setPixelRatio(wantRatio);
        this.appliedRatio = wantRatio;
      }
      dynResState.active = GRAPHICS.dynamicResolution && resOverride.ratio === null;
      dynResState.ratio = wantRatio;
      dynResState.scale = base > 0 ? wantRatio / base : 1;

      this.timer.update();
      const dt = Math.min(this.timer.getDelta(), 0.05);
      this.frame.dt = dt;
      // Antes de tudo: se o foco foi longe demais da origem do quadro local, reinicia o quadro (invisível; ver core/rebase.ts)
      rebaseIfNeeded();
      for (const system of SCENE_SYSTEMS) system.update(this, this.frame);

      // Renderiza frame
      const t0Render = performance.now();
      perfBeforeRender();
      this.camera.updateWorldMatrix(true, false);
      // Sem o céu (chave do painel de FPS), as nuvens não têm onde aparecer: o passe delas também sai
      gpuTimer.begin('cloud');
      if (this.skyMesh.visible) this.cloudPass.render(this.renderer, this.camera);
      gpuTimer.end();
      gpuTimer.begin('main');
      this.renderer.render(this.scene, this.camera);
      gpuTimer.end();
      gpuTimer.poll(performance.now());
      perfFrame(dt);
      debugProfiler.recordTime('render', performance.now() - t0Render);

      if (isAdvancedDebug()) {
        debugProfiler.tickFrame(this.renderer, this.scene, () => ({
          ripples: getRipplesCount(),
          splashes: getSplashesCount(),
          sparks: this.shipCannons ? this.shipCannons.rigs.reduce((acc, r) => acc + (r.fx as any).sparks.length, 0) : 0,
          balas: this.shipCannons ? this.shipCannons.rigs.reduce((acc, r) => acc + r.balls.length, 0) : 0,
          fumaca: this.shipCannons ? this.shipCannons.rigs.reduce((acc, r) => acc + (r as any).puffs.length, 0) : 0,
          peixes: fishManager.getFishCount(),
          particulas: archipelagoTerrain.getParticleCount(),
          edits: archipelagoTerrain.edits.size
        }));
      }

      // Atualiza telemetria de terreno (a cada 30 quadros)
      if (++this.terrainCounter % 30 === 0 && this.onTerrainUpdate) {
        this.onTerrainUpdate(this.getTerrainStats());
      }

      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  // Métodos de Controle Público
  public setWaveHeight(height: number): void {
    setUserSea({ amp: height });
  }

  public setChoppiness(choppiness: number): void {
    setUserSea({ chop: choppiness });
  }

  public setFoam(foam: number): void {
    this.uniforms.uF.value = foam;
  }

  public setTimeOfDay(hour: number): void {
    this.dayNightCycle.setTime(hour);
    if (this.onTimeUpdate) {
      this.onTimeUpdate(this.dayNightCycle.hour, this.dayNightCycle.getFormattedTime());
    }
  }

  public setAutoTime(enabled: boolean): void {
    this.dayNightCycle.isPlaying = enabled;
  }

  public setDayDuration(durationSec: number): void {
    this.dayNightCycle.dayDurationSec = durationSec;
  }

  public setAutoCamera(enabled: boolean): void {
    this.cameraController.autoRotate = enabled;
  }

  public setMoonPhase(phase: number): void {
    this.dayNightCycle.setMoonPhase(phase);
  }

  // Métodos de Controle do Vento (Força, Direção, Rajadas e Variação)
  public setWindSpeed(speed: number): void {
    WIND_CFG.speed = Math.max(WIND_CFG.minSpeed, Math.min(WIND_CFG.maxSpeed, speed));
  }

  public setWindDirection(dirDeg: number): void {
    const rad = (dirDeg * Math.PI) / 180;
    WIND_CFG.dir = Math.atan2(Math.sin(rad), Math.cos(rad));
  }

  public setWindAuto(enabled: boolean): void {
    WIND_CFG.auto = enabled;
  }

  public setWindGustiness(gustiness: number): void {
    WIND_CFG.gustiness = Math.max(0, Math.min(1, gustiness));
  }

  public getWindConfig(): { speed: number; dirDeg: number; auto: boolean; gustiness: number } {
    return {
      speed: WIND_CFG.speed,
      dirDeg: Math.round(((WIND_CFG.dir * 180) / Math.PI + 360) % 360),
      auto: WIND_CFG.auto,
      gustiness: WIND_CFG.gustiness
    };
  }

  // Métodos de Controle do Navio e Câmera
  public toggleAnchor(): void {
    anchorState.t = anchorState.t > 0.5 ? 0 : 1;
    if (anchorState.t > 0.5) {
      Audio.play('anchor_drop');
    } else {
      Audio.play('anchor_raise');
    }
  }

  public centerHelm(): void {
    helmState.t = 0;
  }

  public setAllSails(target: number): void {
    for (const s of shipModel.sails) {
      s.t = Math.max(0, Math.min(1, target));
    }
  }

  public resetCameraBehindShip(): void {
    if (cameraState.fpv) {
      fpvView.pit = 0;
      fpvView.yaw = Math.PI;
    } else {
      this.cameraController.resetBehindTarget(shipState.hd);
    }
  }

  public zoomCamera(factor: number): void {
    if (!cameraState.fpv) {
      this.cameraController.adjustRadius(factor);
    }
  }

  // Métodos de Controle das Ferramentas de Deformação de Terreno
  public setTerrainTool(mode: 'none' | 'dig' | 'fill' | 'boom'): void {
    archipelagoTerrain.toolMode = mode;
    if (mode === 'dig' || mode === 'fill') {
      playerEquipment.equipTool('shovel', mode);
    } else if (mode === 'boom') {
      playerEquipment.equipTool('bomb');
    } else {
      playerEquipment.equipTool('none');
    }
  }

  public setTerrainRadius(radius: number): void {
    archipelagoTerrain.toolRadius = radius;
  }

  public resetTerrainWorld(seedX?: number, seedZ?: number): void {
    const land = archipelagoTerrain.resetWorld(seedX, seedZ, shipState.px, shipState.pz);
    // `findLand` devolve a posição canônica: leva para a imagem mais perto do quadro local atual
    shipState.px = nearestImage(land.x + 80, shipState.px);
    shipState.pz = nearestImage(land.z + 80, shipState.pz);
    archipelagoTerrain.stream(shipState.px, shipState.pz, true);
    this.terrainHeightmap.update(shipState.px, shipState.pz, true);
  }

  /** Serializa seed e deformações do terreno (JSON). */
  public exportTerrainWorld(): string {
    return JSON.stringify(archipelagoTerrain.exportState());
  }

  /** Restaura um mundo salvo; devolve false se o JSON é inválido. */
  public importTerrainWorld(json: string): boolean {
    const state = parseTerrainWorld(json);
    if (!state) return false;
    archipelagoTerrain.importState(state);
    archipelagoTerrain.stream(shipState.px, shipState.pz, true);
    this.terrainHeightmap.update(shipState.px, shipState.pz, true);
    return true;
  }

  public getTerrainStats(): { chunks: number; edits: number } {
    return {
      chunks: archipelagoTerrain.chunks.size,
      edits: archipelagoTerrain.edits.size
    };
  }

  public dispose(): void {
    this.isDestroyed = true;
    this.unsubscribeRebase?.();
    this.islandProps?.dispose();
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    window.removeEventListener('resize', this.onResizeBound);
    this.unsubscribeGraphics?.();
    if (this.onPointerMoveBound) window.removeEventListener('pointermove', this.onPointerMoveBound);
    if (this.onPointerUpBound) window.removeEventListener('pointercancel', this.onPointerUpBound);
    if (this.onKeyDownBound) window.removeEventListener('keydown', this.onKeyDownBound);
    if (this.onKeyUpBound) window.removeEventListener('keyup', this.onKeyUpBound);
    if (this.onMouseMoveBound) window.removeEventListener('mousemove', this.onMouseMoveBound);
    if (this.onPointerDownBound) this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    if (this.onPointerUpBound) this.renderer.domElement.removeEventListener('pointerup', this.onPointerUpBound);
    this.cameraController.dispose();

    if (this.renderer.domElement && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();

    this.shipCannons?.dispose();
    this.aimGuide?.dispose();

    // Itens da cena que pertencem a esta instância (os serviços são descartados mais abaixo)
    this.scene.remove(playerEquipment.thrownBombsGroup);
    this.terrainHeightmap.dispose();
    this.scene.remove(archipelagoTerrain.group);
    this.farTerrain.dispose();
    this.scene.remove(this.farTerrain.group);

    // Desaloca Lens Flare
    this.camera.remove(this.lensFlare.group);
    this.lensFlare.dispose();

    // Descarta e recria navio, terreno, peixes, pesca, equipamento e áudio, e devolve o estado da partida (inclusive a
    // direção das ondas) ao inicial, para a próxima cena não herdar posição, vida, teclas, listeners nem objetos
    // pendurados na câmera.
    resetGameServices();

    // Desalocar geometrias e materiais
    this.oceanMesh.geometry.dispose();
    (this.oceanMesh.material as THREE.Material).dispose();

    this.cloudPass.dispose();
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();

  }
}
