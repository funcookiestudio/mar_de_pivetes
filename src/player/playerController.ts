import * as THREE from 'three';
import { clamp, wrapA, D2 } from '../core/math';
import { GC } from '../core/state';
import { ST, INT, PL, CAM, AN, HM, fp, keys, joy, camJoy, VIRTUAL_ANALOGS, GAME, REF } from '../core/state';
import { H, getWaveDisplacement } from '../world/ocean';
import { ILHAS } from '../world/archipelago';
import { SH } from '../ship/ship';
import { cam, cv } from '../core/renderer';
import { spawnRipple, spawnSplash } from '../world/weather';
import { Audio } from '../core/audio';
import { fishingSystem } from '../world/fishing';
import { playerEquipment } from '../ship/playerEquipment';
import { CONTROLS, subscribeControlSettings } from '../core/controlSettings';
import { CANNON_CTRL, ELEV_MAX } from '../combat/cannon/cannonState';
import { adjustAim } from '../combat/cannon/cannonAim';

const T = THREE;
const _v = new T.Vector3();

// Subscribe to control changes for real-time FPV FOV update
subscribeControlSettings((settings) => {
  if (CAM.fpv) {
    cam.fov = settings.fpv.fov ?? 75;
    cam.updateProjectionMatrix();
  }
});

// Anel de mira / seleção holográfico
export const mk = new T.Mesh(
  new T.TorusGeometry(0.2, 0.025, 6, 20),
  new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, fog: false })
);
mk.rotation.x = Math.PI / 2;
mk.visible = false;
SH.ship.add(mk);

// Variáveis de oscilação e hidrodinâmica de natação
let swimStrokePhase = 0;
let swimRoll = 0;
let swimPitch = 0;

// Elementos HUD de interação
const E$ = (id: string) => document.getElementById(id);

