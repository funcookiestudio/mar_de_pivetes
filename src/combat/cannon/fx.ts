/**
 * fx.ts — Partículas visuais (faíscas de impacto e borrifos d'água/splash).
 * Reutiliza geometrias estáticas compartilhadas e calcula a altura da água no ponto (x, z).
 */

import * as THREE from 'three';
import { BallisticsEnv, DEFAULT_BALLISTICS_ENV } from './ballistics';

interface SparkParticle {
  m: THREE.Mesh;
  v: THREE.Vector3;
  t: number;
  life: number;
  gr: number;
  sz: number;
}

interface SplashEffect {
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  cone: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  p: THREE.Vector3;
  t: number;
  s: number;
}

export class FXSystem {
  private world: THREE.Scene;
  private env: BallisticsEnv;
  private sparks: SparkParticle[] = [];
  private splashes: SplashEffect[] = [];

  // Geometrias compartilhadas únicas para evitar vazamento de memória na GPU
  private readonly sparkBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly splashRingGeo = new THREE.RingGeometry(0.2, 0.35, 8);
  private readonly splashConeGeo = new THREE.ConeGeometry(0.35, 1, 6);
  private readonly sparkMatMap = new Map<number, THREE.MeshBasicMaterial>();

  constructor(world: THREE.Scene, env: BallisticsEnv = DEFAULT_BALLISTICS_ENV) {
    this.world = world;
    this.env = env;
  }

  public setEnv(env: BallisticsEnv): void { this.env = env; }
  public setWorld(world: THREE.Scene): void { this.world = world; }

  /** Mostra ou esconde as faíscas e os respingos vivos (chave "Efeitos" do painel de FPS). */
  public setVisible(v: boolean): void {
    for (const s of this.sparks) s.m.visible = v;
    for (const s of this.splashes) s.ring.visible = s.cone.visible = v;
  }

  /**
   * Amostras (fora da cena) da faísca e do respingo, com materiais iguais aos que nascem no tiro: a pré-compilação
   * de shaders (`ocean/shaderWarmup.ts`) compila e guarda os programas, que assim nunca são compilados no meio do jogo.
   */
  public warmupSamples(): THREE.Object3D[] {
    const ring = () => new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, side: THREE.DoubleSide });
    return [
      new THREE.Mesh(this.sparkBoxGeo, new THREE.MeshBasicMaterial({ color: 0xffffff })),
      new THREE.Mesh(this.splashRingGeo, ring()),
      new THREE.Mesh(this.splashConeGeo, ring()),
    ];
  }

  public static rv(k: number): THREE.Vector3 {
    return new THREE.Vector3((Math.random() - 0.5) * k, (Math.random() - 0.2) * k, (Math.random() - 0.5) * k);
  }

  public spark(p: THREE.Vector3, v: THREE.Vector3, col: number, sz: number, life: number, gr: number): void {
    let mat = this.sparkMatMap.get(col);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: col });
      this.sparkMatMap.set(col, mat);
    }
    const m = new THREE.Mesh(this.sparkBoxGeo, mat);
    m.position.copy(p);
    m.scale.setScalar(sz);
    this.world.add(m);
    this.sparks.push({ m, v: v.clone(), t: 0, life, gr, sz });
  }

  public splash(p: THREE.Vector3, s: number): void {
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, side: THREE.DoubleSide });
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(this.splashRingGeo, ringMat);
    const cone = new THREE.Mesh(this.splashConeGeo, coneMat);

    ring.rotation.x = -Math.PI / 2;
    const wy = this.env.water(p.x, p.z);
    ring.position.set(p.x, wy + 0.03, p.z);
    cone.position.set(p.x, wy + 0.5, p.z);

    this.world.add(ring);
    this.world.add(cone);
    this.splashes.push({ ring, cone, p: p.clone(), t: 0, s });
  }

  public update(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.t += dt;
      sp.v.y -= sp.gr * dt;
      sp.m.position.addScaledVector(sp.v, dt);
      sp.m.scale.setScalar(Math.max(0.001, sp.sz * (1 - sp.t / sp.life)));
      if (sp.t > sp.life) {
        this.world.remove(sp.m);
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sl = this.splashes[i];
      sl.t += dt;
      const opacity = Math.max(0, 1 - sl.t);
      const sy = (1 + sl.t * 3) * sl.s;
      const currentWaterY = this.env.water(sl.p.x, sl.p.z);

      sl.ring.scale.setScalar((1 + sl.t * 6) * sl.s);
      sl.ring.position.set(sl.p.x, currentWaterY + 0.03, sl.p.z);
      sl.ring.material.opacity = opacity;

      sl.cone.scale.set(sl.s, sy, sl.s);
      sl.cone.position.set(sl.p.x, currentWaterY + 0.5 * sy, sl.p.z);
      sl.cone.material.opacity = opacity * 0.8;

      if (sl.t > 1) {
        this.world.remove(sl.ring);
        this.world.remove(sl.cone);
        sl.ring.material.dispose();
        sl.cone.material.dispose();
        this.splashes.splice(i, 1);
      }
    }
  }

  /** Rebase do quadro local: faíscas e respingos vivos andam com o mundo. */
  public rebase(dx: number, dz: number): void {
    for (const s of this.sparks) { s.m.position.x -= dx; s.m.position.z -= dz; }
    for (const s of this.splashes) {
      s.p.x -= dx; s.p.z -= dz;
      s.ring.position.x -= dx; s.ring.position.z -= dz;
      s.cone.position.x -= dx; s.cone.position.z -= dz;
    }
  }

  public dispose(): void {
    this.sparks.forEach((sp) => this.world.remove(sp.m));
    this.sparks.length = 0;
    this.splashes.forEach((sl) => {
      this.world.remove(sl.ring);
      this.world.remove(sl.cone);
      sl.ring.material.dispose();
      sl.cone.material.dispose();
    });
    this.splashes.length = 0;
    this.sparkBoxGeo.dispose();
    this.splashRingGeo.dispose();
    this.splashConeGeo.dispose();
    this.sparkMatMap.forEach((m) => m.dispose());
    this.sparkMatMap.clear();
  }
}
