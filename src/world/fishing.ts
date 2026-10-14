import * as THREE from 'three';
import { clamp, wrapA } from '../core/math';
import { cam, worldScene } from '../core/renderer';
import { windState, shipState, cameraState, GAME } from '../core/state';
import { waveHeightAt, getWaveDisplacement } from './ocean';
import { spawnSplash, spawnRipple, spawnLineWake } from './weather';
import { SPC, buildFish, swim } from './fish';
import { Audio } from '../core/audio';

const T = THREE;
const PI = Math.PI;

export interface RodDef {
  n: string;
  N: number;
  L: number;
  b: number;
  w: number[];
  g: number;
  r: number;
  q: number;
  gm: number;
  f: number;
  bn: number;
  k: number;
  fl: number;
}

// ============================================================================
// AS 10 VARAS DE PESCA PROCEDURAIS
// ============================================================================
export const RODS: RodDef[] = [
  { n: 'Cana crua', N: 5, L: 0.36, b: 0.0165, w: [0xb59b5a, 0xa08a4c], g: 0, r: 0, q: 0, gm: 0, f: 4, bn: 0, k: 0, fl: 0 },
  { n: 'Vara de aveleira', N: 5, L: 0.34, b: 0.0185, w: [0x7b5a3a, 0x6b4c30], g: 1, r: 0, q: 0, gm: 0, f: 1, bn: 0, k: 0, fl: 0 },
  { n: 'Bambu das Índias', N: 6, L: 0.3, b: 0.0165, w: [0xc9b45e, 0xb89f4a], g: 1, r: 0, q: 2, gm: 0, f: 1, bn: 0, k: 0, fl: 0 },
  { n: 'Freixo emendado', N: 6, L: 0.3, b: 0.0175, w: [0x8a5a32, 0x9a6a3c], g: 2, r: 0, q: 3, gm: 0, f: 1, bn: 1, k: 0, fl: 1 },
  { n: 'Carretel de mão', N: 7, L: 0.26, b: 0.0175, w: [0x8a5a32, 0x74492a], g: 2, r: 1, q: 3, gm: 0, f: 1, bn: 1, k: 1, fl: 1 },
  { n: 'Molinete de madeira', N: 9, L: 0.2, b: 0.0185, w: [0x8a5a32, 0x74492a, 0x9a6a3c], g: 2, r: 2, q: 4, gm: 0, f: 1, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do contramestre', N: 8, L: 0.24, b: 0.0185, w: [0x5a3a22, 0x4b2e18, 0x6a4528], g: 3, r: 3, q: 5, gm: 1, f: 2, bn: 1, k: 1, fl: 1 },
  { n: 'Vara de oficial', N: 9, L: 0.22, b: 0.019, w: [0x3b2a20, 0x2f2019, 0x4a3428], g: 3, r: 4, q: 5, gm: 2, f: 2, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do imediato', N: 9, L: 0.22, b: 0.019, w: [0x211a17, 0x2a201b, 0x33261f], g: 3, r: 5, q: 5, gm: 2, f: 3, bn: 1, k: 1, fl: 1 },
  { n: 'Vara do capitão', N: 10, L: 0.2, b: 0.02, w: [0x5b1f17, 0x3a1612, 0x6b2a1f], g: 3, r: 5, q: 5, gm: 2, f: 3, bn: 1, k: 2, fl: 1 }
];

export const CAP = [1.5, 4, 8, 15, 30, 60, 120, 250, 500, 1000];

// Tabela de pesca: [índice_espécie, peso_probabilidade, peso_min_kg, peso_max_kg, forca_luta]
const FS: [number, number, number, number, number][] = [
  [6, 12, 0.3, 1.5, 0.6],   // Baiacu
  [7, 12, 0.05, 0.15, 0.5], // Peixe-palhaço
  [12, 12, 0.1, 0.4, 0.6],  // Cirurgião-azul
  [8, 12, 0.3, 1.5, 0.6],   // Peixe-anjo
  [10, 12, 0.3, 1.2, 0.7],  // Peixe-leão
  [11, 6, 2, 15, 1.3],      // Barracuda
  [14, 6, 3, 20, 1.4],      // Dourado
  [13, 6, 4, 40, 1.1],      // Garoupa
  [9, 6, 1, 10, 1.2],       // Moreia
  [0, 3, 60, 250, 1.5],     // Atum-azul
  [1, 3, 50, 300, 1.5],     // Peixe-espada
  [2, 1, 40, 150, 1.2],     // Tubarão-martelo
  [3, 1, 250, 1000, 1.4],   // Tubarão-branco
  [4, 1, 200, 900, 0.9],    // Raia-manta
  [5, 1, 100, 1000, 0.6]    // Peixe-lua
];

const TIER: Record<number, number> = { 12: 0, 6: 1, 3: 2, 1: 3 };
const fmtWeight = (w: number) => w < 1 ? (w * 1000).toFixed(0) + ' g' : w.toFixed(1) + ' kg';

// Materiais reutilizáveis para construção da vara e boia
const M = (c: number, o: any = {}) => new T.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.85, metalness: 0 }, o));
const matHemp = M(0xc9b27c, { roughness: 1 });
const matNode = M(0x4b2e18);
const matLeather = M(0x4a2c1a);
const matIron = M(0x2d2d31, { roughness: 0.6, metalness: 0.5 });
const matBrass = M(0xc29a3e, { roughness: 0.4, metalness: 0.6 });
const matBone = M(0xe4d6b0);
const matRed = M(0x9c2a1f);
const matCork = M(0xc79f66);

let sd = 7;
const rnd = (min?: number, max?: number) => {
  if (min !== undefined && max !== undefined) {
    return min + Math.random() * (max - min);
  }
  return (sd = (sd * 16807) % 2147483647) / 2147483647;
};

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D | null = null) => {
  const o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  if (p) p.add(o);
  return o;
};

export class FishingSystem {
  public equipped = false;
  public currentRodIdx = 0; // Cana crua por padrão
  public rod: THREE.Group | null = null;
  public segs: THREE.Group[] = [];
  public guides: THREE.Mesh[] = [];
  public tip: THREE.Object3D | null = null;
  public spool: THREE.Group | THREE.Object3D | null = null;
  public crank: THREE.Group | THREE.Object3D | null = null;

  // Linha de pesca curva
  private GMAX = 5;
  private NL = 22;
  private lp = new Float32Array((this.GMAX + 2 + this.NL) * 3);
  private lg = new T.BufferGeometry();
  public line: THREE.Line;

  // Boia de cortiça, pena e anzol
  public bob: THREE.Group;
  public quill: THREE.Group | null = null;
  public hang: THREE.Group | null = null;
  public hk: THREE.Group | null = null;

  // Vetores de cálculo da linha
  private V = new T.Vector3();
  private T = new T.Vector3();
  private E = new T.Vector3();
  private from = new T.Vector3();
  private to = new T.Vector3();
  public bp = new T.Vector3();
  public pbp = new T.Vector3();
  private castDir = new T.Vector3();
  private camWorldPos = new T.Vector3();
  public fishPos = new T.Vector3();
  private localFishPos = new T.Vector3();
  private catchFrom: THREE.Vector3 | null = null;

  // Cache de modelos de peixes para a ponta do anzol
  private fishCache: Record<number, any> = {};

  // Estados do minigame
  public state = 'idle'; // idle, charge, cast, wait, approach, bite, bite_pause, suspicious, escape, reel, catch
  public hold = 0;
  public pressed = 0;
  public power = 0;
  public pdir = 1;
  public timer = 0;
  public progress = 0;
  public tension = 0;
  public snap = 0;
  public flick = 0;
  public rodAngle = 0.62;
  public bend = 0;
  public bendVelocity = 0;
  public lag = 0;
  public yaw = 0;
  public pitch = 0;
  public mx = 0;
  public my = 0;
  public totalAttempts = 0;
  public attemptCount = 0;
  public burstBites = 0;
  public currentBurstBite = 0;
  public suspiciousDuration = 0;
  public suspiciousAngle = 0;
  public preHeld = false;
  public bobPitch = 0;
  public bobRoll = 0;

  // Parâmetros de Aproximação e Fuga
  public approachDuration = 0;
  public approachAngle = 0;
  public escapeTimer = 0;
  public escapeDuration = 1.3;
  public escapeDist = 0;
  public escapeSpeed = 0;
  public escapeAccel = 15;
  public escapeDirX = 0;
  public escapeDirZ = 1;
  public escapeReason = '';
  public escapeCalm = false;

  // Peixe atual no anzol
  public fish: any = null;
  public showObj: THREE.Group | null = null;
  public showTime = 0;
  public castTimer = 0;
  public castDuration = 1;
  public castDist = 10;
  public lineLength = 10;
  public dx = 0;
  public dz = -1;
  public counterControl = 0;
  public fishYaw = 0;
  public lateral = 0;
  public heat = 0;
  public lineOffset = 0;
  public shake = 0;
  public animProg = 0;
  public hangVert = 0;
  public lastCastSfx = 0;
  public landedType = 'water';
  public landedY = 0;

