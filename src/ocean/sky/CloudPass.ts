import * as THREE from 'three';
import { cloudPassFragmentShader, cloudPassVertexShader } from '../shaders/skyShader';
import type { OceanUniforms } from '../types';

/** Fração da resolução da tela (em cada eixo) em que as nuvens são calculadas: 0,5 = um quarto dos pixels. */
export const CLOUD_SCALE = 0.5;
/** Escala em uso; o painel de FPS troca (0,25 / 0,5 / 1) para medir o custo das nuvens. Não é salva. */
export const cloudScale = { value: CLOUD_SCALE };

/**
 * Nuvens volumétricas em resolução reduzida: o ray march (o trecho mais caro do quadro) roda num alvo menor, antes do
 * desenho da cena, e o céu só amplia o resultado. As nuvens são macias, então a ampliação quase não aparece.
 */
export class CloudPass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;
  private readonly size = new THREE.Vector2();
  private readonly quad: THREE.Mesh;

  constructor(private readonly uniforms: OceanUniforms, private readonly skyMaterial: THREE.ShaderMaterial) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() } },
      vertexShader: cloudPassVertexShader,
      fragmentShader: cloudPassFragmentShader,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    Object.assign(skyMaterial.uniforms, {
      uCloudTex: { value: this.target.texture },
      uCloudLow: { value: 0 },
      uCloudInvRes: { value: new THREE.Vector2(1, 1) },
    });
  }

  /** Calcula as nuvens deste quadro (só com as nuvens ligadas) e avisa o céu. */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const on = this.uniforms.uClouds.value > 0.5;
    this.skyMaterial.uniforms.uCloudLow.value = on ? 1 : 0;
    if (!on) return;
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(1, Math.round(this.size.x * cloudScale.value));
    const h = Math.max(1, Math.round(this.size.y * cloudScale.value));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.skyMaterial.uniforms.uCloudInvRes.value.set(1 / this.size.x, 1 / this.size.y);
    this.material.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
    this.material.uniforms.uCamWorld.value.copy(camera.matrixWorld);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(prev);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
