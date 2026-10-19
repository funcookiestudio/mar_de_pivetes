import * as THREE from 'three';

interface FlareElement {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  offsetT: number; // 0.0 = no sol, 1.0 = no centro da tela, >1.0 = lado oposto
  baseScale: number;
  baseOpacity: number;
}

/**
 * Sistema de Lens Flare procedural estilizado e leve
 * com oclusão via Raycast (detecta quando navio ou ilhas bloqueiam o sol).
 */
/** Intervalo (s) entre os testes de oclusão do sol. */
export const OCCLUSION_EVERY = 0.1;

export class ProceduralLensFlare {
  public group: THREE.Group;
  private elements: FlareElement[] = [];
  private textures: THREE.Texture[] = [];
  private raycaster = new THREE.Raycaster();
  private visibility = 0.0;
  private planeGeo: THREE.PlaneGeometry;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'procedural_lens_flare';
    this.planeGeo = new THREE.PlaneGeometry(1, 1);

    this.createProceduralTexturesAndElements();
  }

  private createTexture(drawFn: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.Texture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      drawFn(ctx, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    this.textures.push(texture);
    return texture;
  }

  private createProceduralTexturesAndElements(): void {
    // 1. Glow Central Suave (Sol)
    const glowTex = this.createTexture((ctx, size) => {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.2, 'rgba(255, 230, 160, 0.85)');
      grad.addColorStop(0.55, 'rgba(255, 170, 70, 0.35)');
      grad.addColorStop(1, 'rgba(255, 120, 20, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    });

    // 2. Anel de Difração Suave
    const ringTex = this.createTexture((ctx, size) => {
      const half = size / 2;
      ctx.beginPath();
      ctx.arc(half, half, half * 0.72, 0, Math.PI * 2);
      ctx.lineWidth = size * 0.12;
      ctx.strokeStyle = 'rgba(255, 220, 140, 0.45)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(half, half, half * 0.88, 0, Math.PI * 2);
      ctx.lineWidth = size * 0.04;
      ctx.strokeStyle = 'rgba(100, 225, 255, 0.35)';
      ctx.stroke();
    });

    // 3. Polígono / Hexágono Estilizado
    const hexTex = this.createTexture((ctx, size) => {
      const half = size / 2;
      const r = half * 0.88;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const x = half + Math.cos(a) * r;
        const y = half + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 240, 200, 0.65)';
      ctx.fill();
      ctx.lineWidth = size * 0.06;
      ctx.strokeStyle = 'rgba(255, 180, 80, 0.85)';
      ctx.stroke();
    });

    // 4. Disco Ciano / Frio
    const cyanDiskTex = this.createTexture((ctx, size) => {
      const half = size / 2;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, 'rgba(120, 235, 255, 0.7)');
      grad.addColorStop(0.7, 'rgba(60, 180, 255, 0.3)');
      grad.addColorStop(1, 'rgba(0, 140, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    });

    // Configuração dos flares ao longo do eixo óptico Sol-Centro (calibrados para sutileza e sem ofuscamento)
    const configs = [
      { tex: glowTex, offsetT: 0.0, scale: 0.75, opacity: 0.50, color: 0xffffff },
      { tex: ringTex, offsetT: 0.22, scale: 0.55, opacity: 0.28, color: 0xffe6a0 },
      { tex: hexTex, offsetT: 0.45, scale: 0.26, opacity: 0.30, color: 0xffb860 },
      { tex: cyanDiskTex, offsetT: 0.68, scale: 0.20, opacity: 0.25, color: 0x90e0ff },
      { tex: hexTex, offsetT: 0.95, scale: 0.15, opacity: 0.30, color: 0xffd080 },
      { tex: hexTex, offsetT: 1.25, scale: 0.28, opacity: 0.22, color: 0xff9040 },
      { tex: cyanDiskTex, offsetT: 1.55, scale: 0.38, opacity: 0.18, color: 0x60c0ff }
    ];

    configs.forEach((cfg) => {
      const mat = new THREE.MeshBasicMaterial({
        map: cfg.tex,
        color: cfg.color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.planeGeo, mat);
      mesh.renderOrder = 9999;
      mesh.frustumCulled = false;
      this.group.add(mesh);

      this.elements.push({
        mesh,
        material: mat,
        offsetT: cfg.offsetT,
        baseScale: cfg.scale,
        baseOpacity: cfg.opacity
      });
    });
  }

  /**
   * Atualiza posição e oclusão do Lens Flare a cada frame
   */
  /** Último resultado do teste de oclusão e há quanto tempo (s) foi feito. */
  private occluded = false;
  private occlusionAge = Infinity;

  public update(
    camera: THREE.PerspectiveCamera,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    occluders: THREE.Object3D[],
    dt: number
  ): void {
    // Se o sol estiver abaixo do horizonte, apaga o flare
    const sunElev = sunDir.y;
    if (sunElev < -0.04) {
      this.visibility = Math.max(0, this.visibility - dt * 6.0);
      if (this.visibility <= 0.001) {
        this.group.visible = false;
        return;
      }
    }

    // Calcula se o sol está no campo visual da câmera
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const sunDotCam = camDir.dot(sunDir);

    if (sunDotCam <= 0.05) {
      // Sol está atrás da câmera ou fora do campo frontal
      this.visibility = Math.max(0, this.visibility - dt * 8.0);
      if (this.visibility <= 0.001) {
        this.group.visible = false;
        return;
      }
    }

    // Posição mundial da câmera (suporta FPV onde a câmera é filha do navio)
    const camWorld = new THREE.Vector3();
    camera.getWorldPosition(camWorld);

    // Posição mundial do sol projetada na tela (espaço de projeção NDC)
    const sunWorld = camWorld.clone().addScaledVector(sunDir, 800);
    const screenPos = sunWorld.clone().project(camera);

    // Se estiver fora do frustum estendido da tela
    const distFromCenter = Math.hypot(screenPos.x, screenPos.y);
    if (screenPos.z > 1.0 || distFromCenter > 1.6) {
      this.visibility = Math.max(0, this.visibility - dt * 8.0);
      if (this.visibility <= 0.001) {
        this.group.visible = false;
        return;
      }
    }

    // 1. Teste de Oclusão (Raycast da câmera na direção do sol a partir das coordenadas mundiais). O raio atravessa o
    // navio inteiro e os pedaços de terreno (centenas de malhas), então roda a 10 Hz e guarda o resultado: a visibilidade
    // já suaviza a troca (lerp abaixo), e o sol não muda de lugar em 100 ms.
    this.occlusionAge += dt;
    if (this.occlusionAge >= OCCLUSION_EVERY && occluders.length > 0) {
      this.occlusionAge = 0;
      this.raycaster.set(camWorld, sunDir);
      this.raycaster.far = 450;
      this.occluded = this.raycaster.intersectObjects(occluders, true).length > 0;
    } else if (!occluders.length) this.occluded = false;
    const isOccluded = this.occluded;

    const targetVis = isOccluded ? 0.0 : 1.0;
    this.visibility = THREE.MathUtils.lerp(this.visibility, targetVis, Math.min(1.0, dt * 7.0));

    if (this.visibility <= 0.005) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;

    // Fator de desvanecimento na borda da tela e elevação do sol
    const edgeFade = THREE.MathUtils.smoothstep(1.5, 0.35, distFromCenter);
    const sunElevFade = THREE.MathUtils.smoothstep(-0.04, 0.16, sunElev);
    const totalIntensity = this.visibility * edgeFade * sunElevFade;

    // Dimensões do plano local da câmera em z = -1.0
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    const vH = 2.0 * tanHalf;
    const vW = vH * camera.aspect;

    const sunPlaneX = screenPos.x * (vW * 0.5);
    const sunPlaneY = screenPos.y * (vH * 0.5);

    // Posiciona e redimensiona cada elemento do flare ao longo do vetor óptico
    this.elements.forEach((elem) => {
      const t = elem.offsetT;
      const posX = sunPlaneX * (1.0 - t);
      const posY = sunPlaneY * (1.0 - t);

      elem.mesh.position.set(posX, posY, -1.0);

      // Elementos mais distantes do centro podem escalar levemente
      const flareScale = elem.baseScale * (0.85 + 0.3 * (1.0 - Math.min(1.0, distFromCenter)));
      elem.mesh.scale.set(flareScale, flareScale, 1.0);

      // Cor sutilmente modulada pela cor do sol
      elem.material.color.copy(sunColor).lerp(new THREE.Color(0xffffff), 0.35);
      elem.material.opacity = elem.baseOpacity * totalIntensity;
    });
  }

  public dispose(): void {
    this.planeGeo.dispose();
    this.elements.forEach((elem) => {
      elem.material.dispose();
    });
    this.textures.forEach((tex) => {
      tex.dispose();
    });
    this.elements = [];
    this.textures = [];
  }
}