  // Estatísticas da sessão
  public totalCaught = 0;
  public speciesSeen = new Set<number>();
  public bestWeight = 0;
  public bestName = '';
  public statusMsg = '';
  public statusTimer = 0;

  public btnLeftHold = false;
  public btnRightHold = false;

  // Cache de referências de UI
  public ui: Record<string, HTMLElement | null> = {
    hud: null,
    pwb: null,
    pwf: null,
    tnb: null,
    tnf: null,
    btnAction: null,
    btnLabel: null,
    btnIcon: null,
    btnLeft: null,
    btnRight: null
  };

  constructor() {
    this.lg.setAttribute('position', new T.BufferAttribute(this.lp, 3));
    this.line = new T.Line(this.lg, new T.LineBasicMaterial({ color: 0xe3d2a2, linewidth: 1.5 }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    worldScene.add(this.line);

    this.bob = new T.Group();
    this.bob.name = 'fishing_bobber';
    this.bob.visible = false;
    this.buildBobber();
    worldScene.add(this.bob);
  }

  public init(): void {
    this.bindUI();
    this.setupInputs();
  }

  public playSfx(type: string, params: Record<string, any> = {}): void {
    if (this.currentRodIdx <= 3) {
      if (type === 'cast_whistle' || type === 'click') return;
    }
    switch (type) {
      case 'cast_whistle': Audio.play('linha_assobio'); break;
      case 'splash': Audio.play('splash', params); break;
      case 'bite': Audio.play('plop'); break;
      case 'catch': Audio.play('peixe_convez'); break;
      case 'snap': Audio.play('carretel_freada'); break;
      case 'click': Audio.play('click'); break;
    }
  }

  private buildBobber(): void {
    mesh(new T.SphereGeometry(0.055, 6, 4), matCork, 0, 0, 0, this.bob).scale.y = 1.25;
    mesh(new T.CylinderGeometry(0.0095, 0.0095, 0.012, 5), matHemp, 0, 0.055, 0, this.bob);

    this.quill = new T.Group();
    this.bob.add(this.quill);
    mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.2, 4), matBone, 0, 0.14, 0, this.quill);
    mesh(new T.CylinderGeometry(0.0072, 0.0072, 0.05, 4), M(0x7a2a1c), 0, 0.215, 0, this.quill);

    mesh(new T.CylinderGeometry(0.0015, 0.0015, 0.26, 3), matHemp, 0, -0.13, 0, this.bob);
    mesh(new T.SphereGeometry(0.017, 4, 3), M(0x5a5f66), 0, -0.17, 0, this.bob);
    mesh(new T.TorusGeometry(0.016, 0.0032, 4, 6, 4.4), matIron, 0, -0.28, 0, this.bob).rotation.z = PI * 0.8;

    this.hang = new T.Group();
    this.hang.position.y = -0.28;
    this.hang.rotation.order = 'YZX';
    this.hk = new T.Group();
    this.hk.rotation.z = PI / 2;
    this.hang.add(this.hk);
    this.bob.add(this.hang);
    this.hang.visible = false;
  }

  public buildRod(k: number): void {
    const S = RODS[k];
    const W = S.w.map(c => M(c));
    const b0 = S.b, N = S.N, SL = S.L, sum = N * (N + 1) / 2;
    sd = 11 + k * 7;

    if (this.rod) {
      cam.remove(this.rod);
      this.rod = null;
    }

    this.rod = new T.Group();
    this.rod.name = 'fishing_rod';
    this.rod.rotation.order = 'YXZ';
    this.rod.position.set(0.3, S.r ? -0.14 : -0.22, -0.68);
    cam.add(this.rod);

    this.segs = [];
    this.guides = [];
    this.spool = null;
    this.crank = null;

    const cyl = (a: number, b: number, h: number, s: number, m: THREE.Material, y: number, p: THREE.Object3D = this.rod!) => mesh(new T.CylinderGeometry(a, b, h, s), m, 0, y, 0, p);
    const hr = (y: number) => b0 * (0.98 - y) + 0.0015;

    // Cabo
    cyl(b0, b0 * 1.3, 0.3, 7, W[0], -0.17);
    if (S.g < 3) cyl(b0 * 1.03, b0 * 1.03, 0.03, 7, W[1 % W.length], -0.01);
    if (S.g) for (const y of [-0.29, -0.245, -0.2, -0.06]) cyl(hr(y), hr(y), 0.036, 7, S.g === 1 ? matHemp : matLeather, y);
    if (S.g === 3) cyl(hr(-0.015) + 0.004, hr(-0.015) + 0.004, 0.016, 7, matBrass, -0.015);
    if (S.k) cyl(b0 * 1.45, b0 * 1.35, 0.03, 7, matBrass, -0.33);
    if (S.k === 2) {
      cyl(hr(-0.235) + 0.003, hr(-0.235) + 0.003, 0.04, 7, matRed, -0.235);
      for (const x of [-0.012, 0.012]) mesh(new T.BoxGeometry(0.012, 0.07, 0.004), matRed, x, -0.285, -hr(-0.28) - 0.003, this.rod);
    }

    // Molinete
    if (S.r) {
      for (const y of [-0.115, -0.165]) cyl(hr(y) + 0.001, hr(y) + 0.001, 0.014, 7, matHemp, y);
      const R = S.r, rg = new T.Group();
      rg.position.set(0, -0.14, -0.058);
      this.rod.add(rg);

      const drum = R >= 4 ? matBrass : W[2 % W.length];
      const fl = R >= 3 ? matBrass : W[1 % W.length];
      const fr = R >= 5 ? 0.054 : R === 1 ? 0.036 : 0.044;
      cyl(0.01, 0.01, 0.11, 6, matIron, 0, rg).rotation.z = PI / 2;

      this.spool = new T.Group();
      rg.add(this.spool);
      cyl(0.03, 0.03, 0.04, 8, drum, 0, this.spool).rotation.z = PI / 2;
      cyl(0.036, 0.036, 0.036, 8, matHemp, 0, this.spool).rotation.z = PI / 2;
      for (const s of [-1, 1]) mesh(new T.CylinderGeometry(fr, fr, 0.006, 8), fl, s * 0.024, 0, 0, this.spool).rotation.z = PI / 2;
      mesh(new T.BoxGeometry(0.034, 0.05, 0.05), W[0], 0, 0, 0.032, rg);

      if (R >= 1) {
        this.crank = new T.Group();
        const side = k >= 4 ? -1 : 1;
        this.crank.position.x = 0.057 * side;
        rg.add(this.crank);
        mesh(new T.BoxGeometry(0.006, 0.065, 0.008), matIron, 0, 0.03, 0, this.crank);
        mesh(new T.CylinderGeometry(0.011, 0.011, 0.03, 5), R === 5 ? matBone : W[2 % W.length], 0.014 * side, 0.064, 0, this.crank).rotation.z = PI / 2;
      } else {
        this.crank = this.spool;
      }
    } else if (S.q && S.r) {
      this.spool = new T.Object3D();
      this.spool.position.set(0, -0.1, -b0 * 1.25);
      this.rod.add(this.spool);
      mesh(new T.SphereGeometry(0.008, 4, 3), matHemp, 0, 0, 0, this.spool);
    }

    const gi: number[] = [];
    if (S.r) {
      for (let q = 1; q <= S.q; q++) gi.push(Math.floor(q * N / (S.q + 1)));
    }

    let par: THREE.Object3D = this.rod;
    for (let i = 0; i < N; i++) {
      const j = new T.Group();
      j.position.y = i ? SL : 0;
      j.userData.w = (i + 1) / sum;
      j.rotation.y = (rnd() - 0.5) * 0.02;
      j.rotation.z = (rnd() - 0.5) * 0.02;
      par.add(j);
      this.segs.push(j);
      par = j;

      const b = b0 * (1 - 0.8 * i / N), bt = b0 * (1 - 0.8 * (i + 1) / N);
      mesh(new T.CylinderGeometry(bt, b, SL, 6), i === N - 1 && S.bn ? matBone : W[i % W.length], 0, SL / 2, 0, j);

      if (i && (S.f === 1 || S.f === 4)) {
        mesh(new T.CylinderGeometry(b + 0.002, b + 0.002, 0.016, 6), i % 3 === 0 && S.f === 1 ? matHemp : matNode, 0, 0.008, 0, j);
      }
      if (i && S.f > 1 && S.f < 4) {
        mesh(new T.CylinderGeometry(b + 0.0025, b + 0.0025, 0.022, 6), matBrass, 0, 0.011, 0, j);
        if (S.f === 3) mesh(new T.CylinderGeometry(bt * 1.1 + 0.0015, bt * 1.1 + 0.0015, 0.01, 6), matBone, 0, SL * 0.5, 0, j);
      }
      if (gi.includes(i)) {
        const gr = Math.max(0.005, 0.0135 - i * 0.0009) * (S.gm ? 1.1 : 1);
        const g = mesh(new T.TorusGeometry(gr, S.gm ? 0.0016 : 0.0022, 4, S.gm ? 8 : 6), [matHemp, matIron, matBrass][S.gm], 0, SL * 0.5, -(b + gr * 0.8), j) as THREE.Mesh;
        g.rotation.x = PI / 2;
        this.guides.push(g);
      }
    }

    this.tip = new T.Object3D();
    this.tip.position.y = SL;
    par.add(this.tip);
    mesh(new T.SphereGeometry(S.q && S.r ? 0.006 : 0.009, 4, 3), matHemp, 0, SL, 0, par);
    if (!S.r) {
      mesh(new T.CylinderGeometry(0.004, 0.005, 0.03, 5), matHemp, 0, SL - 0.015, 0, par);
    }
  }

