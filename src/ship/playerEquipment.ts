import * as THREE from 'three';
import { onRebase } from '../core/rebaseCore';
import { cam } from '../core/renderer';
import { disposeObject3D } from '../core/disposeObject';
import { archipelagoTerrain } from '../world/archipelago';
import { Audio } from '../core/audio';
import { cameraState, playerState } from '../core/state';
import { WORLD_COLLIDERS } from '../world/islands/colliders';
import { spawnSplash } from '../world/weather';
import { BOMB, bombArc, bombVelocity, marchAim, PICKAXE, SHOVEL } from '../world/terrain/tools/toolRules';

const T = THREE;

export interface ThrownBomb {
  mesh: THREE.Group;
  light: THREE.PointLight;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  radius: number;
  life: number;
}

/** Ferramenta na mão. */
export type ToolKind = 'none' | 'shovel' | 'pickaxe' | 'bomb';

/** Onde a ferramenta equipada vai agir e se pode agir ali. */
export interface ToolAim {
  visible: boolean;
  ok: boolean;
  /** O chão na mira é pedra. */
  rock: boolean;
  /** Por que não dá (aviso ao tentar). */
  reason: string;
  x: number;
  y: number;
  z: number;
}

/** Chão para a mira e a bomba: o relevo ou o topo de uma construção (telhado, píer), o que for mais alto. */
const groundOrRoof = (x: number, z: number) => Math.max(archipelagoTerrain.getHeight(x, z), WORLD_COLLIDERS.topAt(x, z, 999));

const _o = new THREE.Vector3();
const _d = new THREE.Vector3();

class PlayerEquipmentManager {
  // Lanterna e Luneta existentes
  public lanternOn = false;
  public lanternMode: 'hand' | 'belt' = 'hand';
  private spyglassActive = false;
  private lanternLight: THREE.PointLight | null = null;
  private defaultFov = 55;
  private zoomFov = 15;

  // Ferramentas de Relevo e Escavação
  public currentTool: ToolKind = 'none';
  public shovelMode: 'dig' | 'fill' = 'dig';

  // Grupos 3D na câmera FPV
  public shovelGroup: THREE.Group;
  public pickaxeGroup: THREE.Group;
  public bombGroup: THREE.Group;
  private bombFuseLight: THREE.PointLight;
  private bombFuseSpark: THREE.Mesh;

  // Bombas físicas arremessadas na cena mundial
  public thrownBombsGroup: THREE.Group = new THREE.Group();
  private thrownBombs: ThrownBomb[] = [];

  // Animações procedurais
  private shovelSwingTimer = 0;
  private shovelSwingDuration: number = SHOVEL.SWING;
  private pickSwingTimer = 0;
  private bombThrowCooldown = 0;
  private idleTime = 0;

  // Transformações base
  private shovelBasePos = new THREE.Vector3(0.24, -0.24, -0.34);
  private shovelBaseRot = new THREE.Euler(1.30, -0.16 + Math.PI * 2, -0.28);
  private pickBasePos = new THREE.Vector3(0.3, -0.4, -0.52);
  private pickBaseRot = new THREE.Euler(-0.3, 0.25, -0.62);
  private bombBasePos = new THREE.Vector3(0.22, -0.22, -0.40);
  private bombBaseRot = new THREE.Euler(0.2, -0.3, 0.15);

  constructor() {
    // 1. Inicializa luz da lanterna
    this.lanternLight = new THREE.PointLight(0xffb84d, 0, 18, 1.2);
    this.lanternLight.position.set(-0.25, -0.2, -0.4);
    cam.add(this.lanternLight);

    // 2. Constrói modelo 3D detalhado e anatomicamente correto da Pá (Shovel)
    this.shovelGroup = this.buildShovelMesh();
    cam.add(this.shovelGroup);
    this.pickaxeGroup = this.buildPickaxeMesh();
    cam.add(this.pickaxeGroup);

    // 3. Constrói modelo 3D detalhado da Bomba (Bomb)
    const { group, light, spark } = this.buildBombMesh();
    this.bombGroup = group;
    this.bombFuseLight = light;
    this.bombFuseSpark = spark;
    cam.add(this.bombGroup);

    // 4. Configura visibilidade inicial
    this.updateToolVisibility();

    // A vara de pesca e as ferramentas não ficam na mão ao mesmo tempo
    if (typeof window !== 'undefined') window.addEventListener('rod-equipped', this.onRodEquipped);
  }

  private onRodEquipped = (): void => {
    if (this.currentTool !== 'none') this.equipTool('none');
  };

