import * as THREE from 'three';
import { OceanUniforms } from './types';
import { createOceanMesh } from './OceanMesh';
import { createSkyDome } from './SkyDome';
import { createClouds } from './Clouds';
import { DayNightCycle } from './DayNightCycle';
import { CameraController } from './CameraController';
import { shipModel } from '../ship/ship';
import { updShipPhysics } from '../ship/updShipPhysics';
import { ILHAS, archipelagoTerrain, createArchipelagoMesh } from '../world/archipelago';
import { SEAS, shipState, windState, cameraState, fpvView, keys, joy, camJoy, interactionState, anchorState, playerState, helmState } from '../core/state';
import { CONTROLS } from '../core/controlSettings';
import { waveHeightAt } from '../world/ocean';
import { setCanvas, worldScene, cam } from '../core/renderer';
import { updFPV, updGlow, setFpv } from '../player/playerController';
import { fishManager } from '../world/fish';
import { updateWeatherFx, getRipplesCount, getSplashesCount } from '../world/weather';
import { debugProfiler, DEBUG_FLAGS, IS_DEBUG } from '../core/debugProfiler';
import { fishingSystem } from '../world/fishing';
import { updWind, WIND, WIND_CFG, setWind, pointOfSail } from '../world/wind';
import { updWindFx } from '../world/windFx';
import { playerEquipment } from '../ship/playerEquipment';
import { applyRimLightingToHierarchy } from './RimLighting';
import { ProceduralLensFlare } from './LensFlare';
import { Audio } from '../core/audio';
import { TerrainHeightmap } from './TerrainHeightmap';
import { terrainLOD, FarTerrain } from '../world/terrain';
import { applyWetSand } from '../world/terrain/wetSand';
import { onShipGrounding } from '../world/terrain/tools/shipImpact';
import { buildShipCannons } from '../ship/model/cannons';
import { setupCannonHud, updateCannonHud } from '../ui/cannonHud';
import { adjustAim, isAimActive } from '../combat/cannon/cannonAim';
import { AimGuide } from '../combat/cannon/aimGuide';
import { GRAPHICS, subscribeGraphicsSettings } from '../core/graphicsSettings';
import { setupPerfOverlay, perfFrame, perfBeginFrame, perfBeforeRender } from '../debug/perfOverlay';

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
}

export class OceanScene {
  private container: HTMLElement;
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public uniforms: OceanUniforms;
  public terrainHeightmap: TerrainHeightmap;

  private oceanMesh: THREE.Mesh;
  private skyMesh: THREE.Mesh;
  private cloudMesh: THREE.Mesh;

  public dayNightCycle: DayNightCycle;
  public cameraController: CameraController;

  private clock = new THREE.Clock();
  private animationFrameId: number | null = null;
  private isDestroyed = false;

  private pixelRatio: number;
  private maxPixelRatio = 2;
  private goodSeconds = 0;
  private frameAccumulator = 0;
  private frameCounter = 0;
  private terrainCounter = 0;
  private telemetryTimer = 0;
  private cameraWorldPos = new THREE.Vector3();
  private cameraWorldDir = new THREE.Vector3();
  private wakeTimer = 0;
  private lensFlare: ProceduralLensFlare;
  private farTerrain: FarTerrain;
  private occluderObjects: THREE.Object3D[] = [];
  private currentExposure = 1.0;
  private shipCannons?: ReturnType<typeof buildShipCannons>;
  private aimGuide?: AimGuide;
  private shipVel = new THREE.Vector3();

  public onTimeUpdate?: (hour: number, formattedTime: string) => void;
  public onNavUpdate?: (telemetry: NavTelemetry) => void;
  public onTerrainUpdate?: (stats: TerrainStats) => void;
  public onFpvChange?: (isFpv: boolean) => void;

  private onResizeBound: () => void;
  private unsubscribeGraphics?: () => void;

