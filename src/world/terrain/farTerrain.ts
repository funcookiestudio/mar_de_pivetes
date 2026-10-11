import * as THREE from 'three';
import { getTerrainSeedOffset } from '../archipelago';
import { createFarTerrainMaterial, FarTerrainUniforms } from './farTerrainMaterial';

export class FarTerrain {
  public group: THREE.Group = new THREE.Group();

  private geo1: THREE.PlaneGeometry;
  private mat1: THREE.MeshLambertMaterial;
  private uniforms1: FarTerrainUniforms;
  private mesh1: THREE.Mesh;

  private geo2: THREE.PlaneGeometry;
  private mat2: THREE.MeshLambertMaterial;
  private uniforms2: FarTerrainUniforms;
  private mesh2: THREE.Mesh;

  constructor() {
    // Nível 1: células de 4 m, meia-extensão 256 m (128x128 células)
    this.geo1 = new THREE.PlaneGeometry(512, 512, 128, 128);
    this.geo1.rotateX(-Math.PI / 2);
    this.geo1.deleteAttribute('normal');
    this.geo1.deleteAttribute('uv');

    const res1 = createFarTerrainMaterial(4.0, 100.0);
    this.mat1 = res1.material;
    this.uniforms1 = res1.uniforms;

    this.mesh1 = new THREE.Mesh(this.geo1, this.mat1);
    this.mesh1.frustumCulled = false;

    // Nível 2: células de 8 m, meia-extensão 448 m (112x112 células)
    this.geo2 = new THREE.PlaneGeometry(896, 896, 112, 112);
    this.geo2.rotateX(-Math.PI / 2);
    this.geo2.deleteAttribute('normal');
    this.geo2.deleteAttribute('uv');

    const res2 = createFarTerrainMaterial(8.0, 250.0);
    this.mat2 = res2.material;
    this.uniforms2 = res2.uniforms;

    this.mesh2 = new THREE.Mesh(this.geo2, this.mat2);
    this.mesh2.frustumCulled = false;

    this.group.name = 'FarTerrainGroup';
    this.group.add(this.mesh1);
    this.group.add(this.mesh2);
  }

  public get materials(): THREE.Material[] {
    return [this.mat1, this.mat2];
  }

  public update(focusX: number, focusZ: number): void {
    const seed = getTerrainSeedOffset();

    // Atualiza uniforms
    this.uniforms1.uSeed.value.set(seed.x, seed.z);
    this.uniforms1.uFocus.value.set(focusX, focusZ);

    this.uniforms2.uSeed.value.set(seed.x, seed.z);
    this.uniforms2.uFocus.value.set(focusX, focusZ);

    // Posicionamento com snap à grade do mundo para evitar "nadar" (grade fixa)
    this.mesh1.position.x = Math.round(focusX / 4.0) * 4.0;
    this.mesh1.position.z = Math.round(focusZ / 4.0) * 4.0;

    this.mesh2.position.x = Math.round(focusX / 8.0) * 8.0;
    this.mesh2.position.z = Math.round(focusZ / 8.0) * 8.0;
  }

  public dispose(): void {
    this.geo1.dispose();
    this.mat1.dispose();
    this.geo2.dispose();
    this.mat2.dispose();
    this.group.clear();
  }
}
