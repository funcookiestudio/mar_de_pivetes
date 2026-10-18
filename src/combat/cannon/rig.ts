/**
 * rig.ts — Controlador e montagem do canhão (CannonRig).
 * Separação estrita mount (navio) vs world (mundo). dt limitado a 0.05s.
 */

import * as THREE from 'three';
import { CannonLevelConfig, LV } from './levels';
import { AMMO } from './ammo';
import { BallisticsEnv, BAL, DEFAULT_BALLISTICS_ENV, launch, sim, TrajectorySimulation } from './ballistics';
import { make, CannonModel } from './model';
import { CannonBall, CannonHitResult, HitCallback, DamageCallback, LandCallback, createBallMesh, removeBallFromWorld, stepCannonBall } from './projectiles';
import { FXSystem } from './fx';
import { playCannonSound } from './sfx';

/** Escala do canhão no navio (a mesma de `CANNON_SCALE`), para as balas dos outros terem o mesmo tamanho. */
const CANNON_SHOT_SCALE = 0.72;

export type ShotCallback = (rig: CannonRig) => void;

export interface CannonRigOptions {
  mount: THREE.Object3D; world: THREE.Scene; env?: BallisticsEnv;
  level?: number; ammo?: number; charge?: number; elev?: number; az?: number;
  hit?: HitCallback | null; onDamage?: DamageCallback | null; onLand?: LandCallback | null; onShot?: ShotCallback | null;
}

interface SmokePuff { m: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>; s: number; v: THREE.Vector3; t: number; life: number; }