  private setLine(sag: number): void {
    let k = 0;
    const put = (v: THREE.Vector3) => {
      this.lp[k++] = v.x;
      this.lp[k++] = v.y;
      this.lp[k++] = v.z;
    };

    if (this.spool) {
      this.spool.getWorldPosition(this.V);
      put(this.V);
    }
    this.guides.forEach(g => {
      g.getWorldPosition(this.V);
      put(this.V);
    });
    if (this.tip) {
      this.tip.getWorldPosition(this.T);
      put(this.T);
    }

    const windEffect = windState.s * 0.012;
    const windDirX = Math.sin(windState.d);
    const windDirZ = Math.cos(windState.d);

    for (let i = 1; i <= this.NL; i++) {
      const u = i / this.NL;
      this.V.lerpVectors(this.T, this.E, u);
      
      const arch = 4 * u * (1 - u);
      this.V.y -= sag * arch;
      
      const windDrift = windEffect * (0.5 + sag * 1.5) * arch;
      this.V.x += windDirX * windDrift;
      this.V.z += windDirZ * windDrift;
      
      put(this.V);
    }

    this.lg.setDrawRange(0, k / 3);
    this.lg.attributes.position.needsUpdate = true;
  }

  private getFishModel(speciesIdx: number): any {
    if (!this.fishCache[speciesIdx]) {
      const DEF = { n: 8, tp: 0.85, pk: 0.38, st: 1, sp: 5, ph: 0.55, am: 0.09, fl: 0.25, dr: 0.35, px: 0, t: [0.6, 0.5, 0.5, 0.1] };
      const S = Object.assign({}, DEF, SPC[speciesIdx]);
      const o = buildFish(S);
      o.S = S;
      this.fishCache[speciesIdx] = o;
    }
    return this.fishCache[speciesIdx];
  }

  public pickFish(): any {
    const rodCap = CAP[this.currentRodIdx];
    const candidates = FS.filter(x => {
      const minW = x[2];
      return minW <= rodCap * 2.2;
    });
    const pool = candidates.length > 0 ? candidates : FS.slice(0, 5);

    const totalWeight = pool.reduce((a, x) => a + x[1], 0);
    let r = Math.random() * totalWeight;
    let e = pool[0];
    for (const x of pool) {
      if ((r -= x[1]) < 0) {
        e = x;
        break;
      }
    }
    const u = Math.pow(Math.random(), 1.6);
    const S = SPC[e[0]];
    const weight = e[2] + (e[3] - e[2]) * u;
    return {
      k: e[0],
      t: TIER[e[1]] || 0,
      str: e[4],
      n: S.nm,
      l: S.lt,
      w: weight,
      u,
      s: Math.random() * 20,
      sta: 1.0,
      ph: 1,
      tm: 0.6 + Math.random() * 0.4,
      fd: Math.random() < 0.5 ? -1 : 1
    };
  }

  public attach(f: any): void {
    const o = this.getFishModel(f.k);
    if (this.showObj && this.showObj !== o.g) {
      this.detach();
    }
    this.showObj = o.g;
    if (!this.showObj) return;
    this.showObj.userData.o = o;
    const baseLength = o.S.L || 3.0;
    this.showObj.userData.s = Math.max(0.45, Math.min(0.4 + 0.35 * Math.cbrt(f.w), 2.6)) / baseLength;
    this.showObj.scale.setScalar(0.001);
    this.showObj.position.set(0, 0, 0);
    this.showObj.rotation.set(0, 0, 0);
    this.showObj.traverse((child: any) => {
      if (child.isMesh) {
        child.frustumCulled = false;
        child.visible = true;
      }
    });
    this.showObj.visible = true;
    if (this.hk && this.showObj) this.hk.add(this.showObj);
    if (this.hang) {
      this.hang.position.set(0, -0.65, 0);
      this.hang.visible = true;
    }
    this.animProg = 0;
    this.hangVert = 0;
    this.fishYaw = Math.atan2(this.dz, -this.dx);
  }

  public detach(): void {
    if (this.showObj && this.hk) {
      this.hk.remove(this.showObj);
      this.showObj = null;
    }
    if (this.hang) {
      this.hang.position.set(0, -0.65, 0);
      this.hang.visible = false;
    }
  }

  public cast(): void {
    if (this.currentRodIdx > 3) {
      Audio.reelStart(80);
      this.playSfx('cast_whistle');
    }
    this.state = 'cast';
    this.castTimer = 0;
    this.progress = 0;
    this.tension = 0;
    this.snap = 0;
    const S = RODS[this.currentRodIdx];
    if (S.r) {
      this.castDist = 10 + this.power * 24;
    } else {
      const rodLen = S.N * S.L * 3.4;
      this.castDist = Math.max(5.0, Math.min(7.8, rodLen * 0.95 + this.power * 2.0));
    }
    this.castDuration = 0.5 + this.castDist * 0.02;
    this.flick = 1.2;

    cam.getWorldPosition(this.camWorldPos);
    cam.getWorldDirection(this.castDir);
    this.castDir.y = 0;
    this.castDir.normalize();

    this.dx = this.castDir.x;
    this.dz = this.castDir.z;

    if (this.tip) this.tip.getWorldPosition(this.from);
    this.to.set(this.camWorldPos.x + this.dx * this.castDist, 0, this.camWorldPos.z + this.dz * this.castDist);
    this.fishPos.copy(this.to);
    this.lineLength = this.castDist;
    this.landedType = 'water';
    this.landedY = 0;
  }

  public startReel(f: any): void {
    Audio.reelStop(true);
    this.fish = f;
    this.state = 'reel';
    this.progress = 0;
    this.tension = 0;
    this.snap = 0;
    this.heat = 0;
    this.lineOffset = 0;
    this.lineLength = Math.max(5.0, this.castDist);
    this.fishPos.copy(this.to);
    this.bp.copy(this.to);
    if (f) {
      if (!this.showObj) this.attach(f);
      this.say('BRIGUE COM O PEIXE!', 1.5);
    } else {
      this.timer = 2 + Math.random() * 4;
    }
  }

  public escape(): void {
    this.triggerEscape('O peixe fugiu!');
  }

  public triggerEscape(msg = 'O peixe fugiu!', isCalm = false): void {
    if (this.state === 'escape') return;
    this.state = 'escape';
    this.escapeTimer = 0;
    this.escapeDuration = isCalm ? 2.5 : 1.3;
    this.escapeReason = msg;
    this.escapeCalm = isCalm;
    this.say(this.escapeReason, 2.0);

    Audio.reelStop(false);

    if (!isCalm) {
      Audio.play('peixe_agua');
      Audio.play('splash', { k: 0.85 });
      spawnSplash(this.to.x, this.to.z, 16, 1.2);
      spawnRipple(this.to.x, this.to.z, 1.6, 2.2);
    } else {
      spawnRipple(this.to.x, this.to.z, 0.8, 1.2);
    }

    cam.getWorldPosition(this.camWorldPos);
    let fDirX = this.to.x - this.camWorldPos.x;
    let fDirZ = this.to.z - this.camWorldPos.z;
    const len = Math.hypot(fDirX, fDirZ) || 1;
    fDirX /= len;
    fDirZ /= len;

    const angleDev = (Math.random() - 0.5) * 0.8;
    const cosA = Math.cos(angleDev), sinA = Math.sin(angleDev);
    this.escapeDirX = fDirX * cosA - fDirZ * sinA;
    this.escapeDirZ = fDirX * sinA + fDirZ * cosA;
    this.escapeDist = 0;
    if (isCalm) {
      this.escapeSpeed = 1.0;
      this.escapeAccel = 0.15;
    } else {
      this.escapeSpeed = 2.5;
      this.escapeAccel = 15.0;
    }
    this.fishYaw = Math.atan2(-this.escapeDirZ, this.escapeDirX);

    this.flick = isCalm ? 0.2 : 0.8;
    this.tension = 0;
  }

  public lose(): void {
    Audio.reelStop(true);
    this.playSfx('snap');
    this.detach();
    this.state = 'idle';
    this.fish = null;
    this.tension = 0;
    this.flick = 1.5;
    this.say('A linha arrebentou! Lance novamente.', 2.4);
  }