  /**
   * Picareta em 3D: cabo de madeira com empunhadura enrolada (a mão na origem, o cabo subindo em y) e, na ponta, a
   * cabeça de ferro forjado com o bico pontudo para a frente e a lâmina chata para trás, presa por um anel.
   */
  private buildPickaxeMesh(): THREE.Group {
    const group = new T.Group();
    const wood = new T.MeshStandardMaterial({ color: 0x7a4e2a, roughness: 0.8, metalness: 0.05, flatShading: true });
    const wrap = new T.MeshStandardMaterial({ color: 0x3d2716, roughness: 0.9, metalness: 0.02, flatShading: true });
    // Pouco metálico: sem mapa de ambiente, metal puro fica preto
    const iron = new T.MeshStandardMaterial({ color: 0x6b727e, roughness: 0.55, metalness: 0.35, flatShading: true });
    const edge = new T.MeshStandardMaterial({ color: 0xc8d0dc, roughness: 0.35, metalness: 0.4, flatShading: true });

    const handle = new T.Mesh(new T.CylinderGeometry(0.019, 0.025, 0.66, 7), wood);
    handle.position.y = 0.26;
    const grip = new T.Mesh(new T.CylinderGeometry(0.029, 0.029, 0.15, 7), wrap);
    grip.position.y = 0.0;
    const knob = new T.Mesh(new T.CylinderGeometry(0.031, 0.024, 0.03, 7), wrap);
    knob.position.y = -0.085;

    // Cabeça: anel no topo do cabo e dois braços levemente curvados
    const head = new T.Group();
    head.position.y = 0.58;
    const collar = new T.Mesh(new T.BoxGeometry(0.06, 0.07, 0.07), iron);
    const front = new T.Mesh(new T.ConeGeometry(0.026, 0.24, 5), iron);
    front.rotation.x = -Math.PI / 2 - 0.18;
    front.position.set(0, -0.012, -0.14);
    const tip = new T.Mesh(new T.ConeGeometry(0.012, 0.06, 5), edge);
    tip.rotation.x = -Math.PI / 2 - 0.18;
    tip.position.set(0, -0.034, -0.27);
    const back = new T.Mesh(new T.BoxGeometry(0.05, 0.022, 0.18), iron);
    back.rotation.x = 0.16;
    back.position.set(0, -0.012, 0.12);
    const blade = new T.Mesh(new T.BoxGeometry(0.062, 0.01, 0.035), edge);
    blade.rotation.x = 0.16;
    blade.position.set(0, -0.026, 0.215);
    head.add(collar, front, tip, back, blade);

    group.add(handle, grip, knob, head);
    group.scale.setScalar(0.8);
    group.position.copy(this.pickBasePos);
    group.rotation.copy(this.pickBaseRot);
    group.visible = false;
    return group;
  }