export function initHudEventListeners(): void {
  const gb = E$('gb'), gj = E$('gj'), gq = E$('gq'), gdec = E$('gdec'), ginc = E$('ginc');

  if (gb) {
    gb.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      INT.tHold = true;
      try { gb.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gb.onpointerup = gb.onpointercancel = () => { INT.tHold = false; };
  }

  if (gj) {
    gj.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      INT.tJump = true;
      try { gj.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gj.onpointerup = gj.onpointercancel = () => { INT.tJump = false; };
  }

  if (gq) {
    gq.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      INT.tFree = true;
      try { gq.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gq.onpointerup = gq.onpointercancel = () => { INT.tFree = false; };
  }

  if (gdec) {
    gdec.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      INT.tDec = true;
      try { gdec.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gdec.onpointerup = gdec.onpointercancel = () => { INT.tDec = false; };
  }

  if (ginc) {
    ginc.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      INT.tInc = true;
      try { ginc.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    ginc.onpointerup = ginc.onpointercancel = () => { INT.tInc = false; };
  }
}

export function qD(): boolean {
  return !!(keys.KeyQ || INT.tFree);
}

export function hud(): void {
  const pr = E$('pr'), gg = E$('gg'), gl = E$('gl'), gf = E$('gf'), gv = E$('gv'),
        gb = E$('gb'), gq = E$('gq'), gj = E$('gj'), gdec = E$('gdec'), ginc = E$('ginc');

  const isSteeringInFreeCam = !CAM.fpv && GAME.canControl && GAME.state === 'PLAY' && INT.grab && INT.grab.t === 'helm';
  const on = (CAM.fpv || isSteeringInFreeCam) && GAME.canControl && GAME.state === 'PLAY';
  if (!gb) return;

  if (!on) {
    if (gb) gb.classList.remove('on');
    if (gj) gj.classList.remove('on');
    if (pr) pr.classList.remove('on');
    if (gq) gq.classList.remove('on');
    if (gg) gg.classList.remove('on');
    if (gdec) gdec.classList.remove('on');
    if (ginc) ginc.classList.remove('on');
    return;
  }

  if (isSteeringInFreeCam) {
    if (gb) gb.classList.remove('on');
    if (gj) gj.classList.remove('on');
    if (pr) pr.classList.remove('on');
    if (gq) gq.classList.remove('on');
    if (gdec) gdec.classList.remove('on');
    if (ginc) ginc.classList.remove('on');

    if (gg && gl && gf && gv) {
      gg.classList.add('on');
      gl.textContent = 'Leme (Timão)';
      gg.classList.add('r');
      gg.classList.toggle('lim', INT.limHit);
      const t = HM.t;
      gf.style.left = (t < 0 ? 50 + 50 * t : 50) + '%';
      gf.style.width = Math.abs(t) * 50 + '%';
      gv.textContent = Math.round(Math.abs(t) * 100) + '% ' + (t > 0.02 ? 'Estibordo' : t < -0.02 ? 'Bombordo' : 'Reto');
    }
    return;
  }

  gb.textContent = INT.grab ? 'Soltar' : INT.near && INT.near.t === 'ladder' ? 'Escada' : 'Pegar';
  if (gj) {
    gj.textContent = 'Pular';
    gj.classList.toggle('on', on && !INT.grab);
  }
  if (pr) pr.classList.toggle('on', on && !!INT.near && !INT.grab);
  gb.classList.toggle('on', on && !!INT.near && !fishingSystem.equipped);
  if (gq) gq.classList.toggle('on', on && !!INT.grab);
  if (gg) gg.classList.toggle('on', on && !!INT.grab && INT.grab.t !== 'cannon');

  const showDecInc = on && (PL.m === 'climb' || (INT.grab && (INT.grab.t === 'hoist' || INT.grab.t === 'rot' || INT.grab.t === 'anchor')));
  if (gdec && ginc) {
    gdec.classList.toggle('on', showDecInc);
    ginc.classList.toggle('on', showDecInc);
    if (showDecInc) {
      if (PL.m === 'climb') {
        gdec.textContent = 'S';
        ginc.textContent = 'W';
      } else if (INT.grab && INT.grab.t === 'hoist') {
        gdec.textContent = '–';
        ginc.textContent = '+';
      } else if (INT.grab && INT.grab.t === 'rot') {
        gdec.textContent = '←';
        ginc.textContent = '→';
      } else if (INT.grab && INT.grab.t === 'anchor') {
        gdec.textContent = 'Soltar';
        ginc.textContent = 'Içar';
      }
    }
  }

  if (on && INT.near && !INT.grab && pr) {
    pr.textContent = INT.near.label;
  }

  if (on && INT.grab && gl && gf && gv && gg) {
    const it = INT.grab;
    gl.textContent = it.label;
    gg.classList.toggle('r', it.t !== 'hoist' && it.t !== 'anchor' && it.t !== 'cannon');
    gg.classList.toggle('lim', INT.limHit);

    if (it.t === 'hoist') {
      const t = it.sail.t;
      gf.style.left = '0';
      gf.style.width = t * 100 + '%';
      gv.textContent = Math.round(t * 100) + '% Aberta';
    } else if (it.t === 'anchor') {
      gf.style.left = '0';
      gf.style.width = AN.d * 100 + '%';
      gv.textContent = AN.d < 0.05 && AN.t < 0.5
        ? 'Recolhida (Espaço ou S: Baixar)'
        : AN.set
        ? 'Fundeada (W: Içar)'
        : AN.t > 0.5
        ? Math.round(AN.d * 100) + '% Baixando...'
        : Math.round(AN.d * 100) + '% Içando...';
    } else if (it.t === 'helm') {
      const t = HM.t;
      gf.style.left = (t < 0 ? 50 + 50 * t : 50) + '%';
      gf.style.width = Math.abs(t) * 50 + '%';
      gv.textContent = Math.round(Math.abs(t) * 100) + '% ' + (t > 0.02 ? 'Estibordo' : t < -0.02 ? 'Bombordo' : 'Reto');
    } else if (it.t === 'cannon') {
      gf.style.left = '0';
      gf.style.width = (CANNON_CTRL.elevDeg / ELEV_MAX) * 100 + '%';
      gv.textContent = 'Elev ' + Math.round(CANNON_CTRL.elevDeg) + '° · Azim ' + Math.round(CANNON_CTRL.azDeg) + '°';
    } else {
      const t = it.rg.t / it.rg.lim;
      gf.style.left = (t < 0 ? 50 + 50 * t : 50) + '%';
      gf.style.width = Math.abs(t) * 50 + '%';
      gv.textContent = Math.round(it.rg.t / D2) + '°';
    }
  }
}

export function hudMode(msg?: string, gbTxt?: string | null): void {
  const pr = E$('pr'), gb = E$('gb'), gq = E$('gq'), gg = E$('gg'), gj = E$('gj'), gdec = E$('gdec'), ginc = E$('ginc');
  if (!pr || !gb) return;
  pr.textContent = msg || '';
  pr.classList.toggle('on', !!msg);
  gb.textContent = gbTxt || 'Pegar';
  gb.classList.toggle('on', !!gbTxt && !fishingSystem.equipped);
  if (gq) gq.classList.remove('on');
  if (gg) gg.classList.remove('on');
  if (gj) {
    gj.textContent = PL.m === 'climb' ? 'Soltar' : 'Pular';
    const terH = ILHAS && ILHAS.tH ? ILHAS.tH(PL.wx, PL.wz) : -99;
    const onLand = terH >= -0.4;
    const canJump = PL.m === 'ship' || (PL.m === 'swim' && onLand);
    gj.classList.toggle('on', canJump);
  }

  const showDecInc = CAM.fpv && PL.m === 'climb';
  if (gdec && ginc) {
    gdec.classList.toggle('on', showDecInc);
    ginc.classList.toggle('on', showDecInc);
    if (showDecInc) {
      gdec.textContent = 'S';
      ginc.textContent = 'W';
    }
  }
}

export function setFpv(on: boolean, camera: THREE.PerspectiveCamera = cam, domElement: HTMLElement = cv || document.body): void {
  CAM.fpv = on;
  if (on) resetPlayer(camera);
  const fv = E$('fv');
  const hint = E$('hint');
  if (fv) {
    fv.classList.toggle('on', on);
    fv.textContent = on ? 'Voltar à visão livre' : 'Entrar no navio (FPV)';
  }
  if (document.activeElement && (document.activeElement as HTMLElement).blur) {
    (document.activeElement as HTMLElement).blur();
  }

  if (on) {
    INT.grab = null;
    INT.near = null;
    SH.ship.add(camera);
    camera.rotation.order = 'YXZ';
    camera.near = 0.08;
    camera.fov = CONTROLS.fpv.fov ?? 75;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
    if (!isTouch) {
      try {
        domElement.requestPointerLock();
      } catch (_) {}
    }
  } else {
    if (!INT.grab || INT.grab.t !== 'helm') {
      INT.grab = null;
    }
    INT.near = null;
    mk.visible = false;
    hud();
    if (camera.parent) camera.parent.remove(camera);
    camera.rotation.order = 'XYZ';
    camera.near = 0.5;
    camera.fov = 55;
    if (document.pointerLockElement) document.exitPointerLock();
    for (const k in keys) keys[k] = 0;
    joy.id = -1;
    joy.dx = joy.dy = 0;
    INT.tFree = false;
  }
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  if (hint) {
    hint.textContent = on
      ? 'Mouse olha ao redor · WASD mover · Shift correr · E interagir · Espaço pular · V alterna · Esc libera cursor'
      : 'Arraste para girar · role para aproximar · clique no botão FPV para embarcar';
  }
}

export const aimPt = (it: any) =>
  it.t === 'anchor'
    ? it.pos
    : it.t === 'hoist'
    ? it.sail.hr.position
    : it.t === 'helm'
    ? it.pos
    : SH.sails.find((x) => x.rg === it.rg)?.rop[it.k > 0 ? 0 : 1]?.position || it.pos;

export function updInter(dt: number): void {
  if (!INT.grab) {
    let b: any = null, bd = 1.0;
    for (const it of SH.inter) {
      const dx = it.pos.x - fp.x, dz = it.pos.z - fp.z;
      const d = Math.hypot(dx, dz);
      const dot = -Math.sin(fp.yaw) * (dx / (d || 1)) - Math.cos(fp.yaw) * (dz / (d || 1));
      if (d < bd && Math.abs(it.pos.y - fp.y) < 2 && dot > 0.4) {
        bd = d;
        b = it;
      }
    }
    let ld: any = null;
    const s = fp.x < 0 ? -1 : 1;
    const dotL = -Math.sin(fp.yaw) * s;
    const ladObj = SH.ladders.find((l) => l.side === s);
    const isLadAvail = ladObj && (ladObj.unroll > 0.3 || AN.d > 0.1);
    if (isLadAvail && Math.abs(fp.z - 2.1) < 0.9 && Math.abs(fp.x) > 0.7 && fp.y < 0.6 && dotL > 0.4) {
      ld = { t: 'ladder', s, pos: new T.Vector3(s * 1.5, 1, 2.1), label: 'Escada de cordas' };
    }
    INT.near = ld || b;
    if (INT.near && INT.near.t === 'lantern') {
      const lant = SH.lanterns[INT.near.index];
      INT.near.label = (lant.on ? 'Apagar ' : 'Acender ') + 'Lanterna';
    }
  }

  const hold = !!(keys.KeyE || INT.tHold);
  if (hold && !INT.ePrev) {
    if (INT.grab) {
      if (!CAM.fpv && INT.grab.t === 'helm') {
        INT.ePrev = hold;
        return;
      }
      INT.grab = null;
      INT.pX = INT.pY = 0;
    } else if (INT.near) {
      if (INT.near.t === 'ladder') {
        const ladObj = SH.ladders.find((l) => l.side === INT.near.s);
        startClimb(ladObj, false);
        INT.ePrev = hold;
        return;
      }
      if (INT.near.t === 'lantern') {
        const lant = SH.lanterns[INT.near.index];
        lant.on = !lant.on;
        lant.light.intensity = lant.on ? 1.6 : 0;
        lant.mat.emissiveIntensity = lant.on ? 0.9 : 0.05;
        INT.ePrev = hold;
        return;
      }
      INT.grab = INT.near;
      INT.pX = INT.pY = 0;
    }
  }
  INT.ePrev = hold;
  INT.limHit = false;
  mk.visible = !!INT.near;

  if (INT.near) {
    mk.position.copy(INT.near.pos);
    (mk.material as THREE.MeshBasicMaterial).color.set(INT.near.t === 'rot' ? 0xff6a55 : 0xffe08a);
    mk.scale.setScalar(1 + 0.18 * Math.sin(performance.now() * 0.008));
  }

  if (INT.grab) {
    const it = INT.grab;
    const K = (a: string, b: string) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0);
    const f = Math.min(1, dt * 6);
    if (!qD() && it.t !== 'helm' && it.t !== 'anchor' && it.t !== 'cannon') {
      const ap = aimPt(it);
      const dx = ap.x - fp.x, dz = ap.z - fp.z;
      fp.yaw += wrapA(Math.atan2(-dx, -dz) - fp.yaw) * f;
      fp.pit += (Math.atan2(ap.y - (fp.y + 1.65), Math.hypot(dx, dz) + 0.001) - fp.pit) * f;
    }

    if (it.t === 'hoist') {
      const btnVal = (INT.tDec ? -1 : 0) + (INT.tInc ? 1 : 0);
      const v = INT.pY * 0.004 + (K('KeyS', 'KeyW') + K('ArrowDown', 'ArrowUp') + btnVal) * 0.5 * dt;
      const sl2 = it.sail;
      const n = clamp(sl2.t + v, 0, 1);
      INT.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (sl2.t + v)) > 1e-6;
      sl2.t = n;
    } else if (it.t === 'anchor') {
      const dn = keys.KeyS || keys.ArrowDown || joy.dy > 0.5 || INT.tDec || keys.Space;
      const up = keys.KeyW || keys.ArrowUp || joy.dy < -0.5 || INT.tInc;
      if (up) {
        if (AN.t !== 0) {
          AN.t = 0;
          Audio.play('anchor_raise');
        }
        AN.hold = 0;
      } else if (dn) {
        if (AN.t !== 1) {
          AN.t = 1;
          Audio.play('anchor_drop');
        }
        AN.hold = 0;
      }
    } else if (it.t === 'helm') {
      const v = (K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + joy.dx) * 0.5 * dt;
      const n = clamp(HM.t + v, -1, 1);
      INT.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (HM.t + v)) > 1e-6;
      HM.t = n;
    } else if (it.t === 'cannon') {
      const azIn = clamp(K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + joy.dx, -1, 1);
      const elIn = clamp(K('KeyW', 'KeyS') + K('ArrowUp', 'ArrowDown') - joy.dy, -1, 1);
      INT.limHit = adjustAim(dt, azIn, elIn);
    } else {
      const btnVal = (INT.tDec ? -1 : 0) + (INT.tInc ? 1 : 0);
      const g = it.rg;
      const sg = Math.sign(Math.cos(fp.yaw)) || 1;
      const v = sg * (INT.pX * 0.002 + (K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + btnVal) * 0.5 * dt);
      const n = clamp(g.t + v, -g.lim, g.lim);
      INT.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (g.t + v)) > 1e-6;
      g.t = n;
    }
    INT.pX = INT.pY = 0;
  }
  hud();
}

export function updGlow(dt: number, now: number): void {
  const pu = 0.55 + 0.25 * Math.sin(now * 0.008);
  for (const so of SH.sails) {
    const on = !INT.grab ? 0 : INT.grab.t === 'hoist' ? (INT.grab.sail === so ? 'h' : 0) : INT.grab.rg === so.rg ? 'r' : 0;
    for (const g of so.gl) {
      const tg = on && (g.t === 's' || g.t === on) ? 1 : 0;
      g.k += (tg - g.k) * Math.min(1, dt * 10);
      if (g.k < 0.003) g.k = 0;
      const m = g.o.material as THREE.MeshStandardMaterial;
      if (on && tg && m.emissive) m.emissive.copy(GC[on as string]);
      if (m.emissiveIntensity !== undefined) m.emissiveIntensity = g.k * pu;
      if (g.t !== 's') g.o.scale.x = g.o.scale.z = 1 + 1.4 * g.k;
    }
  }
}

export const eEdge = (): boolean => {
  const h = !!(keys.KeyE || INT.tHold), p = h && !INT.ePrev;
  INT.ePrev = h;
  return p;
};

export function resetPlayer(camera?: THREE.PerspectiveCamera): void {
  const was = PL.m;
  PL.m = 'ship';
  PL.air = false;
  PL.vy = 0;
  PL.wet = false;
  if (was !== 'ship') {
    fp.x = 0;
    fp.y = 0.35;
    fp.z = 0.9;
    fp.yaw = Math.PI;
    fp.pit = 0;
  }
  INT.grab = null;
  INT.near = null;
  if (CAM.fpv && camera) SH.ship.add(camera);
  toWorld();
}

export function toWorld(): void {
  SH.ship.updateMatrixWorld(true);
  _v.set(fp.x, fp.y, fp.z);
  SH.ship.localToWorld(_v);
  const curRefX = REF ? REF.x : ST.px;
  const curRefZ = REF ? REF.z : ST.pz;
  PL.wx = curRefX + _v.x;
  PL.wz = curRefZ + _v.z;
  PL.y = _v.y;
}

export function goOverboard(wdx: number, wdz: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  toWorld();
  fp.yaw += ST.hd;
  PL.m = 'swim';
  PL.air = true;
  PL.wet = false;
  if (PL.vy <= 0) PL.vy = 1.2;
  PL.vx = ST.svx + wdx;
  PL.vz = ST.svz + wdz;
  INT.grab = null;
  scene.add(camera);
  camera.rotation.order = 'YXZ';
}

export function startClimb(ladObj: any, fromWater: boolean): void {
  if (ladObj && ladObj.unroll < 0.2 && AN.d < 0.1) return;
  const sh = SH.ship;
  PL.m = 'climb';
  PL.ladder = ladObj;
  PL.s = ladObj.side;
  PL.air = false;
  PL.vy = 0;
  PL.wet = false;
  INT.grab = null;
  const curRefX = REF ? REF.x : ST.px;
  const curRefZ = REF ? REF.z : ST.pz;
  if (fromWater) {
    sh.updateMatrixWorld(true);
    _v.set(PL.wx - curRefX, Math.max(PL.y + 1.65, H(PL.wx, PL.wz) + 0.15), PL.wz - curRefZ);
    sh.worldToLocal(_v);
    PL.cy = clamp(_v.y - 0.65, ladObj.botY, ladObj.topY - 0.2);
  } else {
    PL.cy = ladObj.topY - 0.05;
  }
  fp.yaw = (ladObj.side * Math.PI) / 2;
  fp.pit = 0;
}

export function dropLadder(push: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  const ch = Math.cos(ST.hd), sh = Math.sin(ST.hd), d = PL.s * push;
  PL.vy = 0;
  PL.ladder = null;
  goOverboard(d * ch, -d * sh, camera, scene);
}

export function updClimb(dt: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  if (!GAME.canControl || !PL.ladder) return;
  const lad = PL.ladder, s = PL.s;
  if (lad.unroll < 0.15 && AN.d < 0.1) {
    if (PL.cy >= lad.topY - 0.4) {
      PL.m = 'ship';
      PL.ladder = null;
      fp.x = s * 0.85;
      fp.z = 2.1;
      fp.y = 0.35;
      PL.air = false;
      PL.vy = 0;
    } else {
      dropLadder(0.3, camera, scene);
      return updSwim(dt, camera);
    }
  }
  eEdge();
  const btnVal = (INT.tInc ? 1 : 0) - (INT.tDec ? 1 : 0);
  const up = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy + btnVal, -1, 1);
  PL.cy += up * (keys.ShiftLeft || keys.ShiftRight ? 1.8 : 1.1) * dt;
  PL.cy = clamp(PL.cy, lad.botY - 0.5, lad.topY + 0.5);

  const t = clamp((lad.topY - PL.cy) / (lad.topY - lad.botY), 0, 1);
  const pt = lad.getPt(t, lad.LZ);
  fp.x = pt.x + s * 0.32;
  fp.z = pt.z;
  fp.y = PL.cy - 1;

  SH.ship.updateMatrixWorld(true);
  _v.set(fp.x, fp.y + 1.65, fp.z);
  SH.ship.localToWorld(_v);
  const wH = H(ST.px + _v.x, ST.pz + _v.z);
  if (keys.Space || INT.tJump) {
    dropLadder(0.9, camera, scene);
    return updSwim(dt, camera);
  }
  if (_v.y < wH + 0.12 && up < -0.05) {
    dropLadder(0.3, camera, scene);
    return updSwim(dt, camera);
  }
  if (PL.cy > lad.topY + 0.3) {
    PL.m = 'ship';
    PL.ladder = null;
    fp.x = s * 0.85;
    fp.z = 2.1;
    fp.y = 0.35;
    PL.air = false;
    PL.vy = 0;
  }
  camera.position.set(fp.x, fp.y + 1.65, fp.z);
  camera.rotation.set(fp.pit, fp.yaw, 0);
  if (PL.m === 'climb') hudMode('Escada');
  else hud();
}