export class CannonRig {
  public mount: THREE.Object3D; public world: THREE.Scene; public env: BallisticsEnv; public fx: FXSystem;
  public root = new THREE.Group(); public yaw = new THREE.Group();
  public level = 0; public ammo = 0; public charge = 1; public elev = 15; public az = 0;
  public reload = 0; public rtot = 1; public progress = 1; public stageName = '';
  public hit: HitCallback | null = null; public onDamage: DamageCallback | null = null;
  public onLand: LandCallback | null = null; public onShot: ShotCallback | null = null;
  public readonly balls: CannonBall[] = [];
  private readonly puffs: SmokePuff[] = [];
  private acc = 0; private recT = 9; private kick = 9; private flash = 0;
  private G!: THREE.Group; private B!: THREE.Group; private Lb!: THREE.Group; private WH: THREE.Group[] = []; private rod!: THREE.Mesh;
  private flGeo = new THREE.IcosahedronGeometry(0.35, 0); private flMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  private fl = new THREE.Mesh(this.flGeo, this.flMat); private pg = new THREE.IcosahedronGeometry(0.18, 0);
  private ballM = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.6, metalness: 0.3, flatShading: true });
  private rodGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6); private rodMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1f, roughness: 0.9, flatShading: true });

  constructor(opts: CannonRigOptions) {
    this.mount = opts.mount; this.world = opts.world;
    this.env = opts.env || DEFAULT_BALLISTICS_ENV;
    this.fx = new FXSystem(this.world, this.env);
    this.root.name = 'cannon_rig_root'; this.yaw.name = 'cannon_rig_yaw';
    this.root.add(this.yaw); this.mount.add(this.root);
    Object.assign(this, opts);
    this.fl.visible = false; this.world.add(this.fl);
    this.setLevel(this.level);
  }

  /** Mostra ou esconde a fumaça, as faíscas e os respingos vivos deste canhão (chave "Efeitos" do painel de FPS). */
  public setFxVisible(v: boolean): void {
    for (const p of this.puffs) p.m.visible = v;
    this.fx.setVisible(v);
  }

  /** Amostras (fora da cena) do que só nasce no tiro: balas, fumaça, faíscas e respingos (ver `fx.warmupSamples`). */
  public warmupSamples(): THREE.Object3D[] {
    const u = this.k, br = this.c.br;
    return [
      createBallMesh(0, u, br, false, this.ballM),
      createBallMesh(1, u, br, false, this.ballM),
      createBallMesh(0, u, br, true, this.ballM),
      new THREE.Mesh(this.pg, new THREE.MeshStandardMaterial({ color: 0xcfcfcf, transparent: true, opacity: 0.7, flatShading: true })),
      new THREE.Mesh(this.rodGeo, this.rodMat),
      ...this.fx.warmupSamples(),
    ];
  }

  public get c(): CannonLevelConfig { return LV[this.level] || LV[0]; }
  public get k(): number { return this.root.getWorldScale(new THREE.Vector3()).x; }

  public setLevel(i: number): void {
    this.level = i; const c = this.c;
    if (this.G) this.yaw.remove(this.G);
    const m: CannonModel = make(c);
    this.G = m.group; this.B = m.barrel; this.Lb = m.tube; this.WH = m.wheels;
    this.G.scale.setScalar(c.u); this.yaw.add(this.G);
    if (!this.rod) { this.rod = new THREE.Mesh(this.rodGeo, this.rodMat); this.rod.rotation.z = Math.PI / 2; }
    this.rod.visible = false; this.B.add(this.rod);
    this.aim(this.elev, this.az);
  }

  public aim(elevationDeg: number, azimuthDeg: number): void {
    this.elev = elevationDeg; this.az = azimuthDeg;
    this.B.rotation.z = (elevationDeg * Math.PI) / 180;
    this.yaw.rotation.y = (azimuthDeg * Math.PI) / 180;
  }

  public launchW(sv?: THREE.Vector3 | number) {
    const l = launch(this.c, this.charge, this.ammo, this.elev, this.az, 0);
    this.root.updateWorldMatrix(true, true);
    const p = this.root.localToWorld(l.p.clone()), d = l.d.clone().transformDirection(this.root.matrixWorld), vn = l.vn;
    const shipV = typeof sv === 'number' ? new THREE.Vector3(0, 0, sv) : (sv || new THREE.Vector3());
    return { p, d, vn, v: d.clone().multiplyScalar(vn).add(shipV) };
  }

  public preview(sv?: THREE.Vector3 | number): TrajectorySimulation {
    const lw = this.launchW(sv);
    return sim(lw.p.clone(), lw.v.clone(), AMMO[this.ammo].cd, this.env);
  }

  public fire(sv?: THREE.Vector3 | number): boolean {
    if (this.reload > 0) return false;
    const c = this.c, am = AMMO[this.ammo], l = this.launchW(sv), n = am.pel || 1, u = c.u * this.k;
    const side = new THREE.Vector3().crossVectors(l.d, BAL.UP).normalize(), gs = () => Math.random() + Math.random() - 1;
    for (let i = 0; i < n; i++) {
      const v = l.v.clone(), e = ((c.disp + (am.cone || 0)) * Math.PI) / 180;
      if (n > 1) v.multiplyScalar(0.95 + Math.random() * 0.1);
      v.applyAxisAngle(BAL.UP, gs() * e); v.applyAxisAngle(side, gs() * e);
      const m = createBallMesh(this.ammo, u, c.br, n > 1, this.ballM);
      m.position.copy(l.p); this.world.add(m);
      this.balls.push({ m, p: l.p.clone(), v, o: l.p.clone(), t: 0, s: u, am: this.ammo, cd: am.cd, dano: c.dano, vn: l.vn, hits: new Set(), bounce: 0, chain: this.ammo === 1, pel: n > 1 });
    }
    this.recT = 0; this.kick = 0; this.reload = this.rtot = c.rec * am.rec;
    playCannonSound('boom', this.level);
    this.muzzle(l.p, l.d, u);
    const vp = this.B.localToWorld(new THREE.Vector3(-0.45 * c.cx, 0.2 * c.br, 0));
    for (let i = 0; i < 6; i++) this.fx.spark(vp, FXSystem.rv(3).add(new THREE.Vector3(0, 2, 0)), 0xffd27a, 0.05 * u, 0.5, 6);
    if (this.onShot) this.onShot(this);
    return true;
  }

  /**
   * Bala disparada por outro jogador (multiplayer): sem o canhão, só a bala, o clarão e a fumaça na boca (`p`), com a
   * velocidade `v` que ele mandou. O som só se `audible`.
   */
  public fireAt(p: THREE.Vector3, v: THREE.Vector3, ammo: number, audible: boolean): void {
    const c = this.c, am = AMMO[ammo] ?? AMMO[0], u = c.u * CANNON_SHOT_SCALE;
    const m = createBallMesh(ammo, u, c.br, false, this.ballM);
    m.position.copy(p); this.world.add(m);
    this.balls.push({ m, p: p.clone(), v: v.clone(), o: p.clone(), t: 0, s: u, am: ammo, cd: am.cd, dano: c.dano, vn: v.length(), hits: new Set(), bounce: 0, chain: ammo === 1, pel: false });
    if (audible) playCannonSound('boom', this.level);
    this.muzzle(p, v.clone().normalize(), u);
  }

  /** Clarão e fumaça na boca do cano. */
  private muzzle(p: THREE.Vector3, d: THREE.Vector3, u: number): void {
    this.flash = 1;
    this.fl.position.copy(p).addScaledVector(d, 0.25 * u);
    for (let i = 0; i < 10; i++) {
      const pm = new THREE.Mesh(this.pg, new THREE.MeshStandardMaterial({ color: 0xcfcfcf, transparent: true, opacity: 0.7, flatShading: true }));
      pm.position.copy(p).addScaledVector(d, 0.1); this.world.add(pm);
      this.puffs.push({ m: pm, s: u, v: d.clone().multiplyScalar((1.5 + Math.random() * 3) * u).add(FXSystem.rv(0.8)), t: 0, life: 1.8 });
    }
  }

  public update(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05), c = this.c, k = this.k;
    this.acc += dt;
    while (this.acc >= BAL.DT) {
      this.acc -= BAL.DT;
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const res = stepCannonBall(this.balls[i], { env: this.env, world: this.world, fx: this.fx, k: this.k, hit: this.hit, onDamage: this.onDamage, onLand: this.onLand });
        if (res !== 'continue') this.balls.splice(i, 1);
      }
    }
    this.reload = Math.max(0, this.reload - dt); this.recT += dt; this.kick += dt;
    const f = 1 - this.reload / this.rtot, ST = ['Limpando', 'Pólvora', 'Bala', 'Socando'];
    this.progress = f; this.stageName = this.reload > 0 ? ST[Math.min(3, Math.floor(f * 4))] : '';
    if (this.reload > 0) {
      const si = Math.min(3, Math.floor(f * 4)), sp = f * 4 - si, x0 = 0.72 * c.cx + 0.5;
      this.rod.visible = si === 0 || si === 3; this.rod.position.x = si === 0 ? x0 - Math.sin(sp * Math.PI) * 0.7 : x0 - sp * 0.65;
    } else { this.rod.visible = false; }
    const rt = this.recT, kt = this.kick;
    this.G.position.x = (rt < 0.12 ? (-0.02 * rt) / 0.12 : -0.02 * Math.pow(Math.max(0, 1 - (rt - 0.12) / 1.8), 2)) * c.u;
    this.Lb.position.x = -(kt < 0.06 ? (0.2 * kt) / 0.06 : 0.2 * Math.pow(Math.max(0, 1 - (kt - 0.06) / 0.7), 2));
    this.WH.forEach((w) => (w.rotation.z = -this.G.position.x / (c.u * 0.2 * c.wr)));
    this.flash -= dt * 8; this.fl.visible = this.flash > 0; this.fl.scale.setScalar(Math.max(0.01, this.flash) * c.u * k);
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]; p.t += dt;
      p.v.x += (this.env.wind.x * 0.3 - p.v.x) * dt * 0.8; p.v.z += (this.env.wind.z * 0.3 - p.v.z) * dt * 0.8; p.v.y += 0.6 * dt * k;
      p.m.position.addScaledVector(p.v, dt); p.m.scale.setScalar((1 + p.t * 1.5) * p.s); p.m.material.opacity = Math.max(0, 0.7 * (1 - p.t / p.life));
      if (p.t > p.life) { this.world.remove(p.m); p.m.material.dispose(); this.puffs.splice(i, 1); }
    }
    this.fx.update(dt);
  }

  /** Rebase do quadro local: balas, fumaça, clarão e efeitos andam com o mundo. */
  public rebase(dx: number, dz: number): void {
    for (const b of this.balls) {
      b.p.x -= dx; b.p.z -= dz; b.o.x -= dx; b.o.z -= dz;
      b.m.position.x -= dx; b.m.position.z -= dz;
    }
    for (const p of this.puffs) { p.m.position.x -= dx; p.m.position.z -= dz; }
    this.fl.position.x -= dx; this.fl.position.z -= dz;
    this.fx.rebase(dx, dz);
  }

  public dispose(): void {
    this.mount.remove(this.root); this.world.remove(this.fl); this.flGeo.dispose(); this.flMat.dispose();
    this.balls.forEach((b) => removeBallFromWorld(this.world, b)); this.balls.length = 0;
    this.puffs.forEach((p) => { this.world.remove(p.m); p.m.material.dispose(); }); this.puffs.length = 0;
    this.pg.dispose(); this.ballM.dispose(); this.rodGeo.dispose(); this.rodMat.dispose(); this.fx.dispose();
  }
}
export type { CannonHitResult };