  public finish(): void {
    Audio.reelStop(false);
    this.tension = 0;
    if (!this.fish) {
      this.state = 'idle';
      this.say('Linha recolhida. Lance de novo.', 1.8);
      return;
    }
    this.playSfx('catch');
    
    spawnSplash(this.bp.x, this.bp.z, 25, 1.4);
    spawnRipple(this.bp.x, this.bp.z, 2.0, 2.5);
    
    this.catchFrom = this.bp.clone();
    
    this.state = 'catch';
    this.showTime = 0;
    this.totalCaught++;
    this.fish.nw = !this.speciesSeen.has(this.fish.k);
    this.speciesSeen.add(this.fish.k);
    if (this.fish.w > this.bestWeight) {
      this.bestWeight = this.fish.w;
      this.bestName = this.fish.n;
    }
    this.say('FISGADO! Clique para coletar.', 5);
  }

  public collectFish(): void {
    if (!this.fish) return;
    
    if (GAME.backpack.length >= 8) {
      this.say('⚠️ MOCHILA CHEIA!', 2.5);
      return;
    }

    const item = {
      id: Date.now(),
      speciesId: this.fish.k,
      name: this.fish.n,
      weight: this.fish.w,
      tier: this.fish.t,
      icon: '🐟'
    };

    GAME.backpack.push(item);
    
    if (!GAME.discoveredSpecies.includes(item.speciesId)) {
      GAME.discoveredSpecies.push(item.speciesId);
      this.say(`✨ NOVO REGISTRO: ${item.name}!`, 3.5);
    } else {
      this.say(`${item.name} (${fmtWeight(item.weight)}) guardado!`, 2.5);
    }
    
    this.playSfx('catch');
    
    this.detach();
    this.fish = null;
    this.state = 'idle';
  }

  public say(msg: string, dur = 2): void {
    this.statusMsg = msg;
    this.statusTimer = dur;
  }

  public equipRod(k: number): void {
    if (!cameraState.fpv) return;
    if (k === this.currentRodIdx && this.equipped) {
      this.unequip();
      return;
    }
    this.equipped = true;
    this.currentRodIdx = k;
    this.buildRod(k);

    if (this.quill) this.quill.visible = !!RODS[k].fl;
    this.state = 'idle';
    this.fish = null;
    this.tension = 0;
    this.power = 0;
    this.flick = 0;
    this.bend = 0;
    this.bendVelocity = 0;
    this.statusTimer = 0;
    this.detach();
    this.line.visible = true;
    this.bob.visible = true;

    if (this.ui.hud) this.ui.hud.style.display = 'flex';
    document.body.classList.add('fishing-equipped');
    const gb = document.getElementById('gb');
    if (gb) gb.classList.remove('on');
  }

  public unequip(): void {
    this.equipped = false;
    document.body.classList.remove('fishing-equipped');
    Audio.reelStop(false);
    if (this.rod) this.rod.visible = false;
    this.detach();
    this.fish = null;
    this.state = 'idle';
    this.tension = 0;
    this.power = 0;
    this.bend = 0;
    this.bendVelocity = 0;
    this.statusTimer = 0;
    this.btnLeftHold = false;
    this.btnRightHold = false;
    this.line.visible = false;
    this.bob.visible = false;

    if (this.ui.btnLeft) this.ui.btnLeft.classList.remove('visible', 'pulse', 'active');
    if (this.ui.btnRight) this.ui.btnRight.classList.remove('visible', 'pulse', 'active');
    if (this.ui.hud) this.ui.hud.style.display = 'none';
  }

  public toggleFishing(): void {
    if (!cameraState.fpv) {
      if (this.equipped) this.unequip();
      return;
    }
    if (this.equipped) {
      this.unequip();
    } else {
      this.equipRod(this.currentRodIdx);
    }
  }

  public bindUI(): void {
    this.ui.hud = document.getElementById('fishing-hud');
    this.ui.pwb = document.getElementById('fishing-pwb');
    this.ui.pwf = document.getElementById('fishing-pwf');
    this.ui.tnb = document.getElementById('fishing-tnb');
    this.ui.tnf = document.getElementById('fishing-tnf');
    this.ui.btnAction = document.getElementById('fishing-btn-action');
    this.ui.btnLabel = document.getElementById('fishing-btn-label');
    this.ui.btnIcon = document.getElementById('fishing-btn-icon');
    this.ui.btnLeft = document.getElementById('fishing-btn-left');
    this.ui.btnRight = document.getElementById('fishing-btn-right');
  }

  public setupInputs(): void {
    const look = (e: MouseEvent | PointerEvent) => {
      if (document.pointerLockElement) {
        this.mx = Math.max(-1, Math.min(1, this.mx + (e.movementX || 0) * 0.005));
        this.my = Math.max(-1, Math.min(1, this.my + (e.movementY || 0) * 0.005));
      } else {
        this.mx = (e.clientX / window.innerWidth) * 2 - 1;
        this.my = (e.clientY / window.innerHeight) * 2 - 1;
      }
    };

    window.addEventListener('pointermove', look);

    if (this.ui.btnAction) {
      const onActionDown = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        if (!this.equipped || GAME.state !== 'PLAY' || !cameraState.fpv) return;

        if (this.state === 'catch') {
          this.collectFish();
          return;
        }
        if (this.state === 'escape') {
          return;
        }
        this.hold = this.pressed = 1;
        if (this.ui.btnAction) this.ui.btnAction.classList.add('active');
      };

      const onActionUp = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.hold = 0;
        if (this.ui.btnAction) {
          this.ui.btnAction.classList.remove('active');
        }
      };