  constructor(container: HTMLElement, options: OceanSceneOptions = {}) {
    this.container = container;
    this.onTimeUpdate = options.onTimeUpdate;
    this.onNavUpdate = options.onNavUpdate;
    this.onTerrainUpdate = options.onTerrainUpdate;
    this.onFpvChange = options.onFpvChange;
    archipelagoTerrain.toolMode = 'none';

    if (options.initialWindSpeed !== undefined) {
      WIND_CFG.speed = Math.max(WIND_CFG.minSpeed, Math.min(WIND_CFG.maxSpeed, options.initialWindSpeed));
    }
    if (options.initialWindDirDeg !== undefined) {
      const rad = (options.initialWindDirDeg * Math.PI) / 180;
      WIND_CFG.dir = Math.atan2(Math.sin(rad), Math.cos(rad));
    }

    // 1. Inicializar renderizador WebGL
    this.renderer = new THREE.WebGLRenderer({
      antialias: GRAPHICS.antialias,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = GRAPHICS.shadowQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    this.pixelRatio = Math.min(GRAPHICS.pixelRatio, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.renderer.domElement.style.position = 'fixed';
    this.renderer.domElement.style.inset = '0';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'grab';

    this.container.appendChild(this.renderer.domElement);

    // 2. Inicializar Cena, Câmera e Nevoeiro
    this.scene = new THREE.Scene();
    this.scene.add(worldScene);
    this.camera = cam;
    const getFogDensity = (dist: number) => Math.max(0.0007, 2.2 / Math.max(300, dist));
    const fog = new THREE.FogExp2(0xffffff, getFogDensity(GRAPHICS.renderDistance));
    this.scene.fog = fog;

    setupPerfOverlay({
      renderer: this.renderer,
      scene: this.scene,
      getExtra: () => ({
        chunks: archipelagoTerrain.chunks.size,
        edits: archipelagoTerrain.edits.size,
        tParticles: (archipelagoTerrain as any).particles?.length ?? 0,
        balls: this.shipCannons ? this.shipCannons.rigs.reduce((n, r) => n + r.balls.length, 0) : 0
      })
    });

    // 3. Inicializar Textura de Altura do Terreno e Uniforms
    this.terrainHeightmap = new TerrainHeightmap();

    this.uniforms = {
      uT: { value: 0 },
      uH: { value: options.waveHeight ?? 1.0 },
      uC: { value: options.choppiness ?? 0.85 },
      uF: { value: options.foam ?? 1.0 },
      uMeshOffset: { value: new THREE.Vector2(0, 0) },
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
      uShipPos: { value: new THREE.Vector3(0, 0, 0) },
      uShipHeading: { value: 0 },
      uShipPitch: { value: 0 },
      uShipRoll: { value: 0 },
      uShipSpeed: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlayerSpeed: { value: 0 },
      uPlayerYaw: { value: 0 },
      uPlayerInWater: { value: 0 },
      uCamDir: { value: new THREE.Vector3(0, 0, -1) },
      uMoonScale: { value: 1.0 },
      uMoonDiskC: { value: new THREE.Color('#a8c0ff') },
      uMoonPhase: { value: 0.55 },
      uGreenFlash: { value: 0.0 },
      uFogActive: { value: 1.0 },
      uFogDensity: { value: fog.density * fog.density },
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
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 2000;
    
    const moon = new THREE.DirectionalLight(0x9db8ff, 0);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x1a5a70, 0.6);
    this.scene.add(sun, moon, hemi);
    this.scene.add(sun.target, moon.target);

    // 5. Instanciar Módulos Visuais
    this.skyMesh = createSkyDome(this.uniforms);
    this.scene.add(this.skyMesh);

    this.oceanMesh = createOceanMesh(this.uniforms);
    this.scene.add(this.oceanMesh);

    this.cloudMesh = createClouds(14);
    this.cloudMesh.visible = GRAPHICS.cloudsAndSky;
    this.scene.add(this.cloudMesh);

    // Inicializa o terreno procedural infinito com deformação
    this.scene.add(createArchipelagoMesh());
    this.farTerrain = new FarTerrain();
    applyWetSand(archipelagoTerrain.getMaterial(), this.uniforms, 'near');
    this.farTerrain.materials.forEach((m, i) => applyWetSand(m, this.uniforms, 'far' + i));
    this.scene.add(this.farTerrain.group);
    this.scene.add(playerEquipment.thrownBombsGroup);

    // Assegura que o navio inicie em águas navegáveis
    if (archipelagoTerrain.getHeight(shipState.px, shipState.pz) > -2.0) {
      for (let r = 30; r < 600; r += 20) {
        let found = false;
        for (let a = 0; a < 8; a++) {
          const tx = Math.cos(a * Math.PI / 4) * r;
          const tz = Math.sin(a * Math.PI / 4) * r;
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
    setupCannonHud(() => this.shipCannons, () => this.shipVel);

    // Inicia com as velas abertas (60%) prontas para navegar estilo arcade
    for (const s of shipModel.sails) {
      if (s.t === 0) {
        s.t = 0.65;
        s.d = 0.65;
      }
    }

    // Oclusor para o teste de oclusão do Lens Flare (navio e montanhas do terreno)
    this.occluderObjects = [shipModel.ship, archipelagoTerrain.group];

    // Inicializa sistema de Lens Flare procedural na câmera
    this.lensFlare = new ProceduralLensFlare();
    this.lensFlare.group.visible = GRAPHICS.lensFlare;
    this.camera.add(this.lensFlare.group);
    this.scene.add(this.camera);

    this.unsubscribeGraphics = subscribeGraphicsSettings((g) => {
      this.pixelRatio = g.pixelRatio;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.shadowMap.enabled = g.shadowQuality !== 'low';
      this.handleResize();
      if (this.scene.fog) {
        const getFogDensity = (dist: number) => Math.max(0.0007, 2.2 / Math.max(300, dist));
        (this.scene.fog as THREE.FogExp2).density = getFogDensity(g.renderDistance);
      }
      if (this.cloudMesh) this.cloudMesh.visible = g.cloudsAndSky;
      if (this.lensFlare) this.lensFlare.group.visible = g.lensFlare;
    });

    setCanvas(this.renderer.domElement);
    if (IS_DEBUG && typeof window !== 'undefined') {
      (window as any).oceanScene = this;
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

    // 7. Controlador de Câmera
    this.cameraController = new CameraController(this.camera, this.renderer.domElement, {
      autoRotate: options.autoCamera ?? true
    });

    // 8. Eventos de Redimensionamento e Entrada
    this.onResizeBound = this.handleResize.bind(this);
    window.addEventListener('resize', this.onResizeBound);
    this.handleResize();

    this.setupInputListeners();

    // 9. Iniciar Loop de Renderização
    this.startLoop();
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
      if (cameraState.fpv && document.pointerLockElement) {
        if (playerEquipment.currentTool === 'shovel') {
          playerEquipment.triggerShovelAction(this.camera);
        } else if (playerEquipment.currentTool === 'bomb') {
          playerEquipment.throwBomb(this.camera, archipelagoTerrain.bombRadius);
        }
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
      if (this.pointerDownPos) {
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        this.pointerDownPos = null;
        if (dist < 6) {
          const rect = this.renderer.domElement.getBoundingClientRect();
          if (playerEquipment.currentTool === 'shovel') {
            playerEquipment.triggerShovelAction(this.camera, rect, e.clientX, e.clientY);
          } else if (playerEquipment.currentTool === 'bomb') {
            playerEquipment.throwBomb(this.camera, archipelagoTerrain.bombRadius);
          }
        }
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
    const loop = () => {
      if (this.isDestroyed) return;
      perfBeginFrame();

      const dt = Math.min(this.clock.getDelta(), 0.05);

      // Atualiza tempo de animação das ondas
      this.uniforms.uT.value += dt;
      SEAS.wt = this.uniforms.uT.value;
      SEAS.amp = this.uniforms.uH.value;
      SEAS.chop = this.uniforms.uC.value;

      // 1. Atualiza dinâmica física do vento e rajadas no ponto do navio
      const { vwx, vwz, wang } = updWind(dt, shipState.px, shipState.pz);
      windState.s = WIND.speed;
      windState.d = WIND.ang;
      windState.vx = vwx;
      windState.vz = vwz;

      // Controle direto de navegação arcade em 3ª pessoa
      if (!cameraState.fpv && isAimActive()) {
        const az = Math.max(-1, Math.min(1, (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx));
        const el = Math.max(-1, Math.min(1, (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy));
        adjustAim(dt, az, el);
        helmState.t += (0 - helmState.t) * Math.min(1, dt * 3.8);
      } else if (!cameraState.fpv) {
        // Leme: D/A ou Setas ou Analógico Esquerdo joy.dx (Direita = Estibordo +, Esquerda = Bombordo -)
        const keySteer = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
        if (keySteer !== 0) {
          helmState.t = Math.max(-1, Math.min(1, helmState.t + keySteer * dt * 2.8));
        } else if (Math.abs(joy.dx) > 0.03) {
          // Analógico Dinâmico do Leme: segue diretamente a inclinação do joystick com interpolação suave
          helmState.t += (joy.dx - helmState.t) * Math.min(1, dt * 7.5);
        } else {
          helmState.t += (0 - helmState.t) * Math.min(1, dt * 3.8);
        }


      }

      // 2. Atualiza hidrodinâmica e aerodinâmica do navio com vetor dinâmico de vento
      const phys = updShipPhysics(dt, 0.4, 1.0, wang, vwx, vwz);
      if (phys.ground) onShipGrounding(phys.ground, dt);

      // Atualiza rotação e posição do casco do navio com base na hidrostática e ondas
      const sdt = Math.min(dt, 0.05);
      const kA = 3.5, cA = 1.8;
      const targetPitch = -Math.atan2(phys.hb - phys.hs, 10.4);
      shipState.ptv += (kA * (targetPitch - shipState.pt) - cA * shipState.ptv) * sdt;
      shipState.pt = THREE.MathUtils.clamp(shipState.pt + shipState.ptv * sdt, -0.20, 0.20);
      const targetWaveRoll = Math.atan2(phys.hp - phys.ht, 4.4);
      shipState.wrv += (kA * (targetWaveRoll - shipState.wr) - cA * shipState.wrv) * sdt;
      shipState.wr = THREE.MathUtils.clamp(shipState.wr + shipState.wrv * sdt, -0.15, 0.15);
      // Inclinação combinada (vento + ondas) limitada para nunca deitar no mar
      const targetRoll = THREE.MathUtils.clamp(shipState.heel + shipState.wr, -0.25, 0.25);

      shipModel.ship.position.set(shipState.px, shipState.y, shipState.pz);
      shipModel.ship.rotation.set(shipState.pt, shipState.hd, -targetRoll, 'YXZ');

      this.shipVel.set(shipState.svx, 0, shipState.svz);
      this.shipCannons?.update(dt, this.shipVel);
      if (this.shipCannons) this.aimGuide?.update(dt, this.shipCannons.entries, this.shipVel);
      updateCannonHud();

      // Atualiza uniforms do navio no shader do oceano
      this.uniforms.uShipPos.value.set(shipState.px, shipState.y, shipState.pz);
      this.uniforms.uShipHeading.value = shipState.hd;
      this.uniforms.uShipPitch.value = shipState.pt;
      this.uniforms.uShipRoll.value = -targetRoll;
      this.uniforms.uShipSpeed.value = Math.max(0, shipState.v);

      // Atualiza posição da câmera: órbita ao redor do navio ou controle FPV
      if (!cameraState.fpv) {
        // Analógico / Arraste da câmera controla a órbita
        if (Math.abs(camJoy.dx) > 0.02 || Math.abs(camJoy.dy) > 0.02) {
          this.cameraController.applyOrbit(camJoy.dx, camJoy.dy, dt);
          camJoy.dx *= 0.25;
          camJoy.dy *= 0.25;
        }
        this.cameraController.target.set(shipState.px, shipState.y + 2.5, shipState.pz);
        this.cameraController.update(dt);
      } else {
        // Em FPV: Analógico Direito controla a rotação da visão/cabeça do jogador
        if (Math.abs(camJoy.dx) > 0.02 || Math.abs(camJoy.dy) > 0.02) {
          const profile = CONTROLS.fpv.right;
          const yDir = profile.invertY ? -1 : 1;
          fpvView.yaw -= camJoy.dx * dt * 2.4 * profile.sensX;
          fpvView.pit = Math.max(-1.4, Math.min(1.4, fpvView.pit - camJoy.dy * dt * 1.9 * profile.sensY * yDir));
          interactionState.pX += camJoy.dx * 16;
          interactionState.pY += camJoy.dy * 16;
        }
        updFPV(dt, this.camera, this.scene);
      }

      // Atualiza uniforms do jogador nadando no mar
      const isSwimmingInSea = (playerState.m === 'swim' || playerState.wet) && ILHAS.tH(playerState.wx, playerState.wz) < -0.2;
      this.uniforms.uPlayerPos.value.set(playerState.wx, playerState.y, playerState.wz);
      this.uniforms.uPlayerSpeed.value = isSwimmingInSea ? (playerState.speed || 0) : 0;
      this.uniforms.uPlayerYaw.value = fpvView.yaw;
      this.uniforms.uPlayerInWater.value = isSwimmingInSea ? 1.0 : 0.0;

      // Obtém a posição mundial real da câmera (funciona em FPV, livre ou natação)
      this.camera.updateMatrixWorld(true);
      this.camera.getWorldPosition(this.cameraWorldPos);

      // Atualiza ciclo de luz solar/lunar centrado na posição mundial do jogador
      this.dayNightCycle.update(dt, this.cameraWorldPos);
      // Neblina do shader do oceano acompanha o FogExp2 da cena (densidade ao quadrado)
      const fogD = (this.scene.fog as THREE.FogExp2).density;
      this.uniforms.uFogDensity.value = fogD * fogD;

      // Atualiza telemetria de navegação e relógio em taxa estável (~10 Hz)
      this.telemetryTimer += dt;
      if (this.telemetryTimer >= 0.1) {
        this.telemetryTimer = 0;
        if (this.onTimeUpdate) {
          this.onTimeUpdate(this.dayNightCycle.hour, this.dayNightCycle.getFormattedTime());
        }

        if (this.onNavUpdate) {
          const sail = pointOfSail(shipState.hd, WIND.ang);
          let totalHoist = 0;
          for (const s of shipModel.sails) totalHoist += s.d;
          const avgHoist = shipModel.sails.length > 0 ? totalHoist / shipModel.sails.length : 0;
          const sailsPercent = Math.round(avgHoist * 100);

          this.onNavUpdate({
            speedKnots: Math.max(0, shipState.v),
            headingDeg: Math.round(((shipState.hd * 180) / Math.PI + 360) % 360),
            windSpeed: windState.s,
            windDirDeg: Math.round(((windState.d * 180) / Math.PI + 360) % 360),
            beaufort: WIND.beaufort,
            pointOfSail: sail.name,
            anchorDown: anchorState.d > 0.05 || anchorState.t > 0.5,
            anchorSet: !!anchorState.set,
            playerMode: playerState.m,
            sailsPercent,
            isFpv: cameraState.fpv
          });
        }
      }

      updGlow(dt, performance.now());

      // Atualiza cardumes e física de natação dos peixes
      if (DEBUG_FLAGS.fish) {
        const t0Fish = performance.now();
        fishManager.update(dt, performance.now(), shipState.px, shipState.pz);
        debugProfiler.recordTime('fish', performance.now() - t0Fish);
      }

      // Clima e ondulações
      if (DEBUG_FLAGS.weatherRipples) {
        const t0Weather = performance.now();
        updateWeatherFx(dt);
        updWindFx(dt, this.cameraWorldPos.x, this.cameraWorldPos.z);
        debugProfiler.recordTime('weather', performance.now() - t0Weather);
      }

      // Atualiza mecânica e dinâmica física da vara de pesca
      fishingSystem.update(dt, performance.now());

      // Desloca o mar procedural infinito para acompanhar a câmera
      this.uniforms.uMeshOffset.value.set(this.cameraWorldPos.x, this.cameraWorldPos.z);

      // Posiciona cúpula celeste e nuvens centradas na posição mundial da câmera
      this.skyMesh.position.copy(this.cameraWorldPos);
      this.cloudMesh.position.set(this.cameraWorldPos.x, 0, this.cameraWorldPos.z);

      // Rotação suave das nuvens
      this.cloudMesh.rotation.y += dt * 0.004;

      // Atualiza direção da câmera para os halos reativos do céu
      this.camera.getWorldDirection(this.cameraWorldDir);
      this.uniforms.uCamDir.value.copy(this.cameraWorldDir);

      // Atualiza sistema de Lens Flare procedural com teste de oclusão por raycast
      if (DEBUG_FLAGS.lensFlare) {
        const t0LensFlare = performance.now();
        this.lensFlare.update(
          this.camera,
          this.uniforms.uSunD.value,
          this.uniforms.uSunC.value,
          this.occluderObjects,
          dt
        );
        debugProfiler.recordTime('lensFlare', performance.now() - t0LensFlare);
      } else if (this.lensFlare.group.visible) {
        this.lensFlare.group.visible = false;
      }

      // Adaptação visual fisiológica sutil ao olhar para o sol sem sobreexpor o navio
      const sunDotCam = this.cameraWorldDir.dot(this.uniforms.uSunD.value);
      const sunElev = this.uniforms.uSunD.value.y;
      const lookingAtSun = sunDotCam > 0.88 && sunElev > -0.02;

      let targetExposure = 1.0;
      if (lookingAtSun) {
        const alignFactor = THREE.MathUtils.smoothstep(0.88, 0.995, sunDotCam);
        targetExposure = 1.0 + alignFactor * 0.12;
      }

      // Interpolação assimétrica: ofuscamento rápido (~0.6s) e recuperação suave (~1.6s)
      const adaptSpeed = targetExposure > this.currentExposure ? 3.8 : 1.35;
      this.currentExposure = THREE.MathUtils.lerp(this.currentExposure, targetExposure, Math.min(1.0, dt * adaptSpeed));
      this.renderer.toneMappingExposure = this.currentExposure;

      // Streaming contínuo dos chunks de ilhas ao redor do foco ativo e física de efeitos
      const followPlayer = cameraState.fpv && playerState.m === 'swim';
      const focusX = followPlayer ? playerState.wx : shipState.px;
      const focusZ = followPlayer ? playerState.wz : shipState.pz;
      const t0Terrain = performance.now();
      archipelagoTerrain.stream(focusX, focusZ);
      this.farTerrain.update(focusX, focusZ);
      this.terrainHeightmap.update(focusX, focusZ);
      terrainLOD.updateFocus(focusX, focusZ);
      archipelagoTerrain.updateEffects(dt);
      debugProfiler.recordTime('terrain', performance.now() - t0Terrain);
      playerEquipment.update(dt, this.scene);

      // Trepidação de impacto sísmico/explosão (Camera Shake)
      if (archipelagoTerrain.cameraShake > 0) {
        const shake = archipelagoTerrain.cameraShake * 0.45;
        this.camera.position.x += (Math.random() - 0.5) * shake;
        this.camera.position.y += (Math.random() - 0.5) * shake;
        this.camera.position.z += (Math.random() - 0.5) * shake;
      }

      // Renderiza frame
      const t0Render = performance.now();
      perfBeforeRender();
      this.renderer.render(this.scene, this.camera);
      perfFrame(dt);
      debugProfiler.recordTime('render', performance.now() - t0Render);

      if (IS_DEBUG) {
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

      if (dt < 0.2) { this.frameAccumulator += dt; this.frameCounter++; }   // ignora travadas de aba/troca de janela
      if (this.frameAccumulator >= 1.0) {
        const fps = this.frameCounter / this.frameAccumulator;
        this.frameAccumulator = 0; this.frameCounter = 0;
        if (fps < 45 && this.pixelRatio > 0.75) {
          this.goodSeconds = 0; this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.15);
          this.renderer.setPixelRatio(this.pixelRatio); this.handleResize();
        } else if (fps >= 56) {
          this.goodSeconds++;
          if (this.goodSeconds >= 4 && this.pixelRatio < this.maxPixelRatio) {
            this.goodSeconds = 0; this.pixelRatio = Math.min(this.maxPixelRatio, this.pixelRatio + 0.1);
            this.renderer.setPixelRatio(this.pixelRatio); this.handleResize();
          }
        } else { this.goodSeconds = 0; }
      }

      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  // Métodos de Controle Público
  public setWaveHeight(height: number): void {
    this.uniforms.uH.value = height;
  }

  public setChoppiness(choppiness: number): void {
    this.uniforms.uC.value = choppiness;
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
    shipState.px = land.x + 80;
    shipState.pz = land.z + 80;
    archipelagoTerrain.stream(shipState.px, shipState.pz, true);
    this.terrainHeightmap.update(shipState.px, shipState.pz, true);
    terrainLOD.updateFocus(shipState.px, shipState.pz, true);
  }

  public getTerrainStats(): { chunks: number; edits: number } {
    return {
      chunks: archipelagoTerrain.chunks.size,
      edits: archipelagoTerrain.edits.size
    };
  }

  public dispose(): void {
    this.isDestroyed = true;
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

    // Limpa entidades marinhas
    fishManager.clearAll();
    fishingSystem.unequip();

    // Desaloca equipamentos do jogador
    this.scene.remove(playerEquipment.thrownBombsGroup);
    playerEquipment.dispose();

    // Desaloca terreno procedural do arquipélago
    archipelagoTerrain.onModified = undefined;
    this.terrainHeightmap.dispose();
    terrainLOD.clear();
    archipelagoTerrain.dispose();
    this.scene.remove(archipelagoTerrain.group);
    this.farTerrain.dispose();
    this.scene.remove(this.farTerrain.group);

    // Desaloca Lens Flare
    this.camera.remove(this.lensFlare.group);
    this.lensFlare.dispose();

    // Desalocar geometrias e materiais
    this.oceanMesh.geometry.dispose();
    (this.oceanMesh.material as THREE.Material).dispose();

    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as THREE.Material).dispose();

    this.cloudMesh.geometry.dispose();
    (this.cloudMesh.material as THREE.Material).dispose();
  }
}
