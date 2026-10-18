import * as THREE from 'three';

const T = THREE;

interface TerrainParticle {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}

/** Partículas de terra, onda de choque e tremor de câmera das deformações do terreno. */
export class TerrainEffects {
  public group = new T.Group();
  public cameraShake = 0;

  private particleGroup = new T.Group();
  private particles: TerrainParticle[] = [];
  private shockwaveMesh: THREE.Mesh;
  private shockwaveTime = 0;
  private shockwaveRadius = 1;

  private matSand = new T.MeshLambertMaterial({ color: 0xbfa86a });
  private matRock = new T.MeshLambertMaterial({ color: 0x656a72 });
  private matDirt = new T.MeshLambertMaterial({ color: 0x7b5031 });
  private matDark = new T.MeshLambertMaterial({ color: 0x2e2724 });
  private matFoam = new T.MeshLambertMaterial({ color: 0xeaf6f8 });
  private tetraGeo = new T.TetrahedronGeometry(0.6);

  constructor() {
    this.shockwaveMesh = new T.Mesh(
      new T.IcosahedronGeometry(1, 1),
      new T.MeshBasicMaterial({ color: 0xffa640, transparent: true, opacity: 0.9 })
    );
    this.shockwaveMesh.visible = false;
    this.group.add(this.particleGroup);
    this.group.add(this.shockwaveMesh);
  }

  public get particleCount(): number {
    return this.particles.length;
  }

  /** Material da terra solta conforme a altura base do local (areia, terra ou rocha). */
  private dirtMaterial(baseHeight: number): THREE.MeshLambertMaterial {
    if (baseHeight < 2.5) return this.matSand;
    if (baseHeight > 14) return this.matRock;
    return this.matDirt;
  }

  /** `size`: escala dos torrões (1 = pedaços de explosão; ~0,15 = terra de uma pá). */
  private spawn(x: number, y: number, z: number, count: number, speed: number, material: THREE.MeshLambertMaterial, size = 1): void {
    for (let k = 0; k < count; k++) {
      const pMesh = new T.Mesh(this.tetraGeo, material);
      pMesh.position.set(x, y + 0.5 * size, z);
      pMesh.scale.setScalar((0.6 + Math.random() * 1.3) * size);
      const vel = new T.Vector3(
        (Math.random() - 0.5) * speed,
        (0.5 + Math.random()) * speed * 0.8,
        (Math.random() - 0.5) * speed
      );
      this.particleGroup.add(pMesh);
      this.particles.push({ mesh: pMesh, v: vel, life: 1.5 });
    }
  }

  public emitDirt(x: number, y: number, z: number, count: number, speed: number, baseHeight: number, size = 1): void {
    this.spawn(x, y, z, count, speed, this.dirtMaterial(baseHeight), size);
  }

  /** Lascas de pedra (golpe de picareta). */
  public emitChips(x: number, y: number, z: number, count: number, speed: number, size: number): void {
    this.spawn(x, y, z, count, speed, this.matRock, size);
  }

  /** Estouro na água funda: coluna de espuma e onda de choque, sem terra. */
  public waterBlast(x: number, z: number): void {
    this.spawn(x, 0, z, 22, 9, this.matFoam, 0.45);
    this.shockwaveMesh.position.set(x, 0.4, z);
    this.shockwaveRadius = 2;
    this.shockwaveTime = 0.45;
    this.shockwaveMesh.visible = true;
    this.cameraShake = 0.6;
  }

  public explosion(x: number, y: number, z: number, radius: number, baseHeight: number): void {
    this.spawn(x, y, z, 26, 14, this.matDark);
    this.spawn(x, y, z, 14, 10, this.dirtMaterial(baseHeight));
    this.shockwaveMesh.position.set(x, y + 1, z);
    this.shockwaveRadius = radius;
    this.shockwaveTime = 0.45;
    this.shockwaveMesh.visible = true;
    this.cameraShake = 1.0;
  }

  public update(dt: number, groundHeight: (x: number, z: number) => number): void {
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);

    for (let k = this.particles.length - 1; k >= 0; k--) {
      const p = this.particles[k];
      p.v.y -= 26 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.z += dt * 4;
      p.life -= dt;

      const groundY = Math.max(0, groundHeight(p.mesh.position.x, p.mesh.position.z));
      if (p.life <= 0 || p.mesh.position.y < groundY - 0.3) {
        this.particleGroup.remove(p.mesh);
        this.particles.splice(k, 1);
      }
    }

    if (this.shockwaveTime > 0) {
      this.shockwaveTime -= dt;
      const k = 1 - Math.max(this.shockwaveTime, 0) / 0.45;
      this.shockwaveMesh.scale.setScalar(this.shockwaveRadius * (0.2 + 0.8 * k));
      const mat = this.shockwaveMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.9 * (1 - k);
      if (this.shockwaveTime <= 0) {
        this.shockwaveMesh.visible = false;
      }
    }
  }

  /** Rebase do quadro local: leva partículas e onda de choque junto. */
  public rebase(dx: number, dz: number): void {
    for (const p of this.particles) {
      p.mesh.position.x -= dx;
      p.mesh.position.z -= dz;
    }
    this.shockwaveMesh.position.x -= dx;
    this.shockwaveMesh.position.z -= dz;
  }

  public clear(): void {
    for (const p of this.particles) {
      this.particleGroup.remove(p.mesh);
    }
    this.particles = [];
    this.shockwaveMesh.visible = false;
  }

  public dispose(): void {
    this.clear();
    this.tetraGeo.dispose();
    this.matSand.dispose();
    this.matRock.dispose();
    this.matDirt.dispose();
    this.matDark.dispose();
    this.matFoam.dispose();
    this.shockwaveMesh.geometry.dispose();
    (this.shockwaveMesh.material as THREE.Material).dispose();
  }
}
