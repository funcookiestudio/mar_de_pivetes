import * as THREE from 'three';
import { cam, worldScene } from '../../core/renderer';
import { windState, cameraState, GAME, shipState, BACKPACK_SIZE } from '../../core/state';
import { saveDiscoveredSpecies } from '../../core/discoveredSpecies';
import { spawnSplash, spawnRipple } from '../weather';
import { SPC, buildFish } from '../fish';
import { Audio } from '../../core/audio';
import { disposeObject3D } from '../../core/disposeObject';
import { setupInputs } from './inputs';
import { T } from './materials';
import { updateReel } from './reelState';
import { buildRod, buildBobber } from './rodModel';
import { updateRodPose } from './rodPose';
import { FishingHaptics, VIBE } from './haptics';
import { onRebase } from '../../core/rebaseCore';
import { RODS, CAP, FS, TIER, POLE, fmtWeight } from './rods';
import { updateIdle, updateCharge, updateCast, updateWait, updateApproach, updateBite, updateBitePause, updateSuspicious, updateEscape, updateCatch, type FrameCtx } from './states';

const FULL_MSG = '⚠️ Mochila cheia! Descarte um peixe em Inventário → Mochila.';

export class FishingSystem {
  public equipped = false;
  public currentRodIdx = 0; // Cana crua por padrão
  public rod: THREE.Group | null = null;
  /** Remove os listeners de entrada ligados por `setupInputs`. */
  public inputsCleanup: (() => void) | null = null;
  public segs: THREE.Group[] = [];
  public guides: THREE.Mesh[] = [];
  public tip: THREE.Object3D | null = null;
  public spool: THREE.Group | THREE.Object3D | null = null;
  public crank: THREE.Group | THREE.Object3D | null = null;

  // Linha de pesca curva
  public GMAX = 5;
  public NL = 22;
  public lp = new Float32Array((this.GMAX + 2 + this.NL) * 3);
  public lg = new T.BufferGeometry();
  public line: THREE.Line;

  // Boia de cortiça, pena e anzol
  public bob: THREE.Group;
  public quill: THREE.Group | null = null;
  public hang: THREE.Group | null = null;
  public hk: THREE.Group | null = null;

  // Vetores de cálculo da linha
  public V = new T.Vector3();
  public T = new T.Vector3();
  public E = new T.Vector3();
  public from = new T.Vector3();
  public to = new T.Vector3();
  public bp = new T.Vector3();
  public pbp = new T.Vector3();
  public castDir = new T.Vector3();
  public camWorldPos = new T.Vector3();
  public fishPos = new T.Vector3();
  public localFishPos = new T.Vector3();
  public catchFrom: THREE.Vector3 | null = null;

  // Cache de modelos de peixes para a ponta do anzol
  public fishCache: Record<number, any> = {};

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

  /** Posição do navio no quadro anterior, para a isca acompanhar o casco (ver `followShip`). */
  private lastShipX = NaN;
  private lastShipZ = NaN;

  /**
   * Analógico da briga (toque): vetor do polegar no disco unitário, x para a direita e y para baixo. Enquanto
   * `stickActive`, a mira/resistência da vara (`mx`, `my`) segue esse vetor; sem ele, segue o mouse.
   */
  /** Vibração da pesca (ver `haptics.ts`); usa o relógio da pesca em segundos (`clock`). */
  public haptics = new FishingHaptics((p) => this.buzz(p));
  public clock = 0;
  public stickActive = false;
  public stickX = 0;
  public stickY = 0;
  /** Botão de ação da tela segurado com o dedo ou o mouse (o Espaço não conta). */
  public btnActionHold = false;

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

