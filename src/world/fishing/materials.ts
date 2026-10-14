import * as THREE from 'three';

export const T = THREE;
export const PI = Math.PI;

// Materiais reutilizáveis para construção da vara e boia
export const M = (c: number, o: any = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.85, metalness: 0 }, o));
export const matHemp = M(0xc9b27c, { roughness: 1 });
export const matNode = M(0x4b2e18);
export const matLeather = M(0x4a2c1a);
export const matIron = M(0x2d2d31, { roughness: 0.6, metalness: 0.5 });
export const matBrass = M(0xc29a3e, { roughness: 0.4, metalness: 0.6 });
export const matBone = M(0xe4d6b0);
export const matRed = M(0x9c2a1f);
export const matCork = M(0xc79f66);

let sd = 7;
/** Reinicia a sequência pseudoaleatória determinística usada nos modelos. */
export function setSeed(n: number): void {
  sd = n;
}
export const rnd = (min?: number, max?: number) => {
  if (min !== undefined && max !== undefined) {
    return min + Math.random() * (max - min);
  }
  return (sd = (sd * 16807) % 2147483647) / 2147483647;
};

export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D | null = null) => {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  if (p) p.add(o);
  return o;
};