export function updSwim(dt: number, camera: THREE.PerspectiveCamera): void {
  if (!GAME.canControl) return;
  const sh = SH.ship, WK = SH.walk;
  sh.updateMatrixWorld(true);
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy,
      r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }

  const terH = ILHAS.tH(PL.wx, PL.wz);
  const onLand = terH >= ILHAS.SEA - 0.4;

  const isSprinting = !!(keys.ShiftLeft || keys.ShiftRight || VIRTUAL_ANALOGS.sprint || Math.hypot(joy.dx, joy.dy) > 0.85);
  const sp = isSprinting ? (onLand ? 3.8 : 2.8) : onLand ? 2.2 : 1.6;
  const sn = Math.sin(fp.yaw), cs = Math.cos(fp.yaw);
  const k = PL.wet ? 1 : 0.25;
  const mvx = (-sn * f + cs * r) * sp * k;
  const mvz = (-cs * f - sn * r) * sp * k;

  if (PL.wet) {
    const d = Math.exp((onLand ? -1.3 : -2.4) * dt);
    PL.vx *= d;
    PL.vz *= d;
  }

  // Deslocamento de correnteza e orbital do mar no nadador
  if (!onLand) {
    const waveDisp = getWaveDisplacement(PL.wx, PL.wz);
    PL.wx += waveDisp.x * 0.14 * dt;
    PL.wz += waveDisp.z * 0.14 * dt;
  }

  const curSwimSpeed = Math.hypot(PL.vx + mvx, PL.vz + mvz);
  PL.speed = onLand ? 0 : curSwimSpeed;

  PL.wx += (PL.vx + mvx) * dt;
  PL.wz += (PL.vz + mvz) * dt;

  const hw = H(PL.wx, PL.wz);
  const curTerH = ILHAS.tH(PL.wx, PL.wz);
  const targetY = onLand ? curTerH : Math.max(curTerH, hw - 1.0);

  if (PL.wet) {
    PL.y += (targetY - PL.y) * Math.min(1, dt * 10);
  } else {
    PL.vy -= 16.0 * dt;
    PL.y += PL.vy * dt;
    if (PL.y <= targetY) {
      PL.y = targetY;
      PL.wet = true;
      PL.vy = 0;
      PL.vx *= 0.35;
      PL.vz *= 0.35;
      if (!onLand) {
        spawnSplash(PL.wx, PL.wz, 18, 1.25);
        spawnRipple(PL.wx, PL.wz, 1.1, 1.5);
        const win = window as any;
        if (win.fishingSystem && win.fishingSystem.playSfx) {
          win.fishingSystem.playSfx('splash');
        }
      }
    }
  }

  if (curTerH >= ILHAS.SEA - 0.4 && PL.wet && (keys.Space || INT.tJump)) {
    PL.vy = 4.2;
    PL.wet = false;
  }

  const curRefX = REF ? REF.x : ST.px;
  const curRefZ = REF ? REF.z : ST.pz;
  _v.set(PL.wx - curRefX, PL.y + 1.6, PL.wz - curRefZ);
  sh.worldToLocal(_v);
  const lz = _v.z, ly = _v.y;
  if (lz > -6.4 && lz < 6.1) {
    const yc = clamp(ly, -1.3, WK.rY(lz)), hullEdge = WK.edge(lz, yc);
    let hwd = hullEdge + 0.3;

    if (Math.abs(lz - 2.1) < 0.8) {
      for (const lad of SH.ladders) {
        if (lad.unroll < 0.2 && AN.d < 0.1) continue;
        const t = clamp((lad.topY - ly) / (lad.topY - lad.botY), 0, 1);
        if (t > lad.unroll + 0.15) continue;
        const pt = lad.getPt(t, lad.LZ);
        if (Math.abs(lz - pt.z) < 0.4) {
          hwd = Math.max(hwd, Math.abs(pt.x) + 0.35);
        }
      }
    }

    if (Math.abs(_v.x) < hwd) {
      _v.x = (_v.x < 0 ? -1 : 1) * hwd;
      sh.localToWorld(_v);
      PL.wx = curRefX + _v.x;
      PL.wz = curRefZ + _v.z;
    }
  }

  const ey = Math.max(PL.y + 1.65, hw + 0.15);
  let nearLad: any = null;
  _v.set(PL.wx - curRefX, ey, PL.wz - curRefZ);
  sh.worldToLocal(_v);
  if (PL.wet && Math.abs(_v.z - 2.1) < 0.85 && _v.y > -1.5 && _v.y < 1.5) {
    for (const lad of SH.ladders) {
      if (lad.unroll < 0.2 && AN.d < 0.1) continue;
      const t = clamp((lad.topY - _v.y) / (lad.topY - lad.botY), 0, 1);
      if (t > lad.unroll + 0.15) continue;
      const pt = lad.getPt(t, lad.LZ);
      const dx = Math.abs(_v.x) - Math.abs(pt.x);
      const dz = Math.abs(_v.z - pt.z);
      if (dx > -0.3 && dx < 0.8 && dz < 0.5) nearLad = lad;
    }
  }
  if (eEdge() && nearLad) {
    startClimb(nearLad, true);
    return;
  }

  // Hidrodinâmica da visão: ciclo de braçadas e inclinação com as ondas
  if (!onLand) {
    if (l > 0.08) {
      swimStrokePhase += dt * (keys.ShiftLeft || keys.ShiftRight ? 7.2 : 4.8);
    } else {
      swimStrokePhase += dt * 1.8;
    }
    const strokeDip = l > 0.08 ? Math.sin(swimStrokePhase) * 0.05 : Math.sin(swimStrokePhase) * 0.025;
    const strokeRoll = l > 0.08 ? Math.cos(swimStrokePhase) * 0.035 : 0;

    // Declividade da onda nos olhos do nadador
    const sampleDist = 0.6;
    const h0 = H(PL.wx, PL.wz);
    const hFwd = H(PL.wx + sn * sampleDist, PL.wz + cs * sampleDist);
    const hRight = H(PL.wx + cs * sampleDist, PL.wz - sn * sampleDist);
    const targetSlopePitch = Math.atan2(hFwd - h0, sampleDist) * 0.35;
    const targetSlopeRoll = -Math.atan2(hRight - h0, sampleDist) * 0.35;

    if (PL.wet) {
      swimPitch += (targetSlopePitch - swimPitch) * Math.min(1, dt * 7);
      swimRoll += ((targetSlopeRoll + strokeRoll) - swimRoll) * Math.min(1, dt * 7);

      // Linha d'água autêntica: olhos a ~16 cm da água com leve oscilação de braçada
      const eyeY = hw + 0.16 + strokeDip;
      camera.position.set(PL.wx - curRefX, eyeY, PL.wz - curRefZ);
      camera.rotation.set(fp.pit + swimPitch, fp.yaw, swimRoll, 'YXZ');

      if (l > 0.15) {
        if (Math.random() < dt * 2.5) {
          spawnRipple(PL.wx + sn * 0.65, PL.wz + cs * 0.65, 0.45, 0.8);
        }
      }
    } else {
      // Queda física no ar: câmera acompanha a altitude real de queda do jogador
      swimPitch += (0 - swimPitch) * Math.min(1, dt * 10);
      swimRoll += (0 - swimRoll) * Math.min(1, dt * 10);
      camera.position.set(PL.wx - curRefX, PL.y + 1.65, PL.wz - curRefZ);
      camera.rotation.set(fp.pit, fp.yaw, 0, 'YXZ');
    }
  } else {
    swimPitch += (0 - swimPitch) * Math.min(1, dt * 8);
    swimRoll += (0 - swimRoll) * Math.min(1, dt * 8);
    camera.position.set(PL.wx - curRefX, PL.y + 1.65, PL.wz - curRefZ);
    camera.rotation.set(fp.pit, fp.yaw, 0, 'YXZ');
  }

  const msg = nearLad ? 'Escada [E]' : curTerH >= ILHAS.SEA ? 'Na ilha' : 'Na água';
  hudMode(msg, nearLad ? 'Escada' : null);
}

