import type * as THREE from 'three';

export interface InteractionPoint {
  t: 'rot' | 'hoist' | 'anchor' | 'helm' | 'ladder' | 'lantern';
  rg?: any;
  k?: number;
  sail?: any;
  pos: THREE.Vector3;
  label: string;
  index?: number;
  s?: number;
}

export interface LanternItem {
  light: THREE.PointLight;
  mat: THREE.MeshStandardMaterial;
  on: boolean;
  index: number;
  pos: THREE.Vector3;
}

export interface SailObject {
  name: string;
  d: number;
  t: number;
  rg: any;
  rop: any[];
  hr: any;
  sq: number;
  ar: number;
  ps: number;
  pt: number;
  fl: number;
  tan?: number;
  tanTarget?: number;
  gl: { o: any; t: string; k: number }[];
  upd: (tt: number, wd: number, fs: number, tan?: number) => void;
}

export interface RigObject {
  name: string;
  z: number;
  piv: THREE.Group | null;
  a: number;
  t: number;
  lim: number;
  ri?: number;
}

export interface LadderObject {
  side: number;
  xRail: number;
  topY: number;
  botY: number;
  nR: number;
  zOffsets: number[];
  ropeSegs: { zz: number; segs: any[] }[];
  rungs: any[];
  LZ: number;
  swingX: number;
  swingZ: number;
  velX: number;
  velZ: number;
  waveX: number;
  waveZ: number;
  unroll: number;
  getPt: (t: number, zz: number) => THREE.Vector3;
  upd: (dt: number, tt: number, roll: number, pitch: number, svx: number, svz: number, wx: number, wz: number) => void;
}

// Navio pirata procedural estilizado low-poly
