import * as THREE from 'three';
import { SPC, createArticulatedFishMesh, disposeFish, swim, type ArticulatedFishMesh } from '../../world/fish';

/**
 * Pré-visualização 3D dos peixes do Bestiário. Usa renderizadores próprios (nunca o do jogo):
 *  - miniaturas: um renderizador temporário desenha cada espécie uma vez e guarda a imagem (custo zero depois);
 *  - visualizador: um único peixe nadando ao vivo, num canvas só, enquanto o detalhe está aberto.
 * Sem WebGL (ou em testes) as funções devolvem null e a interface cai nos ícones SVG.
 */

const thumbCache = new Map<string, string>();

function makeRenderer(canvas?: HTMLCanvasElement): THREE.WebGLRenderer | null {
  try {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    r.setClearColor(0x000000, 0);
    return r;
  } catch {
    return null;
  }
}

function makeScene(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdff1ff, 0x3a2a1c, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-2, 4, 3);
  scene.add(sun);
  return scene;
}

/** Câmera de perfil levemente elevada: o peixe fica de lado, mas a ondulação do corpo continua visível.
 *  A raia (asas largas) é vista quase de cima, senão a asa mais próxima tampa o corpo. */
function frameFish(camera: THREE.PerspectiveCamera, aspect: number, def: { id: string; L: number; H: number }): void {
  camera.fov = 28;
  camera.aspect = aspect;
  const wide = def.id === 'arraia';
  const halfW = def.L * 0.5 * 1.18;
  const halfH = wide ? def.L * 1.05 : Math.max(def.H * 0.7, def.L * 0.12) * 1.25;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const dist = Math.max(halfW / (tanV * aspect), halfH / tanV);
  const elev = THREE.MathUtils.degToRad(wide ? 74 : 18);
  camera.position.set(0, Math.sin(elev) * dist, Math.cos(elev) * dist);
  camera.lookAt(0, 0, 0);
  camera.near = 0.1;
  camera.far = dist * 4;
  camera.updateProjectionMatrix();
}

function placeFish(m: ArticulatedFishMesh): void {
  // Cabeça para a direita da tela (o modelo tem a cabeça em +x).
  m.group.rotation.set(0, 0, 0);
}

/** Miniaturas (data URL PNG) das espécies pedidas. Devolve só as que conseguiu gerar. */
export function getFishThumbnails(ids: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const missing = ids.filter((id) => !thumbCache.has(id));
  if (missing.length) {
    const renderer = makeRenderer();
    if (renderer) {
      const W = 320;
      const H = 200;
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      const camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 100);
      for (const id of missing) {
        const def = SPC.find((s) => s.id === id);
        if (!def) continue;
        const scene = makeScene();
        const fish = createArticulatedFishMesh(def);
        placeFish(fish);
        swim(fish.fishObj, 0.35, 1, 1.2);
        scene.add(fish.group);
        frameFish(camera, W / H, def);
        renderer.render(scene, camera);
        try {
          thumbCache.set(id, renderer.domElement.toDataURL('image/png'));
        } catch {
          // canvas indisponível: segue sem miniatura
        }
        disposeFish(fish.group);
      }
      renderer.dispose();
      renderer.forceContextLoss();
    }
  }
  for (const id of ids) {
    const url = thumbCache.get(id);
    if (url) out.set(id, url);
  }
  return out;
}

/** Peixe nadando ao vivo num canvas. Chame `dispose()` ao fechar o detalhe. */
export class FishViewer {
  private renderer: THREE.WebGLRenderer;
  private scene = makeScene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  private fish: ArticulatedFishMesh;
  private raf = 0;
  private last = 0;
  private t = 0;
  private resizeObs: ResizeObserver | null = null;

  static create(canvas: HTMLCanvasElement, speciesId: string): FishViewer | null {
    const renderer = makeRenderer(canvas);
    return renderer ? new FishViewer(renderer, canvas, speciesId) : null;
  }

  private constructor(renderer: THREE.WebGLRenderer, private canvas: HTMLCanvasElement, speciesId: string) {
    this.renderer = renderer;
    this.fish = createArticulatedFishMesh(speciesId);
    placeFish(this.fish);
    this.scene.add(this.fish.group);
    this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(canvas);
    }
    this.raf = requestAnimationFrame(this.frame);
  }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    frameFish(this.camera, w / h, this.fish.species);
  }

  private frame = (now: number): void => {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.t += dt;
    swim(this.fish.fishObj, this.t, 1, 1.5);
    // Leve sobe-e-desce, como quem boia na corrente.
    this.fish.group.position.y = Math.sin(this.t * 0.9) * this.fish.species.H * 0.12;
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    disposeFish(this.fish.group);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
