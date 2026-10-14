import * as THREE from 'three';
import { cam } from '../core/renderer';
import { disposeObject3D } from '../core/disposeObject';
import { archipelagoTerrain } from '../world/archipelago';
import { Audio } from '../core/audio';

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

class PlayerEquipmentManager {
  // Lanterna e Luneta existentes
  public lanternOn = false;
  public lanternMode: 'hand' | 'belt' = 'hand';
  private spyglassActive = false;
  private lanternLight: THREE.PointLight | null = null;
  private defaultFov = 55;
  private zoomFov = 15;

  // Ferramentas de Relevo e Escavação
  public currentTool: 'none' | 'shovel' | 'bomb' = 'none';
  public shovelMode: 'dig' | 'fill' = 'dig';

  // Grupos 3D na câmera FPV
  public shovelGroup: THREE.Group;
  public bombGroup: THREE.Group;
  private bombFuseLight: THREE.PointLight;
  private bombFuseSpark: THREE.Mesh;

  // Bombas físicas arremessadas na cena mundial
  public thrownBombsGroup: THREE.Group = new THREE.Group();
  private thrownBombs: ThrownBomb[] = [];

  // Animações procedurais
  private shovelSwingTimer = 0;
  private shovelSwingDuration = 0.36;
  private bombThrowCooldown = 0;
  private idleTime = 0;

  // Transformações base
  private shovelBasePos = new THREE.Vector3(0.24, -0.24, -0.34);
  private shovelBaseRot = new THREE.Euler(1.30, -0.16 + Math.PI * 2, -0.28);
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

    // 3. Constrói modelo 3D detalhado da Bomba (Bomb)
    const { group, light, spark } = this.buildBombMesh();
    this.bombGroup = group;
    this.bombFuseLight = light;
    this.bombFuseSpark = spark;
    cam.add(this.bombGroup);

    // 4. Configura visibilidade inicial
    this.updateToolVisibility();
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
    this.bombGroup.visible = isBomb;

    // Sincroniza modo do relevo
    if (isShovel) {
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
  public equipTool(tool: 'none' | 'shovel' | 'bomb', shovelSubMode?: 'dig' | 'fill'): void {
    this.currentTool = tool;
    if (shovelSubMode) {
      this.shovelMode = shovelSubMode;
    }
    this.updateToolVisibility();
  }

  /**
   * Dispara o golpe de escavação com a pá (alcance estrito de 2 metros)
   */
  public triggerShovelAction(camera: THREE.PerspectiveCamera, rect?: DOMRect, pointerX?: number, pointerY?: number): boolean {
    console.log('triggerShovelAction called', { currentTool: this.currentTool, shovelSwingTimer: this.shovelSwingTimer });
    if (this.currentTool !== 'shovel' || this.shovelSwingTimer > 0) {
      console.log('triggerShovelAction aborted', { currentTool: this.currentTool, shovelSwingTimer: this.shovelSwingTimer });
      return false;
    }
    this.shovelSwingTimer = this.shovelSwingDuration;

    // Se estiver em modo de ponteiro livre ou FPV central
    if (pointerX !== undefined && pointerY !== undefined && rect) {
      archipelagoTerrain.actPointer(pointerX, pointerY, camera, rect);
    } else {
      archipelagoTerrain.actCenter(camera, 3.5);
    }
    return true;
  }

  /**
   * Arremessa bomba balística que detona ao atingir o relevo (raio 1.5m)
   */
  public throwBomb(camera: THREE.PerspectiveCamera, radius: number = archipelagoTerrain.bombRadius): boolean {
    if (this.currentTool !== 'bomb' || this.bombThrowCooldown > 0) return false;
    this.bombThrowCooldown = 0.45;

    // Constrói modelo voador da bomba
    const { group: bombMesh, light: bombLight } = this.buildBombMesh();

    // Posição inicial no mundo a partir da câmera
    const spawnPos = new THREE.Vector3();
    camera.getWorldPosition(spawnPos);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);

    // Desloca ligeiramente para a frente e para o lado da mão
    spawnPos.addScaledVector(forward, 0.7);
    spawnPos.y -= 0.1;

    bombMesh.position.copy(spawnPos);
    this.thrownBombsGroup.add(bombMesh);

    // Velocidade de arremesso parabólico
    const throwSpeed = 22;
    const vel = forward.clone().multiplyScalar(throwSpeed);
    vel.y += 4.5; // Arco parabólico

    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 12,
      (Math.random() - 0.5) * 12
    );

    this.thrownBombs.push({
      mesh: bombMesh,
      light: bombLight,
      pos: spawnPos,
      vel,
      rotVel,
      radius,
      life: 5.0
    });

    Audio.play('cast_whistle');
    return true;
  }

  /**
   * Atualiza animações dos modelos e física de bombas arremessadas no loop
   */
  public update(dt: number, scene?: THREE.Scene): void {
    this.idleTime += dt;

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
      b.vel.y -= 22 * dt; // gravidade
      b.pos.addScaledVector(b.vel, dt);

      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += b.rotVel.x * dt;
      b.mesh.rotation.y += b.rotVel.y * dt;
      b.mesh.rotation.z += b.rotVel.z * dt;

      // Pavio brilhando na trajetória
      b.light.intensity = 1.5 + Math.random() * 0.8;

      const groundH = archipelagoTerrain.getHeight(b.pos.x, b.pos.z);
      const impactY = Math.max(0, groundH);

      // Detonação por colisão no solo ou na superfície do mar (raio 1.5m)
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

        // Dispara a detonação no relevo com raio estrito de 1.5 metros
        archipelagoTerrain.boom(b.pos.x, impactY, b.pos.z, b.radius);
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
    for (const b of this.thrownBombs) {
      this.thrownBombsGroup.remove(b.mesh);
    }
    this.thrownBombs = [];

    // Itens pendurados na câmera global: sem isso, uma nova instância empilharia outra lanterna, pá e bomba.
    cam.remove(this.shovelGroup, this.bombGroup);
    disposeObject3D(this.shovelGroup);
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

/** Descarta a instância atual (tirando seus itens da câmera) e cria uma nova. */
export function recreatePlayerEquipment(): PlayerEquipmentManager {
  playerEquipment.dispose();
  playerEquipment = new PlayerEquipmentManager();
  return playerEquipment;
}