  /** Liga os controles. Pode ser chamado de novo: antes remove os listeners anteriores. */
  public init(): void {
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

  public buildBobber(): void {
    buildBobber(this);
  }

  public buildRod(k: number): void {
    buildRod(this, k);
  }

  public setLine(sag: number): void {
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

  public getFishModel(speciesIdx: number): any {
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
      // Linha fixa: a boia cai logo além da ponta da vara (antes ia até 7,8 m, como se houvesse molinete).
      this.castDist = POLE.tip + POLE.reachMin + this.power * (POLE.reachMax - POLE.reachMin);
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
      this.haptics.event(VIBE.hook, this.clock);
      if (!this.showObj) this.attach(f);
      this.say('BRIGUE COM O PEIXE!', 1.5);
    } else {
      this.timer = 2 + Math.random() * 4;
    }
  }

  /**
   * Soltou o botão recolhendo a linha sem peixe: a isca fica onde parou e volta a esperar mordida.
   * Antes o estado ficava "recolhendo" até trazer a linha toda, e nenhum peixe vinha.
   */
  public resumeWaiting(): void {
    Audio.reelStop(false);
    this.to.set(this.fishPos.x, 0, this.fishPos.z);
    cam.getWorldPosition(this.camWorldPos);
    this.castDist = Math.hypot(this.to.x - this.camWorldPos.x, this.to.z - this.camWorldPos.z);
    this.tension = 0;
    this.state = 'wait';
    this.timer = 2.5 + Math.random() * 3;
    this.say('Isca no lugar. Aguarde a mordida...', 2.0);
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
      this.haptics.event(VIBE.escape, this.clock);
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
    this.haptics.event(VIBE.snap, this.clock);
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
    this.haptics.event(VIBE.catch, this.clock);
    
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
    this.say(GAME.backpack.length >= BACKPACK_SIZE ? FULL_MSG : 'FISGADO! Toque para coletar.', 5);
  }

  public collectFish(): void {
    if (!this.fish) return;
    
    if (GAME.backpack.length >= BACKPACK_SIZE) {
      this.say(FULL_MSG, 3);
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
      saveDiscoveredSpecies(GAME.discoveredSpecies);
      this.say(`✨ NOVO REGISTRO: ${item.name}!`, 3.5);
    } else {
      this.say(`${item.name} (${fmtWeight(item.weight)}) guardado!`, 2.5);
    }
    
    this.playSfx('catch');
    this.haptics.event(VIBE.collect, this.clock);
    
    this.detach();
    this.fish = null;
    this.state = 'idle';
  }

  /**
   * A isca acompanha o navio (pesca de corrico): boia, peixe e pontos do lançamento andam junto com o casco.
   * Sem isso a isca ficava parada no mundo e, com o navio andando, saía do alcance e não dava para recolher.
   * Só a translação conta; a rotação do casco é lenta e não muda a briga.
   */
  public followShip(dx: number, dz: number): void {
    this.to.x += dx;
    this.to.z += dz;
    this.fishPos.x += dx;
    this.fishPos.z += dz;
    this.from.x += dx;
    this.from.z += dz;
    if (this.catchFrom) {
      this.catchFrom.x += dx;
      this.catchFrom.z += dz;
    }
  }

  /** Rebase do quadro local (core/rebase.ts): a isca e a linha andam com o mundo, e o navio "anda" o mesmo no cache. */
  public rebase(dx: number, dz: number): void {
    this.followShip(-dx, -dz);
    this.bp.x -= dx;
    this.bp.z -= dz;
    this.pbp.x -= dx;
    this.pbp.z -= dz;
    this.lastShipX -= dx;
    this.lastShipZ -= dz;
  }

  /** Liga o motor de vibração do celular; ignorado onde não existe (os momentos e padrões ficam em `haptics.ts`). */
  public buzz(pattern: number | readonly number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
    } catch {
      // alguns navegadores bloqueiam fora de um gesto do usuário
    }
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
    this.haptics.reset();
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

    document.body.classList.add('fishing-equipped');
    window.dispatchEvent(new Event('rod-equipped'));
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
    this.stickActive = false;
    this.stickX = this.stickY = 0;
    this.btnActionHold = false;
    this.line.visible = false;
    this.bob.visible = false;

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

  public setupInputs(): void {
    this.disposeInputs();
    this.inputsCleanup = setupInputs(this);
  }

  public disposeInputs(): void {
    this.inputsCleanup?.();
    this.inputsCleanup = null;
  }

  /** Remove tudo que este sistema pendurou na câmera e na cena e solta seus listeners. */
  public dispose(): void {
    this.disposeInputs();
    this.unequip();
    if (this.rod) {
      cam.remove(this.rod);
      disposeObject3D(this.rod, { materials: false }); // materiais da vara são compartilhados
      this.rod = null;
    }
    worldScene.remove(this.line, this.bob);
    disposeObject3D(this.line);
    disposeObject3D(this.bob, { materials: false });
  }

  public update(dt: number, t: number): void {
    this.clock = t;
    const shipDx = shipState.px - this.lastShipX;
    const shipDz = shipState.pz - this.lastShipZ;
    this.lastShipX = shipState.px;
    this.lastShipZ = shipState.pz;
    if (!this.equipped) return;
    // Ignora o primeiro quadro (NaN) e saltos de teletransporte (reinício do mundo).
    if (Math.hypot(shipDx, shipDz) < 5) this.followShip(shipDx, shipDz);

    const S = RODS[this.currentRodIdx];
    const ld = this.fish ? this.fish.w / CAP[this.currentRodIdx] : 0;
    const k5 = Math.min(1, dt * 5);

    this.yaw += (0.7 * Math.tanh(-this.mx * 1.3 / 0.7) - this.yaw) * k5;
    this.pitch += (-this.my * 0.3 - 0.04 - this.pitch) * k5;
    this.lag += (this.yaw - this.lag) * Math.min(1, dt * 6);

    const c: FrameCtx = { dt, t, S, ld, k5 };

    // MÁQUINA DE ESTADOS DE PESCA
    switch (this.state) {
      case 'idle':
        updateIdle(this, c);
        break;
      case 'charge':
        updateCharge(this, c);
        break;
      case 'cast':
        updateCast(this, c);
        break;
      case 'wait':
        updateWait(this, c);
        break;
      case 'approach':
        updateApproach(this, c);
        break;
      case 'bite':
        updateBite(this, c);
        break;
      case 'bite_pause':
        updateBitePause(this, c);
        break;
      case 'suspicious':
        updateSuspicious(this, c);
        break;
      case 'escape':
        updateEscape(this, c);
        break;
      case 'reel':
        updateReel(this, c);
        break;
      case 'catch':
        updateCatch(this, c);
        break;
    }

    updateRodPose(this, c);

    this.statusTimer -= dt;

    this.pressed = 0;
  }
}


/**
 * Instância atual do sistema de pesca. É uma ligação viva do ES: quem importa `fishingSystem` passa a ver a nova
 * instância depois de `recreateFishingSystem()`.
 */
export let fishingSystem = new FishingSystem();
onRebase((dx, dz) => fishingSystem.rebase(dx, dz));
exposeForDebug();

/** Descarta a instância atual (listeners, objetos da cena e da câmera) e cria uma nova. */
export function recreateFishingSystem(): FishingSystem {
  fishingSystem.dispose();
  fishingSystem = new FishingSystem();
  exposeForDebug();
  return fishingSystem;
}

function exposeForDebug(): void {
  if (typeof window !== 'undefined') (window as unknown as { fishingSystem: FishingSystem }).fishingSystem = fishingSystem;
}