  /**
   * Constrói a Pá em 3D: modelo correto orientado para a frente/baixo,
   * com empunhadura em D na mão, cabo torneado, soquete reforçado e lâmina de aço em concha com gume afiado.
   */
  private buildShovelMesh(): THREE.Group {
    const group = new T.Group();

    // Materiais detalhados com estilo brutalista/realista
    const matWood = new T.MeshStandardMaterial({
      color: 0x724927,
      roughness: 0.78,
      metalness: 0.05,
      flatShading: true
    });
    const matDarkWrap = new T.MeshStandardMaterial({
      color: 0x3d2716,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true
    });
    const matForgedIron = new T.MeshStandardMaterial({
      color: 0x272b33,
      roughness: 0.60,
      metalness: 0.70,
      flatShading: true
    });
    const matSteelBlade = new T.MeshStandardMaterial({
      color: 0x586070,
      roughness: 0.38,
      metalness: 0.82,
      flatShading: true,
      side: THREE.DoubleSide
    });
    const matSteelEdge = new T.MeshStandardMaterial({
      color: 0xa8b2c2,
      roughness: 0.20,
      metalness: 0.92,
      flatShading: true,
      side: THREE.DoubleSide
    });
    const matBrass = new T.MeshStandardMaterial({
      color: 0xc49b45,
      roughness: 0.35,
      metalness: 0.75,
      flatShading: true
    });

    // 1. EMPUNHADURA EM D (Base onde a mão do jogador segura - y = 0.00 a 0.08)
    const gripBar = new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 0.10, 8), matWood);
    gripBar.rotation.z = Math.PI / 2;
    gripBar.position.set(0, 0.02, 0);
    group.add(gripBar);

    // Braços laterais metálicos do punho em D
    const armLeft = new T.Mesh(new T.BoxGeometry(0.012, 0.065, 0.016), matForgedIron);
    armLeft.position.set(-0.044, 0.048, 0);
    group.add(armLeft);

    const armRight = new T.Mesh(new T.BoxGeometry(0.012, 0.065, 0.016), matForgedIron);
    armRight.position.set(0.044, 0.048, 0);
    group.add(armRight);

    // Conector metálico na junção do cabo
    const handleCollar = new T.Mesh(new T.BoxGeometry(0.096, 0.018, 0.022), matBrass);
    handleCollar.position.set(0, 0.078, 0);
    group.add(handleCollar);

    // 2. CABO DE CARVALHO TORNEADO (Shaft - y = 0.08 a 0.58)
    const shaft = new T.Mesh(new T.CylinderGeometry(0.014, 0.015, 0.50, 8), matWood);
    shaft.position.set(0, 0.33, 0);
    group.add(shaft);

    // Cinta de couro para empunhadura intermediária
    const gripWrap = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.11, 8), matDarkWrap);
    gripWrap.position.set(0, 0.28, 0);
    group.add(gripWrap);

    // 3. SOQUETE / COLARINHO DE AÇO FORJADO (y = 0.57 a 0.65)
    const socket = new T.Mesh(new T.CylinderGeometry(0.018, 0.023, 0.09, 8), matForgedIron);
    socket.position.set(0, 0.61, 0);
    group.add(socket);

    // Rebites de reforço em latão
    const rivet1 = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.044, 6), matBrass);
    rivet1.rotation.z = Math.PI / 2;
    rivet1.position.set(0, 0.59, 0);
    group.add(rivet1);

    const rivet2 = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.044, 6), matBrass);
    rivet2.rotation.x = Math.PI / 2;
    rivet2.position.set(0, 0.63, 0);
    group.add(rivet2);

    // 4. LÂMINA / CONCHA DE AÇO DA PÁ (y = 0.65 a 0.88)
    const bladeGroup = new T.Group();

    // Ombros reforçados (Footstep / Step para pisar e cravar a pá no solo)
    const shoulders = new T.Mesh(new T.BoxGeometry(0.16, 0.016, 0.026), matForgedIron);
    shoulders.position.set(0, 0.655, 0.005);
    bladeGroup.add(shoulders);

    const stepLeft = new T.Mesh(new T.BoxGeometry(0.014, 0.022, 0.022), matForgedIron);
    stepLeft.position.set(-0.075, 0.665, 0.006);
    bladeGroup.add(stepLeft);

    const stepRight = new T.Mesh(new T.BoxGeometry(0.014, 0.022, 0.022), matForgedIron);
    stepRight.position.set(0.075, 0.665, 0.006);
    bladeGroup.add(stepRight);

    // Nervura central reforçada (Spine)
    const spine = new T.Mesh(new T.CylinderGeometry(0.010, 0.005, 0.18, 6), matForgedIron);
    spine.position.set(0, 0.74, 0.012);
    bladeGroup.add(spine);

    // Placa principal da concha
    const scoopPlate = new T.Mesh(new T.BoxGeometry(0.14, 0.14, 0.008), matSteelBlade);
    scoopPlate.position.set(0, 0.725, 0.002);
    bladeGroup.add(scoopPlate);

    // Bordas laterais côncavas para retenção de areia e terra
    const wingL = new T.Mesh(new T.BoxGeometry(0.012, 0.13, 0.020), matSteelBlade);
    wingL.position.set(-0.072, 0.725, 0.009);
    wingL.rotation.y = 0.15;
    bladeGroup.add(wingL);

    const wingR = new T.Mesh(new T.BoxGeometry(0.012, 0.13, 0.020), matSteelBlade);
    wingR.position.set(0.072, 0.725, 0.009);
    wingR.rotation.y = -0.15;
    bladeGroup.add(wingR);

    // Gume cortante inferior afunilado (Cutting Edge afiado)
    const edgeBase = new T.Mesh(new T.BoxGeometry(0.12, 0.07, 0.006), matSteelEdge);
    edgeBase.position.set(0, 0.81, 0.001);
    bladeGroup.add(edgeBase);

    // Chanfros cortantes angulados em cunha triangular
    const edgeBevelL = new T.Mesh(new T.BoxGeometry(0.055, 0.055, 0.005), matSteelEdge);
    edgeBevelL.position.set(-0.035, 0.84, 0.001);
    edgeBevelL.rotation.z = -0.4;
    bladeGroup.add(edgeBevelL);

    const edgeBevelR = new T.Mesh(new T.BoxGeometry(0.055, 0.055, 0.005), matSteelEdge);
    edgeBevelR.position.set(0.035, 0.84, 0.001);
    edgeBevelR.rotation.z = 0.4;
    bladeGroup.add(edgeBevelR);

    // Ponta central pontiaguda da pá
    const tipPoint = new T.Mesh(new T.BoxGeometry(0.032, 0.032, 0.005), matSteelEdge);
    tipPoint.position.set(0, 0.865, 0.001);
    tipPoint.rotation.z = Math.PI / 4;
    bladeGroup.add(tipPoint);

    group.add(bladeGroup);

    group.position.copy(this.shovelBasePos);
    group.rotation.copy(this.shovelBaseRot);
    return group;
  }

  /**
   * Constrói a Bomba Naval em 3D: esfera de ferro fundido, gargalo de pólvora e estopim com faísca incandescente
   */
  private buildBombMesh(): { group: THREE.Group; light: THREE.PointLight; spark: THREE.Mesh } {
    const group = new T.Group();

    const matIron = new T.MeshStandardMaterial({
      color: 0x222429,
      roughness: 0.65,
      metalness: 0.55,
      flatShading: true
    });
    const matRope = new T.MeshStandardMaterial({
      color: 0xb59b6b,
      roughness: 0.95,
      metalness: 0,
      flatShading: true
    });
    const matSpark = new T.MeshBasicMaterial({
      color: 0xffaa00
    });

    // Corpo esférico de ferro fundido
    const sphere = new T.Mesh(new T.SphereGeometry(0.072, 14, 12), matIron);
    group.add(sphere);

    // Cintas metálicas decorativas em relevo
    const rim = new T.Mesh(new T.TorusGeometry(0.073, 0.004, 6, 20), matIron);
    group.add(rim);

    // Gargalo metálico do pavio
    const neck = new T.Mesh(new T.CylinderGeometry(0.016, 0.022, 0.03, 10), matIron);
    neck.position.set(0, 0.075, 0);
    group.add(neck);

    // Pavio trançado curvado
    const fuse = new T.Mesh(new T.CylinderGeometry(0.005, 0.006, 0.055, 6), matRope);
    fuse.position.set(0.012, 0.10, 0.008);
    fuse.rotation.z = -0.35;
    fuse.rotation.x = 0.2;
    group.add(fuse);

    // Ponta de faísca incandescente
    const spark = new T.Mesh(new T.SphereGeometry(0.012, 8, 8), matSpark);
    spark.position.set(0.026, 0.125, 0.016);
    group.add(spark);

    // Luz pontual laranja que pulsa e ilumina o ambiente ao redor do pavio
    const light = new T.PointLight(0xff6600, 1.4, 2.2);
    light.position.copy(spark.position);
    group.add(light);

    group.position.copy(this.bombBasePos);
    group.rotation.copy(this.bombBaseRot);

    return { group, light, spark };
  }

  /**
   * Atualiza visibilidade dos modelos na visão do jogador
   */
  public updateToolVisibility(): void {
    const isShovel = this.currentTool === 'shovel';
    const isBomb = this.currentTool === 'bomb';

    this.shovelGroup.visible = isShovel;
    this.pickaxeGroup.visible = this.currentTool === 'pickaxe';
    this.bombGroup.visible = isBomb;

    // Sincroniza modo do relevo
    if (this.currentTool === 'pickaxe') {
      archipelagoTerrain.toolMode = 'dig';
    } else if (isShovel) {
      archipelagoTerrain.toolMode = this.shovelMode;
    } else if (isBomb) {
      archipelagoTerrain.toolMode = 'boom';
    } else {
      archipelagoTerrain.toolMode = 'none';
    }
  }

  /**
   * Equipa ferramenta específica
   */
  public equipTool(tool: ToolKind, shovelSubMode?: 'dig' | 'fill'): void {
    this.currentTool = tool;
    this.toolHeld = false;
    const fishing = typeof window !== 'undefined' ? (window as unknown as { fishingSystem?: { equipped: boolean; unequip(): void } }).fishingSystem : undefined;
    if (tool !== 'none' && fishing?.equipped) fishing.unequip();
    if (shovelSubMode) {
      this.shovelMode = shovelSubMode;
    }
    this.updateToolVisibility();
  }

  /** Onde a ferramenta vai agir (atualizada todo quadro com a ferramenta na mão). */
  public aim: ToolAim = { visible: false, ok: false, rock: false, reason: '', x: 0, y: 0, z: 0 };
  /** Pás de terra carregadas: cavar enche, aterrar gasta. */
  public dirt = 0;
  /** Botão de ação seguro: repete o golpe (pá) ou o arremesso (bomba). */
  public toolHeld = false;
  private aimRing: THREE.Mesh | null = null;
  private arcLine: THREE.Line | null = null;
  private arcPos = new Float32Array(90 * 3);
  private lastWarn = 0;

  /** Olhos e direção da mira (o centro da tela). */
  private eye(): void {
    cam.updateMatrixWorld(true);
    cam.getWorldPosition(_o);
    cam.getWorldDirection(_d);
  }

  /** Dá para usar ferramentas agora: em primeira pessoa, no convés ou em terra (não nadando nem mergulhando). */
  private handsFree(): string {
    if (!cameraState.fpv) return 'Entre em primeira pessoa (V) para usar ferramentas';
    if (playerState.m === 'climb') return 'Solte a escada primeiro';
    if (playerState.m === 'swim' && (playerState.dive || (playerState.wet && !playerState.onLand))) return 'Saia da água para usar ferramentas';
    return '';
  }

  /** Recalcula a mira da ferramenta equipada. */
  public updateAim(): ToolAim {
    const a = this.aim;
    a.visible = false;
    a.ok = false;
    a.rock = false;
    a.reason = '';
    if (this.currentTool === 'none') return a;
    const busy = this.handsFree();
    this.eye();
    if (this.currentTool === 'shovel' || this.currentTool === 'pickaxe') {
      const pick = this.currentTool === 'pickaxe';
      const hit = marchAim(_o.x, _o.y, _o.z, _d.x, _d.y, _d.z, pick ? PICKAXE.REACH : SHOVEL.REACH, groundOrRoof);
      if (busy) {
        a.reason = busy;
        return a;
      }
      if (!hit) {
        a.reason = 'Mire no chão perto de você';
        return a;
      }
      a.visible = true;
      a.x = hit.x;
      a.y = hit.y;
      a.z = hit.z;
      const soil = archipelagoTerrain.soilAt(hit.x, hit.z);
      a.rock = soil === 'rock';
      if (hit.y > archipelagoTerrain.getHeight(hit.x, hit.z) + 0.05 || WORLD_COLLIDERS.nearAny(hit.x, hit.z, SHOVEL.RADIUS + 0.2)) {
        a.reason = 'Construção aqui: não dá para cavar';
      } else if (soil === 'lava') {
        a.reason = 'Lava! Não dá para mexer aqui';
      } else if (!pick && a.rock) {
        a.reason = 'Pedra: a pá não entra, use a picareta';
      } else if (pick && this.dirt >= SHOVEL.DIRT_CAP - 0.05) {
        a.reason = 'Carga cheia: aterre com a pá em algum lugar';
      } else if (hit.y < -0.6) {
        a.reason = 'Fundo demais: não dá para cavar embaixo d\'água';
      } else if (pick) {
        a.ok = true;
      } else if (this.shovelMode === 'fill' && this.dirt < 0.05) {
        a.reason = 'Sem terra: cave primeiro';
      } else if (this.shovelMode === 'dig' && this.dirt >= SHOVEL.DIRT_CAP - 0.05) {
        a.reason = 'Carga cheia: aterre em algum lugar';
      } else {
        a.ok = true;
      }
      return a;
    }
    // Bomba: arco do arremesso até o impacto
    if (busy) {
      a.reason = busy;
      return a;
    }
    const v = bombVelocity(_d.x, _d.y, _d.z);
    const p = this.bombSpawn();
    const hit = bombArc(p.x, p.y, p.z, v.x, v.y, v.z, groundOrRoof, this.arcPos);
    a.visible = true;
    a.ok = true;
    a.x = hit.x;
    a.y = hit.y;
    a.z = hit.z;
    if (this.arcLine) {
      (this.arcLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      this.arcLine.geometry.setDrawRange(0, hit.n);
    }
    return a;
  }

  /** Ponto de onde a bomba sai (a mão, à frente dos olhos). */
  private bombSpawn(): THREE.Vector3 {
    return new THREE.Vector3().copy(_o).addScaledVector(_d, 0.7).add(new THREE.Vector3(0, -0.1, 0));
  }

  private warn(msg: string): void {
    const now = performance.now();
    if (now - this.lastWarn < 1200) return;
    this.lastWarn = now;
    window.dispatchEvent(new CustomEvent('spots-order-toast', { detail: '⚠️ ' + msg }));
  }

  /** Usa a ferramenta equipada na mira (clique, toque no botão de ação ou segurando). */
  public useTool(): boolean {
    if (this.currentTool === 'shovel') return this.triggerShovelAction();
    if (this.currentTool === 'pickaxe') return this.triggerPickaxeAction();
    if (this.currentTool === 'bomb') return this.throwBomb();
    return false;
  }

  /** Um golpe de picareta na mira: quebra pedra (ou rompe a terra, rendendo menos); o cascalho vai para a carga. */
  public triggerPickaxeAction(): boolean {
    if (this.currentTool !== 'pickaxe' || this.pickSwingTimer > 0) return false;
    const a = this.updateAim();
    if (!a.ok) {
      this.warn(a.reason);
      return false;
    }
    this.pickSwingTimer = PICKAXE.SWING;
    const moved = archipelagoTerrain.shovelAt(a.x, a.y, a.z, 'dig', a.rock ? PICKAXE.DEPTH : PICKAXE.SOIL_DEPTH, PICKAXE.RADIUS, a.rock);
    this.dirt = Math.min(SHOVEL.DIRT_CAP, this.dirt + moved * (a.rock ? 1 : 0.5));
    if (moved === 0) this.warn('Buraco no limite: não dá para quebrar mais fundo');
    return moved > 0;
  }

  /** Um golpe de pá na mira: cava (enche a carga de terra) ou aterra (gasta). */
  public triggerShovelAction(): boolean {
    if (this.currentTool !== 'shovel' || this.shovelSwingTimer > 0) return false;
    const a = this.updateAim();
    if (!a.ok) {
      this.warn(a.reason);
      return false;
    }
    this.shovelSwingTimer = this.shovelSwingDuration;
    const mode = this.shovelMode;
    const moved = archipelagoTerrain.shovelAt(a.x, a.y, a.z, mode);
    this.dirt = Math.max(0, Math.min(SHOVEL.DIRT_CAP, this.dirt + (mode === 'dig' ? moved : -moved)));
    if (moved === 0) this.warn(mode === 'dig' ? 'Buraco no limite: não dá para cavar mais fundo' : 'Monte no limite: não dá para aterrar mais alto');
    return moved > 0;
  }

  /**
   * Pré-compilação de shaders (`ocean/shaderWarmup.ts`): cria já a mira (anel e arco, que nasceriam no primeiro uso
   * de ferramenta) e devolve uma bomba de amostra, sem a luz do pavio (as luzes pontuais da cena são fixas).
   */
  public warmupSamples(): THREE.Object3D[] {
    this.ensureAimFx();
    const { group, light } = this.buildBombMesh();
    light.removeFromParent();
    return [group];
  }

  /** Arremessa a bomba ao longo do arco da mira. */
  public throwBomb(): boolean {
    if (this.currentTool !== 'bomb' || this.bombThrowCooldown > 0) return false;
    const busy = this.handsFree();
    if (busy) {
      this.warn(busy);
      return false;
    }
    this.bombThrowCooldown = BOMB.COOLDOWN;
    this.eye();
    const { group: bombMesh, light: bombLight } = this.buildBombMesh();
    const spawnPos = this.bombSpawn();
    bombMesh.position.copy(spawnPos);
    this.thrownBombsGroup.add(bombMesh);
    const v = bombVelocity(_d.x, _d.y, _d.z);
    this.thrownBombs.push({
      mesh: bombMesh,
      light: bombLight,
      pos: spawnPos,
      vel: new THREE.Vector3(v.x, v.y, v.z),
      rotVel: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
      radius: BOMB.RADIUS,
      life: 6.0
    });
    Audio.play('cast_whistle');
    return true;
  }

  /** Anel no chão (onde a pá ou a bomba vai agir) e o arco do arremesso. */
  private ensureAimFx(): void {
    if (this.aimRing) return;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, fog: false })
    );
    ring.renderOrder = 10;
    ring.visible = false;
    ring.name = 'tool_aim_ring';
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.arcPos, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    line.frustumCulled = false;
    line.visible = false;
    line.name = 'tool_aim_arc';
    this.aimRing = ring;
    this.arcLine = line;
    this.thrownBombsGroup.add(ring, line);
  }

  /** Mira de todo quadro: posição e cor do anel, arco da bomba e o golpe repetido do botão seguro. */
  private updateAimFx(): void {
    if (this.currentTool === 'none') {
      if (this.aimRing) this.aimRing.visible = false;
      if (this.arcLine) this.arcLine.visible = false;
      this.toolHeld = false;
      return;
    }
    this.ensureAimFx();
    const a = this.updateAim();
    const ring = this.aimRing!;
    ring.visible = a.visible;
    if (a.visible) {
      const r = this.currentTool === 'bomb' ? BOMB.RADIUS : this.currentTool === 'pickaxe' ? PICKAXE.RADIUS * 0.85 : SHOVEL.RADIUS * 0.85;
      ring.position.set(a.x, a.y + 0.06, a.z);
      ring.scale.setScalar(r);
      const hex = !a.ok ? 0xff5a48
        : this.currentTool === 'bomb' ? 0xffa640
        : this.currentTool === 'pickaxe' ? (a.rock ? 0xe6ebf2 : 0x7dff9a)
        : this.shovelMode === 'fill' ? 0x9ad7ff : 0x7dff9a;
      (ring.material as THREE.MeshBasicMaterial).color.setHex(hex);
    }
    this.arcLine!.visible = this.currentTool === 'bomb' && a.visible;
    if (this.toolHeld) this.useTool();
  }

  /** Rebase do quadro local: as bombas em voo andam com o mundo (a mira é refeita todo quadro). */
  public rebase(dx: number, dz: number): void {
    for (const b of this.thrownBombs) {
      b.pos.x -= dx; b.pos.z -= dz;
      b.mesh.position.x -= dx; b.mesh.position.z -= dz;
    }
  }

  /**
   * Atualiza animações dos modelos e física de bombas arremessadas no loop
   */
  public update(dt: number, scene?: THREE.Scene): void {
    this.idleTime += dt;
    this.updateAimFx();

    // 1. Atualiza luz do pavio pulsante da bomba na mão
    if (this.bombGroup.visible) {
      const pulse = 1.0 + Math.sin(this.idleTime * 28) * 0.35 + Math.random() * 0.2;
      this.bombFuseLight.intensity = 1.4 * pulse;
      this.bombFuseSpark.scale.setScalar(0.9 + pulse * 0.3);
    }

    // 2. Animação de golpe da pá (Swing)
    if (this.shovelSwingTimer > 0) {
      this.shovelSwingTimer = Math.max(0, this.shovelSwingTimer - dt);
      const progress = 1 - (this.shovelSwingTimer / this.shovelSwingDuration); // 0 -> 1

      // Curva de escavação: recuo rápido e golpe afundando a lâmina no solo
      let swingAngle = 0;
      let reach = 0;
      if (progress < 0.38) {
        const t = progress / 0.38;
        swingAngle = -t * 0.40; // recua para trás e levanta ligeiramente
        reach = t * 0.06;
      } else {
        const t = (progress - 0.38) / 0.62;
        swingAngle = -0.40 + t * 0.75; // penetra para a frente e para baixo
        reach = 0.06 - t * 0.16;
      }

      this.shovelGroup.position.set(
        this.shovelBasePos.x + reach * 0.3,
        this.shovelBasePos.y - Math.sin(progress * Math.PI) * 0.10,
        this.shovelBasePos.z - reach
      );
      this.shovelGroup.rotation.set(
        this.shovelBaseRot.x + swingAngle,
        this.shovelBaseRot.y - swingAngle * 0.22,
        this.shovelBaseRot.z + swingAngle * 0.15
      );
    } else {
      // Movimento suave de respiração (Idle breathing)
      const sway = Math.sin(this.idleTime * 2.2) * 0.006;
      this.shovelGroup.position.set(
        this.shovelBasePos.x,
        this.shovelBasePos.y + sway,
        this.shovelBasePos.z
      );
      this.shovelGroup.rotation.copy(this.shovelBaseRot);
    }

    // Golpe da picareta: ergue por cima do ombro e desce num arco até o chão
    if (this.pickSwingTimer > 0) {
      this.pickSwingTimer = Math.max(0, this.pickSwingTimer - dt);
      const k = 1 - this.pickSwingTimer / PICKAXE.SWING;
      const lift = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55;
      const chop = k < 0.45 ? 0 : Math.sin(((k - 0.45) / 0.55) * Math.PI);
      this.pickaxeGroup.position.set(this.pickBasePos.x - 0.04 * lift, this.pickBasePos.y + 0.16 * lift - 0.06 * chop, this.pickBasePos.z + 0.06 * lift - 0.1 * chop);
      this.pickaxeGroup.rotation.set(this.pickBaseRot.x + 1.1 * lift - 0.9 * chop, this.pickBaseRot.y, this.pickBaseRot.z + 0.15 * lift);
    } else {
      const sway = Math.sin(this.idleTime * 2.2) * 0.006;
      this.pickaxeGroup.position.set(this.pickBasePos.x, this.pickBasePos.y + sway, this.pickBasePos.z);
      this.pickaxeGroup.rotation.copy(this.pickBaseRot);
    }

    // 3. Cooldown de arremesso da bomba
    if (this.bombThrowCooldown > 0) {
      this.bombThrowCooldown = Math.max(0, this.bombThrowCooldown - dt);
      // Oculta a bomba enquanto a nova é retirada da algibeira
      this.bombGroup.scale.setScalar(this.bombThrowCooldown > 0.15 ? 0.01 : (1 - this.bombThrowCooldown / 0.15));
    } else {
      const bob = Math.sin(this.idleTime * 2.5) * 0.006;
      this.bombGroup.position.set(this.bombBasePos.x, this.bombBasePos.y + bob, this.bombBasePos.z);
      this.bombGroup.scale.setScalar(1.0);
    }

    // 4. Física balística das bombas arremessadas
    for (let i = this.thrownBombs.length - 1; i >= 0; i--) {
      const b = this.thrownBombs[i];
      b.life -= dt;
      b.vel.y -= BOMB.GRAVITY * dt;
      b.pos.addScaledVector(b.vel, dt);

      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += b.rotVel.x * dt;
      b.mesh.rotation.y += b.rotVel.y * dt;
      b.mesh.rotation.z += b.rotVel.z * dt;

      // Pavio brilhando na trajetória
      b.light.intensity = 1.5 + Math.random() * 0.8;

      const groundH = archipelagoTerrain.getHeight(b.pos.x, b.pos.z);
      const roof = groundOrRoof(b.pos.x, b.pos.z);
      const impactY = Math.max(0, roof);

      // Detonação ao tocar o chão, um telhado ou a superfície do mar
      if (b.pos.y <= impactY + 0.15 || b.life <= 0) {
        this.thrownBombsGroup.remove(b.mesh);
        b.mesh.traverse((o: any) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) o.material.forEach((m: any) => m.dispose());
            else o.material.dispose();
          }
        });
        this.thrownBombs.splice(i, 1);

        if (groundH < -BOMB.WATER_DEPTH && roof <= groundH + 0.05) {
          // Água funda: estouro e espirro, sem cratera no leito
          archipelagoTerrain.splashBoom(b.pos.x, b.pos.z);
          spawnSplash(b.pos.x, b.pos.z, 30, 2.2);
        } else if (roof > groundH + 0.05 || WORLD_COLLIDERS.nearAny(b.pos.x, b.pos.z, b.radius)) {
          // Em cima ou junto de uma construção: estoura sem abrir cratera (casas e píeres não ficam no ar)
          archipelagoTerrain.blastOnly(b.pos.x, impactY, b.pos.z, b.radius);
        } else {
          archipelagoTerrain.explodeAt(b.pos.x, impactY, b.pos.z, b.radius);
        }
      }
    }
  }

  // Métodos de Lanterna e Luneta
  public toggleLanternPower(): void {
    this.lanternOn = !this.lanternOn;
    this.updateLantern();
  }

  public setLanternMode(mode: 'hand' | 'belt'): void {
    this.lanternMode = mode;
    this.updateLantern();
  }

  private updateLantern(): void {
    if (!this.lanternLight) return;
    if (this.lanternOn) {
      this.lanternLight.intensity = this.lanternMode === 'hand' ? 4.5 : 2.5;
      this.lanternLight.distance = this.lanternMode === 'hand' ? 40 : 20;
      this.lanternLight.position.set(
        this.lanternMode === 'hand' ? -0.3 : 0.2,
        this.lanternMode === 'hand' ? -0.15 : -0.6,
        this.lanternMode === 'hand' ? -0.4 : -0.1
      );
    } else {
      this.lanternLight.intensity = 0;
    }
  }

  public isSpyglassActive(): boolean {
    return this.spyglassActive;
  }

  public toggleSpyglass(): void {
    this.spyglassActive = !this.spyglassActive;
    cam.fov = this.spyglassActive ? this.zoomFov : this.defaultFov;
    cam.updateProjectionMatrix();
  }

  public dispose(): void {
    if (typeof window !== 'undefined') window.removeEventListener('rod-equipped', this.onRodEquipped);
    if (this.aimRing) {
      this.thrownBombsGroup.remove(this.aimRing, this.arcLine!);
      disposeObject3D(this.aimRing);
      disposeObject3D(this.arcLine!);
      this.aimRing = null;
      this.arcLine = null;
    }
    for (const b of this.thrownBombs) {
      this.thrownBombsGroup.remove(b.mesh);
    }
    this.thrownBombs = [];

    // Itens pendurados na câmera global: sem isso, uma nova instância empilharia outra lanterna, pá e bomba.
    cam.remove(this.shovelGroup, this.pickaxeGroup, this.bombGroup);
    disposeObject3D(this.shovelGroup);
    disposeObject3D(this.pickaxeGroup);
    disposeObject3D(this.bombGroup);
    if (this.lanternLight) {
      cam.remove(this.lanternLight);
      this.lanternLight.dispose();
      this.lanternLight = null;
    }
    if (this.spyglassActive) {
      this.spyglassActive = false;
      cam.fov = this.defaultFov;
      cam.updateProjectionMatrix();
    }
  }
}

/** Instância atual (ligação viva do ES; troca depois de `recreatePlayerEquipment()`). */
export let playerEquipment = new PlayerEquipmentManager();
onRebase((dx, dz) => playerEquipment.rebase(dx, dz));

/** Descarta a instância atual (tirando seus itens da câmera) e cria uma nova. */
export function recreatePlayerEquipment(): PlayerEquipmentManager {
  playerEquipment.dispose();
  playerEquipment = new PlayerEquipmentManager();
  return playerEquipment;
}