      this.ui.btnAction.addEventListener('pointerdown', onActionDown);
      this.ui.btnAction.addEventListener('pointerup', onActionUp);
      this.ui.btnAction.addEventListener('pointercancel', onActionUp);
      this.ui.btnAction.addEventListener('pointerleave', onActionUp);
    }

    if (this.ui.btnLeft) {
      const onLeftDown = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnLeftHold = true;
        this.mx = -1.0;
        if (this.ui.btnLeft) this.ui.btnLeft.classList.add('active');
      };
      const onLeftUp = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnLeftHold = false;
        if (this.ui.btnLeft) this.ui.btnLeft.classList.remove('active');
      };
      this.ui.btnLeft.addEventListener('pointerdown', onLeftDown);
      this.ui.btnLeft.addEventListener('pointerup', onLeftUp);
      this.ui.btnLeft.addEventListener('pointercancel', onLeftUp);
      this.ui.btnLeft.addEventListener('pointerleave', onLeftUp);
    }

    if (this.ui.btnRight) {
      const onRightDown = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnRightHold = true;
        this.mx = 1.0;
        if (this.ui.btnRight) this.ui.btnRight.classList.add('active');
      };
      const onRightUp = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.btnRightHold = false;
        if (this.ui.btnRight) this.ui.btnRight.classList.remove('active');
      };
      this.ui.btnRight.addEventListener('pointerdown', onRightDown);
      this.ui.btnRight.addEventListener('pointerup', onRightUp);
      this.ui.btnRight.addEventListener('pointercancel', onRightUp);
      this.ui.btnRight.addEventListener('pointerleave', onRightUp);
    }

    window.addEventListener('pointerdown', e => {
      if (!this.equipped || GAME.state !== 'PLAY' || !cameraState.fpv) return;
      if (e.pointerType !== 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('#fishing-btn-action') || target.closest('.fishing-action-btn') || target.closest('#fishing-sel') || target.closest('#settings-modal') || target.closest('#controls-modal') || target.closest('#radial-orders-overlay') || target.closest('.modal-overlay'))) return;
      if (this.state === 'catch') {
        this.collectFish();
        return;
      }
      if (this.state === 'escape') return;
      look(e);
      this.hold = this.pressed = 1;
    });

    window.addEventListener('pointerup', () => {
      this.hold = 0;
    });
    window.addEventListener('pointercancel', () => {
      this.hold = 0;
    });
    window.addEventListener('blur', () => {
      this.hold = 0;
    });

    window.addEventListener('keydown', e => {
      if (GAME.state !== 'PLAY' || !cameraState.fpv) return;
      if ((e.target as HTMLElement).tagName === 'INPUT') return;

      if (e.code === 'KeyF') {
        e.preventDefault();
        this.toggleFishing();
        return;
      }

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        this.equipRod(+e.key);
        return;
      }

      if (e.code === 'Space' && this.equipped) {
        e.preventDefault();
        if (this.state === 'catch') {
          this.collectFish();
          return;
        }
        if (this.state === 'escape') return;
        if (!e.repeat) this.hold = this.pressed = 1;
      }
    });

    window.addEventListener('keyup', e => {
      if (e.code === 'Space' && this.equipped) {
        this.hold = 0;
      }
    });
  }

  public update(dt: number, t: number): void {
    if (!this.equipped) return;

    const S = RODS[this.currentRodIdx];
    const ld = this.fish ? this.fish.w / CAP[this.currentRodIdx] : 0;
    const k5 = Math.min(1, dt * 5);

    this.yaw += (0.7 * Math.tanh(-this.mx * 1.3 / 0.7) - this.yaw) * k5;
    this.pitch += (-this.my * 0.3 - 0.04 - this.pitch) * k5;
    this.lag += (this.yaw - this.lag) * Math.min(1, dt * 6);

    // MÁQUINA DE ESTADOS DE PESCA
    if (this.state === 'idle') {
      if (this.pressed && this.equipped) {
        this.pressed = 0;
        this.state = 'charge';
        this.power = 0;
        this.pdir = 1;
      }
    } else if (this.state === 'charge') {
      this.power += this.pdir * dt * 0.9;
      if (this.power > 1) { this.power = 1; this.pdir = -1; }
      if (this.power < 0) { this.power = 0; this.pdir = 1; }
      if (!this.hold) this.cast();
    } else if (this.state === 'cast') {
      this.castTimer += dt;

      if (this.currentRodIdx > 3) {
        if (!this.lastCastSfx || t - this.lastCastSfx > 1.0) {
          this.playSfx('cast_whistle');
          this.lastCastSfx = t;
        }
        
        const u = Math.min(1, this.castTimer / this.castDuration);
        const cps = Math.min(90, 10 + (1 - u) * 80);
        Audio.reelSpeed(cps);
      }

      if (this.crank && S.r) {
        const rotSpeed = 15 + this.castDist * 0.4;
        this.crank.rotation.x -= dt * rotSpeed;
        if (this.spool !== this.crank && this.spool) this.spool.rotation.x -= dt * rotSpeed;
      }

      if (this.castTimer >= this.castDuration) {
        Audio.reelStop(false);
        this.playSfx('splash', { k: Math.min(1.7, 0.5 + this.power * 1.2) });
        spawnSplash(this.bp.x, this.bp.z, 12, 1.0);
        spawnRipple(this.bp.x, this.bp.z, 1.0);
        this.detach();
        this.fish = null;
        this.state = 'wait';
        this.timer = rnd(3.5, 6.5);
      }
    } else if (this.state === 'wait') {
      this.timer -= dt;
      this.preHeld = false;

      if (this.hang) this.hang.position.set(0, -0.65, 0);

      if (this.pressed) {
        this.pressed = 0;
        this.startReel(null);
      } else if (this.timer <= 0) {
        this.fish = this.pickFish();
        this.totalAttempts = Math.floor(rnd(2, 4.99));
        this.attemptCount = 0;
        this.burstBites = Math.floor(rnd(1, 3.99));
        this.currentBurstBite = 0;
        this.attach(this.fish);
        this.state = 'approach';
        this.approachDuration = rnd(3.2, 4.8);
        this.timer = this.approachDuration;
        this.approachAngle = Math.random() * Math.PI * 2;
        this.say('Um peixe está rondando a isca...', 2.5);
      }
    } else if (this.state === 'approach') {
      this.timer -= dt;

      const u = 1 - Math.max(0, this.timer / (this.approachDuration || 3));
      const startDist = this.attemptCount === 0 ? 2.8 : 2.2;
      const dist = (1 - u) * startDist;
      const ang = this.approachAngle + u * 2.6;
      const offX = Math.cos(ang) * dist;
      const offZ = Math.sin(ang) * dist;
      if (this.hang) this.hang.position.set(offX, -0.65, offZ);

      const vx = -startDist * Math.cos(ang) - dist * Math.sin(ang) * 2.6;
      const vz = -startDist * Math.sin(ang) + dist * Math.cos(ang) * 2.6;
      this.fishYaw = Math.atan2(-vz, vx);

      if (Math.random() < dt * 1.5) {
        spawnRipple(this.to.x + offX, this.to.z + offZ, 0.4, 0.8);
      }

      if (this.pressed) {
        this.pressed = 0;
        this.triggerEscape('Você puxou antes da hora!');
      } else if (this.hold) {
        this.preHeld = true;
      }

      if (this.state === 'approach' && this.timer <= 0) {
        this.state = 'bite';
        this.currentBurstBite++;
        this.playSfx('bite');
        spawnRipple(this.to.x, this.to.z, 0.9, 1.4);
        spawnSplash(this.to.x, this.to.z, 6, 0.6);
        this.flick = 0.5;
        if (this.hang) this.hang.position.set(0, -0.65, 0);

        this.timer = rnd(0.55, 0.78);
        this.say('O peixe está mordendo!', 1.0);
      }
    } else if (this.state === 'bite') {
      this.timer -= dt;
      if (this.hang) this.hang.position.set(0, -0.65, 0);

      if (this.pressed) {
        this.pressed = 0;
        if (!this.preHeld) {
          this.startReel(this.fish);
        } else {
          this.triggerEscape('Você já estava segurando!');
        }
      } else if (this.timer <= 0) {
        if (this.currentBurstBite < this.burstBites) {
          this.state = 'bite_pause';
          this.timer = rnd(0.40, 0.65);
        } else {
          if (this.attemptCount + 1 < this.totalAttempts) {
            this.state = 'suspicious';
            this.suspiciousDuration = rnd(3.8, 5.8);
            this.timer = this.suspiciousDuration;
            this.suspiciousAngle = Math.random() * Math.PI * 2;
            this.say('O peixe recuou e nada desconfiado...', 2.5);
          } else {
            this.triggerEscape('O peixe desconfiou e foi embora...', true);
          }
        }
      }

      if (this.timer > 0 && this.hold && !this.pressed) {
        this.preHeld = true;
      }
    } else if (this.state === 'bite_pause') {
      this.timer -= dt;

      const u = 1 - Math.max(0, this.timer / 0.5);
      const microDist = Math.sin(u * Math.PI) * 0.35;
      if (this.hang) this.hang.position.set(microDist, -0.65, 0);

      if (this.pressed) {
        this.pressed = 0;
        this.triggerEscape('Você puxou entre as mordidas!');
      } else if (this.hold) {
        this.preHeld = true;
      }

      if (this.timer <= 0) {
        this.state = 'bite';
        this.currentBurstBite++;
        this.playSfx('bite');
        spawnRipple(this.to.x, this.to.z, 0.9, 1.4);
        spawnSplash(this.to.x, this.to.z, 6, 0.6);
        this.flick = 0.5;
        if (this.hang) this.hang.position.set(0, -0.65, 0);

        this.timer = rnd(0.55, 0.75);
        this.say('O peixe mordeu de novo!', 1.0);
      }
    } else if (this.state === 'suspicious') {
      this.timer -= dt;

      const u = 1 - Math.max(0, this.timer / (this.suspiciousDuration || 4));
      const retreatDist = 1.2 + Math.min(1.0, u * 2.2) * 1.5;
      const ang = this.suspiciousAngle + u * 2.4;
      const offX = Math.cos(ang) * retreatDist;
      const offZ = Math.sin(ang) * retreatDist;
      if (this.hang) this.hang.position.set(offX, -0.65, offZ);

      this.fishYaw = ang + Math.PI / 2;

      if (Math.random() < dt * 1.0) {
        spawnRipple(this.to.x + offX, this.to.z + offZ, 0.35, 0.7);
      }

      if (this.pressed) {
        this.pressed = 0;
        this.triggerEscape('Você puxou enquanto ele observava!');
      } else if (this.hold) {
        this.preHeld = true;
      }

      if (this.timer <= 0) {
        this.attemptCount++;
        this.burstBites = Math.floor(rnd(1, 3.99));
        this.currentBurstBite = 0;
        this.state = 'approach';
        this.approachDuration = rnd(3.0, 4.5);
        this.timer = this.approachDuration;
        this.approachAngle = ang;
        this.say('O peixe voltou a se aproximar da isca...', 2.0);
      }
    } else if (this.state === 'escape') {
      this.escapeTimer += dt;
      this.escapeSpeed += this.escapeAccel * dt;
      this.escapeDist += this.escapeSpeed * dt;

      const offX = this.escapeDirX * this.escapeDist;
      const offZ = this.escapeDirZ * this.escapeDist;
      if (this.hang) this.hang.position.set(offX, -0.65, offZ);
      this.fishYaw = Math.atan2(-this.escapeDirZ, this.escapeDirX);

      if (!this.escapeCalm && this.escapeDist > 0.4 && this.escapeDist < 16.0) {
        spawnLineWake(
          this.to.x + offX,
          this.to.z + offZ,
          this.escapeDirX * this.escapeSpeed,
          this.escapeDirZ * this.escapeSpeed
        );
      }

      if (this.escapeTimer >= this.escapeDuration) {
        this.detach();
        this.fish = null;
        this.state = 'wait';
        this.timer = rnd(4.0, 8.0);
        this.say('Aguardando próximo peixe...', 2.0);
      }
    } else if (this.state === 'reel') {
      cam.getWorldPosition(this.camWorldPos);
      cam.getWorldDirection(this.castDir);
      this.castDir.y = 0;
      this.castDir.normalize();

      const targetBoatX = this.camWorldPos.x + this.castDir.x * 2.2;
      const targetBoatZ = this.camWorldPos.z + this.castDir.z * 2.2;
      const dx = this.fishPos.x - targetBoatX;
      const dz = this.fishPos.z - targetBoatZ;
      const dist = Math.hypot(dx, dz) || 0.001;
      const dirToFishX = dx / dist;
      const dirToFishZ = dz / dist;
      const perpX = -dirToFishZ;
      const perpZ = dirToFishX;

      const f = this.fish;
      const isRunning = f && f.ph === 2;
      let ldLocal = 0;
      if (f) {
        const oldX = this.fishPos.x, oldZ = this.fishPos.z;

        let rodCounter = 0;
        if (f.fd === -1) {
          rodCounter = Math.max(0, this.mx * 2.2);
        } else if (f.fd === 1) {
          rodCounter = Math.max(0, -this.mx * 2.2);
        } else {
          rodCounter = 0.7;
        }

        this.counterControl = isRunning ? (this.hold ? 0 : Math.min(1.0, rodCounter)) : 0;

        if (f.ph === undefined) {
          f.ph = 0;
          f.tm = 0.9 + Math.random() * 1.1;
          f.sta = 1;
          f.fd = 0;
        }

        if (f.ph === 0) {
          f.tm -= dt;
          f.sta = Math.min(1, f.sta + dt * 0.025);
          if (f.tm <= 0) {
            if (f.sta > 0.12) {
              const r = Math.random();
              f.fd = r < 0.35 ? -1 : r < 0.7 ? 1 : 0;
              f.ph = 1;
              f.tm = 0.7;
            } else f.tm = 1;
          }
        } else if (f.ph === 1) {
          f.tm -= dt;
          if (f.tm <= 0) {
            f.ph = 2;
            f.tm = (1.6 + Math.random() * 1.6) * (0.5 + 0.5 * f.sta) * (1 + 0.12 * f.t);
          }
        } else {
          f.tm -= dt;
          if (this.counterControl > 0.25) {
            f.sta = Math.max(0, f.sta - dt * (0.60 + 0.40 * this.counterControl) / (1 + 0.15 * f.t));
          } else {
            f.sta = Math.max(0, f.sta - dt * 0.12 / (1 + 0.15 * f.t));
          }
          if (f.tm <= 0 || f.sta <= 0.05) {
            f.ph = 0;
            f.tm = (0.9 + Math.random() * 1.6) * (0.5 + f.sta);
          }
        }

        ldLocal = f.w / CAP[this.currentRodIdx];
        const sq = Math.sqrt(ldLocal);

        if (isRunning) {
          let escX = dirToFishX;
          let escZ = dirToFishZ;
          if (f.fd === -1) {
            escX = -perpX * 0.88 + dirToFishX * 0.42;
            escZ = -perpZ * 0.88 + dirToFishZ * 0.42;
          } else if (f.fd === 1) {
            escX = perpX * 0.88 + dirToFishX * 0.42;
            escZ = perpZ * 0.88 + dirToFishZ * 0.42;
          }
          const el = Math.hypot(escX, escZ) || 1;
          escX /= el; escZ /= el;

          const fishSpeed = (3.2 + 2.0 * f.str) * (0.45 + 0.55 * f.sta);

          const counterEff = clamp(this.counterControl, 0, 1);
          const outwardFactor = Math.max(0.06, 1.0 - 0.92 * counterEff);
          const lateralFactor = Math.max(0.18, 1.0 - 0.60 * counterEff);

          const radialSpeed = (escX * dirToFishX + escZ * dirToFishZ) * fishSpeed * outwardFactor;
          const tangSpeed = (escX * perpX + escZ * perpZ) * fishSpeed * lateralFactor;

          const effVx = (dirToFishX * radialSpeed + perpX * tangSpeed);
          const effVz = (dirToFishZ * radialSpeed + perpZ * tangSpeed);

          this.fishPos.x += effVx * dt;
          this.fishPos.z += effVz * dt;

          const isPelagic = (f.k === 0 || f.k === 1 || f.k === 14);
          if (isPelagic && f.sta > 0.3) {
            if (f.jumpVy === undefined) { f.jumpVy = 0; f.jumpY = 0; f.jumpT = rnd(2, 6); }
            f.jumpT -= dt;
            if (f.jumpT <= 0 && f.jumpY <= 0) {
              f.jumpVy = rnd(3.5, 5.0);
              f.jumpT = rnd(4, 10);
              spawnSplash(this.fishPos.x, this.fishPos.z, 12, 1.0);
              spawnRipple(this.fishPos.x, this.fishPos.z, 1.4);
              this.playSfx('splash', { k: 1.5 });
            }
          }

          if (f.jumpVy !== undefined && (f.jumpY > 0 || f.jumpVy > 0)) {
            f.jumpVy -= 9.8 * dt;
            f.jumpY += f.jumpVy * dt;
            if (f.jumpY <= 0) {
              f.jumpY = 0; f.jumpVy = 0;
              spawnSplash(this.fishPos.x, this.fishPos.z, 12, 0.8);
              spawnRipple(this.fishPos.x, this.fishPos.z, 1.2);
              this.playSfx('splash');
            }
          }

          const escYaw = Math.atan2(-effVz, effVx);
          this.fishYaw += wrapA(escYaw - this.fishYaw) * Math.min(1, dt * 8);

          const fishPullForce = (0.50 + 0.35 * f.str) * (0.40 + 0.60 * f.sta) * Math.min(1.6, 0.7 + 0.5 * sq);
          if (this.hold) {
            const targetTension = clamp(0.60 + 0.35 * fishPullForce + 0.15 * Math.max(0, ldLocal - 1), 0.78, 1.0);
            this.tension += (targetTension - this.tension) * Math.min(1, dt * 2.8);

            if (ldLocal > 1.25 && f.sta > 0.45 && this.tension > 0.94) {
              this.snap += dt * 3.5;
            }
          } else {
            const targetTension = this.counterControl > 0.3
              ? clamp(0.35 + 0.12 * sq, 0.25, 0.52)
              : clamp(0.48 + 0.14 * sq, 0.35, 0.65);
            this.tension += (targetTension - this.tension) * Math.min(1, dt * 3.5);
          }
        } else {
          if (this.hold && this.tension < 0.85) {
            const pullSpeed = (3.8 / (1 + 0.35 * Math.min(1.5, sq))) * (0.3 + 0.7 * (1 - f.sta));
            this.fishPos.x -= dirToFishX * pullSpeed * dt;
            this.fishPos.z -= dirToFishZ * pullSpeed * dt;

            const pullYaw = Math.atan2(dirToFishZ, -dirToFishX);
            this.fishYaw += wrapA(pullYaw - this.fishYaw) * Math.min(1, dt * 6);

            const targetTension = clamp(0.30 + 0.18 * Math.min(1.5, sq), 0.25, 0.55);
            this.tension += (targetTension - this.tension) * Math.min(1, dt * 4.0);
          } else {
            this.tension += (0.02 - this.tension) * Math.min(1, dt * 3.5);
            
            const idleSpeed = 0.5 + 0.5 * (f ? f.sta : 0.5);
            const driftAngle = Math.sin(this.animProg * 0.4 + (f ? f.s : 0)) * 0.6;
            const vx = Math.cos(this.fishYaw + driftAngle) * idleSpeed;
            const vz = -Math.sin(this.fishYaw + driftAngle) * idleSpeed;
            
            this.fishPos.x += vx * dt;
            this.fishPos.z += vz * dt;
            
            const idleYaw = Math.atan2(-vz, vx);
            this.fishYaw += wrapA(idleYaw - this.fishYaw) * Math.min(1, dt * 2.5);
          }
        }

        const vx = (this.fishPos.x - oldX) / dt;
        const vz = (this.fishPos.z - oldZ) / dt;
        const speed = Math.hypot(vx, vz);
        if (speed > 1.2 && (!f.jumpY || f.jumpY <= 0)) {
          spawnLineWake(this.bp.x, this.bp.z, vx, vz);
        }
      } else {
        this.counterControl = 0;
        if (this.hold) {
          this.fishPos.x -= dirToFishX * 6.5 * dt;
          this.fishPos.z -= dirToFishZ * 6.5 * dt;
          this.tension += (0.18 - this.tension) * Math.min(1, dt * 5);
        } else {
          this.tension += (0.02 - this.tension) * Math.min(1, dt * 4);
          
          this.fishPos.x += Math.sin(this.animProg * 0.2) * 0.15 * dt;
          this.fishPos.z += Math.cos(this.animProg * 0.2) * 0.15 * dt;
        }
      }

      const currentDist = Math.hypot(this.fishPos.x - targetBoatX, this.fishPos.z - targetBoatZ);
      this.progress = clamp(1 - (currentDist - 2.2) / Math.max(1, this.castDist - 2.2), 0, 1);

      const overload = Math.max(0, ldLocal - 1);
      const snapThreshold = Math.max(0.70, 0.85 - 0.08 * overload);
      if (this.tension > snapThreshold && this.hold) {
        this.snap += dt * (0.45 + overload * 0.8);
      } else {
        this.snap = Math.max(0, this.snap - dt * 2.5);
      }

      if (this.hold && this.crank && S.r && this.currentRodIdx > 3) {
        const d = dt * 14;
        this.crank.rotation.x += d;
        if (this.spool !== this.crank && this.spool) this.spool.rotation.x += d;

        const cps = Math.min(90, 8 + (1 + ldLocal) * 8);
        Audio.reelSpeed(cps);
      } else {
        Audio.reelSpeed(0);
      }

      const maxReach = S.r ? 48 : (this.castDist + 3.8);
      if (this.snap > 1.1) {
        this.lose();
      } else if (currentDist <= 2.3) {
        if (!f || f.sta <= 0.22) {
          this.finish();
        } else {
          f.ph = 2;
          f.tm = 1.4 + Math.random() * 1.2;
          f.fd = Math.random() < 0.5 ? -1 : 1;
        }
      } else if (currentDist > maxReach) {
        this.escape();
      }
    } else if (this.state === 'catch') {
      this.showTime += dt;
      if (this.pressed && this.showTime > 0.4) {
        this.collectFish();
      } else if (this.showTime > 12) {
        this.detach();
        this.fish = null;
        this.state = 'idle';
      }
    }

    cam.updateMatrixWorld(true);

    if (this.state === 'cast') {
      const u = Math.min(1, this.castTimer / this.castDuration);
      this.bp.lerpVectors(this.from, this.to, u);
      const targetWaterY = waveHeightAt(this.to.x, this.to.z) - 0.025;
      this.bp.y = THREE.MathUtils.lerp(this.from.y, targetWaterY, u) + 4 * u * (1 - u) * (1.8 + this.castDist * 0.18);
    } else if (this.state === 'wait' || this.state === 'approach' || this.state === 'bite' || this.state === 'bite_pause' || this.state === 'suspicious' || this.state === 'escape') {
      const disp = getWaveDisplacement(this.to.x, this.to.z);
      const floatX = this.to.x + disp.x * 0.45;
      const floatZ = this.to.z + disp.z * 0.45;
      let floatY = waveHeightAt(floatX, floatZ) - 0.025; // 50% submergida na linha d'água

      if (this.state === 'bite') {
        floatY -= 0.16;
      } else if (this.state === 'bite_pause') {
        floatY -= 0.06 + Math.sin(t * 14) * 0.015;
      } else if (this.state === 'approach') {
        floatY += Math.sin(t * 6) * 0.01;
      }

      this.bp.set(floatX, floatY, floatZ);
    } else if (this.state === 'reel') {
      const fishY = (this.fish && this.fish.jumpY) ? this.fish.jumpY : 0;
      const disp = getWaveDisplacement(this.fishPos.x, this.fishPos.z);
      const floatX = this.fishPos.x + disp.x * 0.35;
      const floatZ = this.fishPos.z + disp.z * 0.35;
      const floatY = waveHeightAt(floatX, floatZ) - 0.025 + fishY;
      this.bp.set(floatX, floatY, floatZ);
    } else if (this.state === 'catch') {
      cam.getWorldPosition(this.camWorldPos);
      cam.getWorldDirection(this.castDir);
      
      const weightDrop = 0.12 * Math.min(2.0, Math.sqrt(ld));
      this.V.set(
        this.camWorldPos.x + this.castDir.x * 1.35 - this.castDir.z * 0.05,
        this.camWorldPos.y + this.castDir.y * 1.35 + 0.10 - weightDrop,
        this.camWorldPos.z + this.castDir.z * 1.35 + this.castDir.x * 0.05
      );

      const liftDur = 1.0;
      const u = Math.min(1, this.showTime / liftDur);
      const ease = u * (2 - u);
      
      this.bp.lerpVectors(this.catchFrom || this.bp, this.V, ease);
      const arcHeight = 1.8 * Math.sin(u * Math.PI);
      this.bp.y += arcHeight;
    } else {
      if (this.tip) this.tip.getWorldPosition(this.V);
      this.bp.set(this.V.x, this.V.y - 0.55, this.V.z);
    }

    this.bob.position.copy(this.bp);

    const inWater = (
      this.state === 'wait' ||
      this.state === 'approach' ||
      this.state === 'bite' ||
      this.state === 'bite_pause' ||
      this.state === 'suspicious' ||
      this.state === 'escape' ||
      this.state === 'reel'
    );

    if (inWater) {
      const sampleDist = 0.35;
      const bx = this.bp.x;
      const bz = this.bp.z;
      const h0 = waveHeightAt(bx, bz);
      const hFwd = waveHeightAt(bx, bz + sampleDist);
      const hRight = waveHeightAt(bx + sampleDist, bz);

      const targetPitch = Math.atan2(hFwd - h0, sampleDist);
      const targetRoll = -Math.atan2(hRight - h0, sampleDist);

      const kTilt = Math.min(1, dt * 10);
      this.bobPitch += (targetPitch - this.bobPitch) * kTilt;
      this.bobRoll += (targetRoll - this.bobRoll) * kTilt;

      this.bob.rotation.set(this.bobPitch, 0, this.bobRoll, 'ZXY');
    } else {
      this.bobPitch += (0 - this.bobPitch) * Math.min(1, dt * 6);
      this.bobRoll += (0 - this.bobRoll) * Math.min(1, dt * 6);
      this.bob.rotation.set(this.bobPitch, 0, this.bobRoll);
    }

    this.localFishPos.copy(this.bp);
    cam.worldToLocal(this.localFishPos);

    if (this.state === 'reel') {
      const fishRelAngle = Math.atan2(this.localFishPos.x, -this.localFishPos.z);
      const pullRatio = Math.max(0.35, Math.min(1, this.tension * 1.2));
      const targetLateral = clamp(fishRelAngle * pullRatio, -0.65, 0.65);
      this.lateral += (targetLateral - this.lateral) * Math.min(1, dt * 7);
    } else {
      this.lateral += (0 - this.lateral) * Math.min(1, dt * 4);
    }
    this.shake = 0;

    const kb = 1.15 - 0.08 * this.currentRodIdx;
    let tb = 0, ta = S.r ? 0.62 : 0.52;

    if (this.state === 'charge') {
      tb = -this.power * 0.55;
      ta = (S.r ? 0.62 : 0.52) + this.power * 0.55;
    } else if (this.state === 'reel') {
      tb = 0.15 + this.tension * 0.85 * kb * (0.6 + 0.7 * Math.min(1.5, Math.sqrt(ld)));
      ta = S.r ? 0.78 : 0.70;
    } else if (this.state === 'bite') {
      tb = 0.10;
    } else if (this.state === 'approach' || this.state === 'bite_pause' || this.state === 'suspicious') {
      tb = 0.02;
    } else if (this.state === 'escape') {
      tb = 0.06;
    } else if (this.state === 'cast' && this.castTimer < 0.3) {
      ta = S.r ? 0.28 : 0.24;
    } else if (this.state === 'catch') {
      const ldCatch = Math.min(2.0, Math.sqrt(ld));
      tb = 0.12 + 0.50 * kb * ldCatch;
      ta = (S.r ? 1.18 : 1.08) - 0.08 * ldCatch;
    }

    this.flick = Math.max(0, this.flick - dt * 2.2);
    tb += this.flick * 0.9;

    const stiffness = 14 + this.currentRodIdx * 10;
    const damping = 1.8 + this.currentRodIdx * 0.6;
    
    const acceleration = stiffness * (tb - this.bend) - damping * this.bendVelocity;
    this.bendVelocity += acceleration * dt;
    this.bend += this.bendVelocity * dt;

    this.rodAngle += (ta - this.rodAngle) * Math.min(1, dt * (this.state === 'cast' ? 16 : 7));

    this.segs.forEach(j => {
      j.rotation.x = -(this.bend * 1.17 + 0.15) * j.userData.w;
      if (j.userData.z0 === undefined) j.userData.z0 = j.rotation.z;
      j.rotation.z = j.userData.z0 - this.lateral * (0.35 + this.tension) * 0.8 * j.userData.w;
    });

    if (this.rod) {
      this.rod.rotation.set(
        this.rodAngle - PI / 2,
        Math.max(-0.6, Math.min(0.6, 0.1 + (this.lag - this.yaw) * 0.9 - this.lateral * (0.1 + 0.25 * this.tension))),
        0
      );
      this.rod.position.y = S.r ? -0.14 : -0.22;
    }

    if (this.btnLeftHold) {
      this.mx += (-1.0 - this.mx) * Math.min(1, dt * 10.0);
    } else if (this.btnRightHold) {
      this.mx += (1.0 - this.mx) * Math.min(1, dt * 10.0);
    } else {
      this.mx += (0 - this.mx) * Math.min(1, dt * 1.8);
    }
    this.my += (0 - this.my) * Math.min(1, dt * 1.8);

    this.E.set(this.bp.x, this.bp.y + 0.07, this.bp.z);
    this.setLine(
      this.state === 'reel' ? (1 - this.tension) * 0.8 :
      this.state === 'catch' ? Math.max(0.01, 0.04 / (1 + 2.5 * ld)) :
      (this.state === 'wait' || this.state === 'approach' || this.state === 'bite' || this.state === 'bite_pause' || this.state === 'suspicious' || this.state === 'escape') ? 0.5 : 0.1
    );

    if (this.showObj) {
      this.animProg += dt;
      const o = this.showObj.userData.o;
      const k = Math.min(1, this.animProg * 4);
      const scScale = this.showObj.userData.s * k * (2 - k);

      const isCatch = this.state === 'catch';
      const inWater = this.state === 'approach' || this.state === 'bite' || this.state === 'bite_pause' || this.state === 'suspicious' || this.state === 'reel' || this.state === 'escape';
      const weightHangOffset = 0.12 * Math.min(2.0, Math.sqrt(ld));
      
      if (this.hang && this.state !== 'approach' && this.state !== 'suspicious' && this.state !== 'bite_pause' && this.state !== 'escape') {
        this.hang.position.set(0, inWater ? -0.65 : (-0.32 - weightHangOffset), 0);
      }

      this.hangVert += ((isCatch ? 1 : 0) - this.hangVert) * Math.min(1, dt * 5);
      this.showObj.scale.setScalar(scScale);
      
      this.showObj.position.x = -o.S.L * scScale * 0.48;
      this.showObj.visible = true;
      if (this.hk) this.hk.rotation.z = this.hangVert * PI / 2;

      const isRunning = this.fish && this.fish.ph === 2;
      const thrashRoll = (inWater && isRunning) ? Math.sin(this.animProg * 14) * 0.15 * (this.fish ? this.fish.sta : 1) : 0;
      
      if (this.hang) {
        this.hang.rotation.set(
          0,
          this.fishYaw * (1 - this.hangVert) + this.hangVert * 0.4,
          thrashRoll * (1 - this.hangVert)
        );
      }

      if (inWater) {
        if (this.state === 'escape') {
          swim(o, this.animProg * 7.5, 3.6, 1.8, 0);
        } else if (this.state === 'approach') {
          swim(o, this.animProg * 2.4, 0.95, 0.55, 0.12);
        } else if (this.state === 'suspicious') {
          swim(o, this.animProg * 1.5, 0.65, 0.40, 0.08);
        } else if (this.state === 'bite' || this.state === 'bite_pause') {
          swim(o, this.animProg * 5.0, 2.0, 1.0, 0);
        } else if (isRunning) {
          const fightSpeed = (1.4 + 0.6 * (this.fish ? this.fish.str : 1)) * (0.6 + 0.4 * (this.fish ? this.fish.sta : 1));
          const fightAmp = 1.3 * (0.5 + 0.5 * (this.fish ? this.fish.sta : 1));
          const fightTurn = this.fish && this.fish.fd ? this.fish.fd * 0.8 : 0;
          swim(o, this.animProg * 3.6, fightSpeed, fightAmp, fightTurn);
        } else {
          const tiredSpeed = 0.9 * (0.4 + 0.6 * (this.fish ? this.fish.sta : 0.5));
          const tiredAmp = 0.6 * (0.4 + 0.6 * (this.fish ? this.fish.sta : 0.5));
          swim(o, this.animProg * 2.2, tiredSpeed, tiredAmp, Math.sin(this.animProg * 0.5) * 0.2);
        }
      } else if (isCatch) {
        const burst = Math.pow(Math.max(0, Math.sin(this.showTime * 2.0)), 3.0);
        const twitchFreq = 7.0 + burst * 15.0;
        const twitchAmp = 0.08 + burst * 0.45;
        const decay = Math.max(0, 1.0 - this.showTime * 0.08);
        
        const twitch = Math.sin(this.showTime * twitchFreq) * twitchAmp * decay;
        
        if (o.pv) {
          o.pv.forEach((p: THREE.Object3D, i: number) => {
            const segRatio = i / (o.pv.length || 1);
            p.rotation.y = twitch * segRatio;
          });
        }
        if (o.tl) o.tl.rotation.y = twitch * 1.8;
        if (o.rip) {
          o.rip.forEach(([m]: [THREE.Mesh, number]) => { m.rotation.x = Math.abs(twitch) * 0.3; });
        }
        if (o.pf) {
          o.pf.forEach(([h, s]: [THREE.Object3D, number]) => {
            h.rotation.x = s * (PI / 2 + 0.25 + Math.abs(twitch) * 0.5);
          });
        }
        if (o.jv) o.jv.rotation.z = -0.08 + twitch * 0.3;
      } else {
        if (o.pv) o.pv.forEach((p: THREE.Object3D) => { p.rotation.y = 0; });
        if (o.tl) o.tl.rotation.y = 0;
        if (o.rip) o.rip.forEach(([m]: [THREE.Mesh, number]) => { m.rotation.x = 0; });
        if (o.pf) o.pf.forEach(([h, s]: [THREE.Object3D, number]) => { h.rotation.x = s * (PI / 2 + 0.25); });
        if (o.jv) o.jv.rotation.z = -0.1;
      }
    }

    this.statusTimer -= dt;
    this.updateHUD();

    this.pressed = 0;
  }

  public updateHUD(): void {
    const isReelFight = this.equipped && this.state === 'reel' && this.fish;
    const isRunning = isReelFight && this.fish.ph === 2;
    const fd = isRunning ? (this.fish.fd || 0) : 0;

    const boxLateral = document.getElementById('fishing-box-lateral');
    if (boxLateral) {
      boxLateral.style.display = isReelFight ? 'block' : 'none';
    }

    const boxTension = document.getElementById('fishing-box-tension');
    if (boxTension) {
      boxTension.style.display = isReelFight ? 'block' : 'none';
    }

    if (this.ui.pwb) {
      if (isReelFight) {
        this.ui.pwb.style.opacity = '1';
        if (this.ui.pwf) {
          if (isRunning && fd !== 0) {
            const pullIntensity = Math.min(1, Math.abs(fd) * 0.9 + 0.1);
            const halfWidth = pullIntensity * 50;
            if (fd < 0) {
              this.ui.pwf.style.left = `${50 - halfWidth}%`;
              this.ui.pwf.style.width = `${halfWidth}%`;
            } else {
              this.ui.pwf.style.left = '50%';
              this.ui.pwf.style.width = `${halfWidth}%`;
            }
          } else {
            this.ui.pwf.style.left = '50%';
            this.ui.pwf.style.width = '0%';
          }
        }
      } else {
        this.ui.pwb.style.opacity = '0';
        if (this.ui.pwf) {
          this.ui.pwf.style.left = '50%';
          this.ui.pwf.style.width = '0%';
        }
      }
    }

    if (this.ui.tnb) {
      this.ui.tnb.style.opacity = isReelFight ? '1' : '0';
      if (this.ui.tnf) {
        this.ui.tnf.style.width = (this.tension * 100) + '%';
        this.ui.tnf.style.background = this.tension > 0.8
          ? '#e0553a'
          : 'linear-gradient(#ffd86e 0 50%, #e0a02a 50%)';
      }

      const tnVal = document.getElementById('fishing-tn-val');
      if (tnVal) {
        tnVal.textContent = isReelFight ? Math.round(this.tension * 100) + '%' : '0%';
        tnVal.style.color = this.tension > 0.8 ? '#e0553a' : 'var(--cr)';
      }
    }

    if (this.ui.btnAction && this.ui.btnLabel && this.ui.btnIcon) {
      const STAGE_CONFIG: Record<string, { icon: string; label: string }> = {
        charge: { icon: '⚡', label: 'FORÇA' },
        wait: { icon: '🌊', label: 'AGUARDE' },
        approach: { icon: '👀', label: 'ATENTO' },
        bite_pause: { icon: '👀', label: 'ATENTO' },
        bite: { icon: '❗', label: 'FISGAR!' },
        suspicious: { icon: '?', label: 'DESCONFIADO' },
        escape: { icon: '💨', label: 'FUGIU' },
        reel: { icon: '🔄', label: 'RECOLHER' },
        catch: { icon: '⭐', label: 'COLETAR' },
        default: { icon: '🎣', label: 'LANÇAR' }
      };

      const cfg = STAGE_CONFIG[this.state] || STAGE_CONFIG.default;
      this.ui.btnIcon.textContent = cfg.icon;
      this.ui.btnLabel.textContent = cfg.label;

      if (this.state === 'bite') {
        this.ui.btnAction.style.setProperty('--bg', 'linear-gradient(#ff6e6e 0 34%, #e03a3a 34% 67%, #a82020 67%)');
      } else {
        this.ui.btnAction.style.removeProperty('--bg');
      }
    }

    const isTouchDev = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;

    if (this.ui.btnLeft) {
      const showLeft = isTouchDev && isRunning && fd === 1;
      this.ui.btnLeft.classList.toggle('visible', showLeft);
      this.ui.btnLeft.classList.toggle('pulse', showLeft && !this.btnLeftHold);
    }

    if (this.ui.btnRight) {
      const showRight = isTouchDev && isRunning && fd === -1;
      this.ui.btnRight.classList.toggle('visible', showRight);
      this.ui.btnRight.classList.toggle('pulse', showRight && !this.btnRightHold);
    }
  }
}

export const fishingSystem = new FishingSystem();
if (typeof window !== 'undefined') {
  (window as any).fishingSystem = fishingSystem;
}