export function updFPV(dt: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  if (!GAME.canControl) return;
  if (PL.m === 'swim') return updSwim(dt, camera);
  if (PL.m === 'climb') return updClimb(dt, camera, scene);

  const W = SH.walk;
  const isSprinting = !!(keys.ShiftLeft || keys.ShiftRight || VIRTUAL_ANALOGS.sprint || Math.hypot(joy.dx, joy.dy) > 0.85);
  const sp = isSprinting ? 3.4 : 1.9;
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy,
      r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
  if (INT.grab) f = r = 0;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }
  const sn = Math.sin(fp.yaw), cs = Math.cos(fp.yaw);
  const mvx = (-sn * f + cs * r) * sp;
  const mvz = (-cs * f - sn * r) * sp;
  const nx = fp.x + mvx * dt;
  const nz = fp.z + mvz * dt;

  if (PL.air) {
    const ok = (x: number, z: number) => {
      if (z < -5.7 || z > 4.3) return false;
      const y = W.g(x, z, fp.y);
      if (y - fp.y > 0.3) return false;
      for (const o of W.ob) {
        if (o.length > 3 && Math.abs(y - o[3]) > 0.6) continue;
        if (Math.hypot(x - o[0], z - o[1]) < o[2]) return false;
      }
      return !(Math.abs(x) > W.edge(z, y) - 0.22 && fp.y <= W.rY(z) + 0.1);
    };
    if (ok(nx, fp.z)) fp.x = nx;
    if (ok(fp.x, nz)) fp.z = nz;
  } else {
    if (W.ok(nx, fp.z, fp.x, fp.z, fp.y)) fp.x = nx;
    if (W.ok(fp.x, nz, fp.x, fp.z, fp.y)) fp.z = nz;
    if (!INT.grab && (keys.Space || INT.tJump)) {
      const inCabin = fp.z < -2.40 && fp.y < 1.25;
      PL.vy = inCabin ? 2.6 : 4.8;
      PL.air = true;
    }
  }

  if (PL.air) {
    PL.vy -= 11 * dt;
    fp.y += PL.vy * dt;
    // Teto da cabine do capitão: limita altura do salto no interior (teto a y = 2.55)
    if (fp.z < -2.40 && fp.y < 1.25 && fp.y > 0.88) {
      fp.y = 0.88;
      PL.vy = Math.min(0, PL.vy);
    }
    const g = W.g(fp.x, fp.z, fp.y);
    const out = Math.abs(fp.x) - W.wr(fp.z);
    if (out > 0.08 || (fp.y <= g && out > 0)) {
      const ch = Math.cos(ST.hd), sh = Math.sin(ST.hd);
      goOverboard(mvx * ch + mvz * sh, -mvx * sh + mvz * ch, camera, scene);
      return updSwim(dt, camera);
    }
    if (fp.y <= g && PL.vy <= 0) {
      fp.y = g;
      PL.vy = 0;
      PL.air = false;
    }
  } else {
    fp.y += (W.g(fp.x, fp.z, fp.y) - fp.y) * Math.min(1, dt * 10);
  }

  if (PL.air) {
    INT.near = null;
    mk.visible = false;
    hud();
  } else {
    updInter(dt);
  }

  camera.position.set(fp.x, fp.y + 1.65, fp.z);
  camera.rotation.set(fp.pit, fp.yaw, 0);
  toWorld();
}
