import * as THREE from 'three';
import { clamp, wrapA, D2 } from '../core/math';
import { nearestImage, wrapDelta } from '../core/torus';
import { GC } from '../core/state';
import { shipState, interactionState, playerState, cameraState, anchorState, helmState, fpvView, keys, joy, camJoy, VIRTUAL_ANALOGS, GAME, originRef } from '../core/state';
import { waveHeightAt, getWaveDisplacement } from '../world/ocean';
import { ILHAS } from '../world/archipelago';
import { shipModel } from '../ship/ship';
import { netRespawn } from '../net/net';
import { gazeDir, pickByGaze } from './gaze';
import { setLantern } from '../ship/lantern';
import { cam, canvasEl } from '../core/renderer';
import { spawnRipple, spawnSplash } from '../world/weather';
import { Audio } from '../core/audio';
import { fishingSystem } from '../world/fishing';
import { playerEquipment } from '../ship/playerEquipment';
import { CONTROLS, subscribeControlSettings } from '../core/controlSettings';
import { CANNON_CTRL, ELEV_MAX } from '../combat/cannon/cannonState';
import { adjustAim } from '../combat/cannon/cannonAim';
import { BODY_HEIGHT, hazardAt, PLAYER_RADIUS, STEP_HEIGHT, WORLD_COLLIDERS } from '../world/islands/colliders';
import { TUNING } from '../core/tuning';
import { teleportTarget } from './teleportSpots';
import { bobFootfall } from '../core/footsteps';
import { landStep, walkStep } from './walkSteps';
import { showOrderToast } from '../ui/radial/orderToast';
import { DIVE, stepBreath } from './dive';
import { canDiveAt, diveDownHeld, startDive, updDive } from './diveController';
import { approach, fpvBlend, resetViewBlend, stepViewBlend, VIEW_AIR, VIEW_BLEND, VIEW_SWIM, VIEW_WALK } from './viewBlend';

const T = THREE;
const _v = new T.Vector3();
const _push = { x: 0, z: 0 };
/** Aviso de perigo (ex.: "Lava!") e até quando mostrá-lo. */
let hazardMsg = '';
let hazardMsgUntil = 0;

/** Chão sob os pés em (x, z): terreno ou o topo de uma construção alcançável de quem está com os pés em `feet`. */
function groundAt(x: number, z: number, feet: number): number {
  return Math.max(ILHAS.tH(x, z), WORLD_COLLIDERS.topAt(x, z, feet + STEP_HEIGHT));
}

/**
 * Nadando: topo de uma beirada (píer, degrau, pedra) logo à frente em que dá para subir saindo d'água, ou null.
 * Só vale se a beirada estiver até ~1,7 m acima da água (alcance dos braços) e houver espaço livre em cima.
 */
function ledgeAhead(x: number, z: number, sn: number, cs: number, hw: number): { x: number; z: number; y: number } | null {
  for (const d of [0.55, 0.85]) {
    const px = x - sn * d;
    const pz = z - cs * d;
    const top = WORLD_COLLIDERS.topAt(px, pz, hw + 1.7);
    if (top < hw - 0.3) continue;
    if (WORLD_COLLIDERS.resolve(px, pz, top + STEP_HEIGHT, top + BODY_HEIGHT, PLAYER_RADIUS, _push)) continue;
    return { x: px, z: pz, y: top };
  }
  return null;
}

// Subscribe to control changes for real-time FPV FOV update
subscribeControlSettings((settings) => {
  if (cameraState.fpv) {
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
shipModel.ship.add(mk);

// Variáveis de oscilação e hidrodinâmica de natação
let swimStrokePhase = 0;
let walkBobPhase = 0;
let walkBobAmt = 0;

/**
 * Balanço de quem caminha (no convés ou em terra): a cabeça sobe e desce a cada passo (~7 cm), acena para baixo a cada
 * passo (~0,7°) e inclina de lado a cada dois (~1,1°). O ciclo anda com a velocidade, e o balanço entra e sai aos
 * poucos ao começar e parar.
 */
export function walkBob(dt: number, speed: number, grounded: boolean): { dy: number; roll: number; pit: number; foot: 'L' | 'R' | null } {
  walkBobAmt = approach(walkBobAmt, grounded && speed > 0.3 ? Math.min(1.3, 0.7 + speed * 0.15) : 0, dt, 0.1);
  const prevPhase = walkBobPhase;
  walkBobPhase += dt * speed * TUNING.bobFreq;
  const step = Math.sin(walkBobPhase * 2);
  return {
    foot: bobFootfall(prevPhase, walkBobPhase),
    dy: step * TUNING.bobHeight * walkBobAmt,
    roll: Math.sin(walkBobPhase) * TUNING.bobRoll * walkBobAmt,
    pit: Math.sin(walkBobPhase * 2 + 1.2) * TUNING.bobPitch * walkBobAmt,
  };
}
let swimRoll = 0;
let swimPitch = 0;
/** Velocidade das braçadas na superfície (com inércia: o impulso vem a cada puxada). */
let strokeVx = 0;
let strokeVz = 0;
/** Quanto do nado está valendo (0 em terra, 1 nadando): o balanço da braçada entra e sai aos poucos. */
let swimMix = 0;

// Elementos HUD de interação
const E$ = (id: string) => document.getElementById(id);

let teleportKeysOn = false;
let pendingTeleport = -1;

/** Teclas 0 a 4 pedem o teletransporte (0 = posto pirata); a troca acontece no próximo quadro, em `applyTeleport`. */
function listenTeleportKeys(): void {
  if (teleportKeysOn) return;
  teleportKeysOn = true;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || GAME.state !== 'PLAY' || !GAME.canControl) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!/^Digit[0-9]$|^Numpad[0-9]$/.test(e.code)) return;
    e.preventDefault();
    pendingTeleport = +e.code.slice(-1);
  });
}

/** Leva o jogador a pé para o destino pedido (se houver): fora do navio, de pé em terra, olhando para o centro da ilha. */
export function applyTeleport(camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  if (pendingTeleport < 0) return;
  const idx = pendingTeleport;
  pendingTeleport = -1;
  const t = teleportTarget(idx);
  if (!t) return;
  placeOnFoot(camera, scene, t.x, t.y, t.z, Math.atan2(wrapDelta(t.cx, t.x), wrapDelta(t.cz, t.z)));
  showOrderToast(`📍 ${t.name}`);
}

/** Põe o jogador de pé em (x, y, z), fora do navio, olhando para `yaw` (teletransporte e partida no píer). */
export function placeOnFoot(camera: THREE.PerspectiveCamera, scene: THREE.Scene, cx: number, y: number, cz: number, yaw: number, ref?: { px: number; pz: number }): void {
  // Mundo em toro: o alvo é canônico; vai para a imagem mais perto do quadro local (do navio, ou do jogador a pé/nadando)
  const aboard = playerState.m === 'ship' || playerState.m === 'climb';
  const rx = ref ? ref.px : aboard ? shipState.px : playerState.wx;
  const rz = ref ? ref.pz : aboard ? shipState.pz : playerState.wz;
  const x = nearestImage(cx, rx), z = nearestImage(cz, rz);
  if (!cameraState.fpv) setFpv(true, camera);
  if (playerState.m === 'climb') interactionState.grab = null;
  playerState.m = 'swim';
  playerState.dive = false;
  playerState.air = false;
  playerState.wet = false;
  playerState.onLand = true;
  playerState.o2 = 1;
  playerState.wx = x;
  playerState.wz = z;
  netRespawn();
  playerState.y = y;
  playerState.vx = playerState.vz = playerState.vy = 0;
  fpvView.yaw = yaw;
  fpvView.pit = 0;
  resetViewBlend(fpvBlend);
  swimMix = 0;
  interactionState.grab = null;
  scene.add(camera);
  camera.rotation.order = 'YXZ';
}

export function initHudEventListeners(): void {
  listenTeleportKeys();
  const gb = E$('gb'), gj = E$('gj'), gq = E$('gq'), gdec = E$('gdec'), ginc = E$('ginc');

  if (gb) {
    gb.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      interactionState.tHold = true;
      try { gb.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gb.onpointerup = gb.onpointercancel = () => { interactionState.tHold = false; };
  }

  if (gj) {
    gj.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      interactionState.tJump = true;
      try { gj.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gj.onpointerup = gj.onpointercancel = () => { interactionState.tJump = false; };
  }

  if (gq) {
    gq.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      interactionState.tFree = true;
      try { gq.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gq.onpointerup = gq.onpointercancel = () => { interactionState.tFree = false; };
  }

  if (gdec) {
    gdec.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      interactionState.tDec = true;
      try { gdec.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    gdec.onpointerup = gdec.onpointercancel = () => { interactionState.tDec = false; };
  }

  if (ginc) {
    ginc.onpointerdown = (e) => {
      if (!GAME.canControl) return;
      interactionState.tInc = true;
      try { ginc.setPointerCapture(e.pointerId); } catch (_) {}
      e.stopPropagation();
    };
    ginc.onpointerup = ginc.onpointercancel = () => { interactionState.tInc = false; };
  }
}

export function qD(): boolean {
  return !!(keys.KeyQ || interactionState.tFree);
}

export function hud(): void {
  const pr = E$('pr'), gg = E$('gg'), gl = E$('gl'), gf = E$('gf'), gv = E$('gv'),
        gb = E$('gb'), gq = E$('gq'), gj = E$('gj'), gdec = E$('gdec'), ginc = E$('ginc');

  const isSteeringInFreeCam = !cameraState.fpv && GAME.canControl && GAME.state === 'PLAY' && interactionState.grab && interactionState.grab.t === 'helm';
  const on = (cameraState.fpv || isSteeringInFreeCam) && GAME.canControl && GAME.state === 'PLAY';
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
      gg.classList.toggle('lim', interactionState.limHit);
      const t = helmState.t;
      gf.style.left = (t < 0 ? 50 + 50 * t : 50) + '%';
      gf.style.width = Math.abs(t) * 50 + '%';
      gv.textContent = Math.round(Math.abs(t) * 100) + '% ' + (t > 0.02 ? 'Estibordo' : t < -0.02 ? 'Bombordo' : 'Reto');
    }
    return;
  }

  gb.textContent = interactionState.grab ? 'Soltar' : interactionState.near && interactionState.near.t === 'ladder' ? 'Escada' : 'Pegar';
  if (gj) {
    gj.textContent = 'Pular';
    gj.classList.toggle('on', on && !interactionState.grab);
  }
  if (pr) pr.classList.toggle('on', on && !!interactionState.near && !interactionState.grab);
  gb.classList.toggle('on', on && !!interactionState.near && !fishingSystem.equipped);
  if (gq) gq.classList.toggle('on', on && !!interactionState.grab);
  if (gg) gg.classList.toggle('on', on && !!interactionState.grab && interactionState.grab.t !== 'cannon');

  const showDecInc = on && (playerState.m === 'climb' || (interactionState.grab && (interactionState.grab.t === 'hoist' || interactionState.grab.t === 'rot' || interactionState.grab.t === 'anchor')));
  if (gdec && ginc) {
    gdec.classList.toggle('on', showDecInc);
    ginc.classList.toggle('on', showDecInc);
    if (showDecInc) {
      if (playerState.m === 'climb') {
        gdec.textContent = 'S';
        ginc.textContent = 'W';
      } else if (interactionState.grab && interactionState.grab.t === 'hoist') {
        gdec.textContent = '–';
        ginc.textContent = '+';
      } else if (interactionState.grab && interactionState.grab.t === 'rot') {
        gdec.textContent = '←';
        ginc.textContent = '→';
      } else if (interactionState.grab && interactionState.grab.t === 'anchor') {
        gdec.textContent = 'Soltar';
        ginc.textContent = 'Içar';
      }
    }
  }

  if (on && interactionState.near && !interactionState.grab && pr) {
    pr.textContent = interactionState.near.label;
  }

  if (on && interactionState.grab && gl && gf && gv && gg) {
    const it = interactionState.grab;
    gl.textContent = it.label;
    gg.classList.toggle('r', it.t !== 'hoist' && it.t !== 'anchor' && it.t !== 'cannon');
    gg.classList.toggle('lim', interactionState.limHit);

    if (it.t === 'hoist') {
      const t = it.sail.t;
      gf.style.left = '0';
      gf.style.width = t * 100 + '%';
      gv.textContent = Math.round(t * 100) + '% Aberta';
    } else if (it.t === 'anchor') {
      gf.style.left = '0';
      gf.style.width = anchorState.d * 100 + '%';
      gv.textContent = anchorState.d < 0.05 && anchorState.t < 0.5
        ? 'Recolhida (Espaço ou S: Baixar)'
        : anchorState.set
        ? 'Fundeada (W: Içar)'
        : anchorState.t > 0.5
        ? Math.round(anchorState.d * 100) + '% Baixando...'
        : Math.round(anchorState.d * 100) + '% Içando...';
    } else if (it.t === 'helm') {
      const t = helmState.t;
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
    gj.textContent = playerState.m === 'climb' ? 'Soltar' : 'Pular';
    const terH = ILHAS && ILHAS.tH ? ILHAS.tH(playerState.wx, playerState.wz) : -99;
    const onLand = terH >= -0.4;
    const canJump = playerState.m === 'ship' || (playerState.m === 'swim' && onLand);
    gj.classList.toggle('on', canJump);
  }

  const showDecInc = cameraState.fpv && playerState.m === 'climb';
  if (gdec && ginc) {
    gdec.classList.toggle('on', showDecInc);
    ginc.classList.toggle('on', showDecInc);
    if (showDecInc) {
      gdec.textContent = 'S';
      ginc.textContent = 'W';
    }
  }
}

/** `lockPointer`: no computador, prende o mouse (só funciona a partir de um gesto do jogador, não na abertura). */
export function setFpv(on: boolean, camera: THREE.PerspectiveCamera = cam, domElement: HTMLElement = canvasEl || document.body, lockPointer = true): void {
  cameraState.fpv = on;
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
    interactionState.grab = null;
    interactionState.near = null;
    shipModel.ship.add(camera);
    camera.rotation.order = 'YXZ';
    camera.near = 0.08;
    camera.fov = CONTROLS.fpv.fov ?? 75;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
    if (!isTouch && lockPointer) {
      try {
        // Navegadores novos devolvem uma promessa que rejeita sem gesto do usuário
        const req = domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        req?.catch?.(() => {});
      } catch (_) {}
    }
  } else {
    if (!interactionState.grab || interactionState.grab.t !== 'helm') {
      interactionState.grab = null;
    }
    interactionState.near = null;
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
    interactionState.tFree = false;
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
    : shipModel.sails.find((x) => x.rg === it.rg)?.rop[it.k > 0 ? 0 : 1]?.position || it.pos;

const _gaze = { x: 0, y: 0, z: -1 };
/** Posições das peças interativas do navio (coordenadas do navio), na ordem de `shipModel.inter` (fixas: guardadas uma vez). */
let interPos: THREE.Vector3[] | null = null;
const _interPos = () => (interPos ??= shipModel.inter.map((it) => it.pos));

export function updInter(dt: number): void {
  if (!interactionState.grab) {
    // A peça mirada pelo centro da tela, dentro do alcance (não só a mais perto: as talhas lado a lado ficam todas
    // acessíveis e nada se pega de longe)
    gazeDir(fpvView.yaw, fpvView.pit, _gaze);
    const gi = pickByGaze(_interPos(), fpvView.x, fpvView.y + 1.65, fpvView.z, _gaze);
    const b: any = gi >= 0 ? shipModel.inter[gi] : null;
    let ld: any = null;
    const s = fpvView.x < 0 ? -1 : 1;
    const dotL = -Math.sin(fpvView.yaw) * s;
    const ladObj = shipModel.ladders.find((l) => l.side === s);
    const isLadAvail = ladObj && ladObj.unroll > 0.3;
    if (isLadAvail && Math.abs(fpvView.z - 2.1) < 0.9 && Math.abs(fpvView.x) > 0.7 && fpvView.y < 0.6 && dotL > 0.4) {
      ld = { t: 'ladder', s, pos: new T.Vector3(s * 1.5, 1, 2.1), label: 'Escada de cordas' };
    }
    interactionState.near = ld || b;
    if (interactionState.near && interactionState.near.t === 'lantern') {
      const lant = shipModel.lanterns[interactionState.near.index];
      interactionState.near.label = (lant.on ? 'Apagar ' : 'Acender ') + 'Lanterna';
    }
  }

  const hold = !!(keys.KeyE || interactionState.tHold);
  if (hold && !interactionState.ePrev) {
    if (interactionState.grab) {
      if (!cameraState.fpv && interactionState.grab.t === 'helm') {
        interactionState.ePrev = hold;
        return;
      }
      interactionState.grab = null;
      interactionState.pX = interactionState.pY = 0;
    } else if (interactionState.near) {
      if (interactionState.near.t === 'ladder') {
        const ladObj = shipModel.ladders.find((l) => l.side === interactionState.near.s);
        startClimb(ladObj, false);
        interactionState.ePrev = hold;
        return;
      }
      if (interactionState.near.t === 'lantern') {
        const lant = shipModel.lanterns[interactionState.near.index];
        setLantern(lant, !lant.on);
        interactionState.ePrev = hold;
        return;
      }
      interactionState.grab = interactionState.near;
      interactionState.pX = interactionState.pY = 0;
    }
  }
  interactionState.ePrev = hold;
  interactionState.limHit = false;
  mk.visible = !!interactionState.near;

  if (interactionState.near) {
    mk.position.copy(interactionState.near.pos);
    (mk.material as THREE.MeshBasicMaterial).color.set(interactionState.near.t === 'rot' ? 0xff6a55 : 0xffe08a);
    mk.scale.setScalar(1 + 0.18 * Math.sin(performance.now() * 0.008));
  }

  if (interactionState.grab) {
    const it = interactionState.grab;
    const K = (a: string, b: string) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0);
    const f = Math.min(1, dt * 6);
    if (!qD() && it.t !== 'helm' && it.t !== 'anchor' && it.t !== 'cannon') {
      const ap = aimPt(it);
      const dx = ap.x - fpvView.x, dz = ap.z - fpvView.z;
      fpvView.yaw += wrapA(Math.atan2(-dx, -dz) - fpvView.yaw) * f;
      fpvView.pit += (Math.atan2(ap.y - (fpvView.y + 1.65), Math.hypot(dx, dz) + 0.001) - fpvView.pit) * f;
    }

    if (it.t === 'hoist') {
      const btnVal = (interactionState.tDec ? -1 : 0) + (interactionState.tInc ? 1 : 0);
      const v = interactionState.pY * 0.004 + (K('KeyS', 'KeyW') + K('ArrowDown', 'ArrowUp') + btnVal) * 0.5 * dt;
      const sl2 = it.sail;
      const n = clamp(sl2.t + v, 0, 1);
      interactionState.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (sl2.t + v)) > 1e-6;
      sl2.t = n;
    } else if (it.t === 'anchor') {
      const dn = keys.KeyS || keys.ArrowDown || joy.dy > 0.5 || interactionState.tDec || keys.Space;
      const up = keys.KeyW || keys.ArrowUp || joy.dy < -0.5 || interactionState.tInc;
      if (up) {
        if (anchorState.t !== 0) {
          anchorState.t = 0;
          Audio.play('anchor_raise');
        }
        anchorState.hold = 0;
      } else if (dn) {
        if (anchorState.t !== 1) {
          anchorState.t = 1;
          Audio.play('anchor_drop');
        }
        anchorState.hold = 0;
      }
    } else if (it.t === 'helm') {
      const v = (K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + joy.dx) * 0.5 * dt;
      const n = clamp(helmState.t + v, -1, 1);
      interactionState.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (helmState.t + v)) > 1e-6;
      helmState.t = n;
    } else if (it.t === 'cannon') {
      const azIn = clamp(K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + joy.dx, -1, 1);
      const elIn = clamp(K('KeyW', 'KeyS') + K('ArrowUp', 'ArrowDown') - joy.dy, -1, 1);
      interactionState.limHit = adjustAim(dt, azIn, elIn);
    } else {
      const btnVal = (interactionState.tDec ? -1 : 0) + (interactionState.tInc ? 1 : 0);
      const g = it.rg;
      const sg = Math.sign(Math.cos(fpvView.yaw)) || 1;
      const v = sg * (interactionState.pX * 0.002 + (K('KeyD', 'KeyA') + K('ArrowRight', 'ArrowLeft') + btnVal) * 0.5 * dt);
      const n = clamp(g.t + v, -g.lim, g.lim);
      interactionState.limHit = Math.abs(v) > 0.0005 && Math.abs(n - (g.t + v)) > 1e-6;
      g.t = n;
    }
    interactionState.pX = interactionState.pY = 0;
  }
  hud();
}

export function updGlow(dt: number, now: number): void {
  const pu = 0.55 + 0.25 * Math.sin(now * 0.008);
  for (const so of shipModel.sails) {
    const on = !interactionState.grab ? 0 : interactionState.grab.t === 'hoist' ? (interactionState.grab.sail === so ? 'h' : 0) : interactionState.grab.rg === so.rg ? 'r' : 0;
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
  const h = !!(keys.KeyE || interactionState.tHold), p = h && !interactionState.ePrev;
  interactionState.ePrev = h;
  return p;
};

export function resetPlayer(camera?: THREE.PerspectiveCamera): void {
  const was = playerState.m;
  playerState.m = 'ship';
  playerState.air = false;
  playerState.vy = 0;
  playerState.wet = false;
  playerState.dive = false;
  playerState.o2 = 1;
  if (was !== 'ship') {
    fpvView.x = 0;
    fpvView.y = 0.35;
    fpvView.z = 0.9;
    fpvView.yaw = Math.PI;
    fpvView.pit = 0;
  }
  interactionState.grab = null;
  interactionState.near = null;
  if (cameraState.fpv && camera) shipModel.ship.add(camera);
  toWorld();
}

export function toWorld(): void {
  shipModel.ship.updateMatrixWorld(true);
  _v.set(fpvView.x, fpvView.y, fpvView.z);
  shipModel.ship.localToWorld(_v);
  const curRefX = originRef ? originRef.x : shipState.px;
  const curRefZ = originRef ? originRef.z : shipState.pz;
  playerState.wx = curRefX + _v.x;
  playerState.wz = curRefZ + _v.z;
  playerState.y = _v.y;
}

export function goOverboard(wdx: number, wdz: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  toWorld();
  fpvView.yaw += shipState.hd;
  playerState.m = 'swim';
  playerState.air = true;
  playerState.wet = false;
  // Sai do navio já na posição certa: a câmera muda de pai, nada a misturar
  resetViewBlend(fpvBlend);
  swimMix = 0;
  if (playerState.vy <= 0) playerState.vy = 1.2;
  playerState.vx = shipState.svx + wdx;
  playerState.vz = shipState.svz + wdz;
  interactionState.grab = null;
  scene.add(camera);
  camera.rotation.order = 'YXZ';
}

/** Do píer (ou da margem) para o convés principal, pelo costado do lado `side`, na altura `lz` do casco. */
function boardShip(side: number, lz: number, camera: THREE.PerspectiveCamera): void {
  const W = shipModel.walk;
  const z = clamp(lz, -1.2, 4.1);
  let x = side * (W.edge(z, 0.35) - 0.4);
  // Recua para dentro até achar um lugar livre no convés (cabrestante, mastro...)
  for (let i = 0; i < 8 && !W.ok(x, z, x, z, 0.35); i++) x -= side * 0.2;
  playerState.m = 'ship';
  playerState.wet = false;
  playerState.onLand = false;
  playerState.air = false;
  playerState.vy = 0;
  fpvView.x = x;
  fpvView.z = z;
  fpvView.y = W.g(x, z, 0.35);
  fpvView.yaw -= shipState.hd;
  interactionState.grab = null;
  shipModel.ship.add(camera);
  camera.rotation.order = 'YXZ';
  toWorld();
}

export function startClimb(ladObj: any, fromWater: boolean): void {
  if (ladObj && ladObj.unroll < 0.2) return;
  const sh = shipModel.ship;
  playerState.m = 'climb';
  playerState.ladder = ladObj;
  playerState.s = ladObj.side;
  playerState.air = false;
  playerState.vy = 0;
  playerState.wet = false;
  interactionState.grab = null;
  const curRefX = originRef ? originRef.x : shipState.px;
  const curRefZ = originRef ? originRef.z : shipState.pz;
  if (fromWater) {
    sh.updateMatrixWorld(true);
    _v.set(playerState.wx - curRefX, Math.max(playerState.y + 1.65, waveHeightAt(playerState.wx, playerState.wz) + 0.15), playerState.wz - curRefZ);
    sh.worldToLocal(_v);
    playerState.cy = clamp(_v.y - 0.65, ladObj.botY, ladObj.topY - 0.2);
  } else {
    playerState.cy = ladObj.topY - 0.05;
  }
  fpvView.yaw = (ladObj.side * Math.PI) / 2;
  fpvView.pit = 0;
}

export function dropLadder(push: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  const ch = Math.cos(shipState.hd), sh = Math.sin(shipState.hd), d = playerState.s * push;
  playerState.vy = 0;
  playerState.ladder = null;
  goOverboard(d * ch, -d * sh, camera, scene);
}

export function updClimb(dt: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  if (!GAME.canControl || !playerState.ladder) return;
  const lad = playerState.ladder, s = playerState.s;
  if (lad.unroll < 0.15) {
    if (playerState.cy >= lad.topY - 0.4) {
      playerState.m = 'ship';
      playerState.ladder = null;
      fpvView.x = s * 0.85;
      fpvView.z = 2.1;
      fpvView.y = 0.35;
      playerState.air = false;
      playerState.vy = 0;
    } else {
      dropLadder(0.3, camera, scene);
      return updSwim(dt, camera);
    }
  }
  eEdge();
  const btnVal = (interactionState.tInc ? 1 : 0) - (interactionState.tDec ? 1 : 0);
  const up = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy + btnVal, -1, 1);
  playerState.cy += up * (keys.ShiftLeft || keys.ShiftRight ? 1.8 : 1.1) * dt;
  playerState.cy = clamp(playerState.cy, lad.botY - 0.5, lad.topY + 0.5);

  const t = clamp((lad.topY - playerState.cy) / (lad.topY - lad.botY), 0, 1);
  const pt = lad.getPt(t, lad.LZ);
  fpvView.x = pt.x + s * 0.32;
  fpvView.z = pt.z;
  fpvView.y = playerState.cy - 1;

  shipModel.ship.updateMatrixWorld(true);
  _v.set(fpvView.x, fpvView.y + 1.65, fpvView.z);
  shipModel.ship.localToWorld(_v);
  // `localToWorld` já dá a posição na cena (o navio está em shipState.px/pz); o mundo é a cena mais a origem
  const wH = waveHeightAt(originRef.x + _v.x, originRef.z + _v.z);
  if (keys.Space || interactionState.tJump) {
    dropLadder(0.9, camera, scene);
    return updSwim(dt, camera);
  }
  if (_v.y < wH + 0.12 && up < -0.05) {
    dropLadder(0.3, camera, scene);
    return updSwim(dt, camera);
  }
  if (playerState.cy > lad.topY + 0.3) {
    playerState.m = 'ship';
    playerState.ladder = null;
    fpvView.x = s * 0.85;
    fpvView.z = 2.1;
    fpvView.y = 0.35;
    playerState.air = false;
    playerState.vy = 0;
  }
  // Na escada a câmera anda em coordenadas do navio: vindo da água ela ainda está presa à cena, e longe da partida
  // apareceria em volta da origem do mundo (ao lado do trapiche do posto)
  if (camera.parent !== shipModel.ship) {
    shipModel.ship.add(camera);
    camera.rotation.order = 'YXZ';
  }
  camera.position.set(fpvView.x, fpvView.y + 1.65, fpvView.z);
  camera.rotation.set(fpvView.pit, fpvView.yaw, 0);
  if (playerState.m === 'climb') hudMode('Escada');
  else hud();
}

export function updSwim(dt: number, camera: THREE.PerspectiveCamera): void {
  if (!GAME.canControl) return;
  if (playerState.dive) {
    const msg = updDive(dt, camera);
    if (msg !== null) {
      hudMode(msg);
      return;
    }
    // Voltou à tona neste quadro: segue nadando na superfície
  }
  playerState.o2 = stepBreath(playerState.o2, dt, false, false);
  const sh = shipModel.ship, WK = shipModel.walk;
  sh.updateMatrixWorld(true);
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy,
      r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }

  // Nadando, o que estiver até ~25 cm abaixo da superfície (assoalho alagado, laje, pedra rasa) é chão raso: nada-se
  // por cima e dá pé, em vez de bater nele.
  const swimFeet = () => (playerState.wet && playerState.y < waveHeightAt(playerState.wx, playerState.wz) - 0.3 ? Math.max(playerState.y, waveHeightAt(playerState.wx, playerState.wz) - 0.7) : playerState.y);
  const terH = groundAt(playerState.wx, playerState.wz, swimFeet());
  const onLand = terH >= ILHAS.SEA - 0.4;
  playerState.onLand = onLand && playerState.wet;

  const isSprinting = !!(keys.ShiftLeft || keys.ShiftRight || VIRTUAL_ANALOGS.sprint || Math.hypot(joy.dx, joy.dy) > 0.85);
  const sp = isSprinting ? (onLand ? TUNING.runSpeed : TUNING.swimFastSpeed) : onLand ? TUNING.walkSpeed : TUNING.swimSpeed;
  const sn = Math.sin(fpvView.yaw), cs = Math.cos(fpvView.yaw);
  const k = playerState.wet ? 1 : 0.25;
  let mvx = (-sn * f + cs * r) * sp * k;
  let mvz = (-cs * f - sn * r) * sp * k;
  swimMix = approach(swimMix, playerState.wet && !onLand ? 1 : 0, dt, VIEW_BLEND.MIX_TAU);
  if (playerState.wet && !onLand) {
    // Braçadas: cada puxada dá um impulso e a água freia aos poucos (sem arrancar nem parar de uma vez)
    const surge = 0.8 + 0.42 * Math.max(0, Math.sin(swimStrokePhase));
    const a = 1 - Math.exp(-dt * 3.0);
    strokeVx += (mvx * surge - strokeVx) * a;
    strokeVz += (mvz * surge - strokeVz) * a;
    mvx = strokeVx;
    mvz = strokeVz;
  } else {
    // Saindo da água a pé: a velocidade do nado passa para a de caminhar em vez de mudar de uma vez
    mvx += (strokeVx - mvx) * swimMix;
    mvz += (strokeVz - mvz) * swimMix;
    strokeVx = mvx;
    strokeVz = mvz;
  }

  if (playerState.wet) {
    const d = Math.exp((onLand ? -1.3 : -2.4) * dt);
    playerState.vx *= d;
    playerState.vz *= d;
  }

  // Deslocamento de correnteza e orbital do mar no nadador
  if (!onLand) {
    const waveDisp = getWaveDisplacement(playerState.wx, playerState.wz);
    playerState.wx += waveDisp.x * 0.14 * dt;
    playerState.wz += waveDisp.z * 0.14 * dt;
  }

  const curSwimSpeed = Math.hypot(playerState.vx + mvx, playerState.vz + mvz);
  playerState.speed = onLand ? 0 : curSwimSpeed;

  playerState.wx += (playerState.vx + mvx) * dt;
  playerState.wz += (playerState.vz + mvz) * dt;

  const hw = waveHeightAt(playerState.wx, playerState.wz);

  // Paredes, estacas, troncos...: o corpo (dos pés + degrau até a cabeça) não atravessa. Nadando, só a cabeça fica
  // fora d'água, então dá para passar por baixo do píer.
  const headTop = onLand || !playerState.wet ? playerState.y + BODY_HEIGHT : hw + 0.3;
  const feet = swimFeet();
  if (WORLD_COLLIDERS.resolve(playerState.wx, playerState.wz, feet + STEP_HEIGHT, headTop, PLAYER_RADIUS, _push)) {
    playerState.wx = _push.x;
    playerState.wz = _push.z;
    // Perde a velocidade contra o obstáculo (sem quicar)
    playerState.vx *= 0.5;
    playerState.vz *= 0.5;
  }

  const curTerH = groundAt(playerState.wx, playerState.wz, feet);
  const targetY = onLand ? curTerH : Math.max(curTerH, hw - 1.0);

  // Zona de perigo (lava): joga o jogador para fora, num pulo, longe do centro
  const hz = hazardAt(playerState.wx, playerState.wz, playerState.y);
  if (hz) {
    const dx = playerState.wx - hz.x;
    const dz = playerState.wz - hz.z;
    const d = Math.hypot(dx, dz) || 1;
    playerState.vx = (dx / d) * 4.5;
    playerState.vz = (dz / d) * 4.5;
    playerState.vy = 5.5;
    playerState.y = Math.max(playerState.y, hz.y + 0.3);
    playerState.wet = false;
    hazardMsgUntil = performance.now() + 1500;
    hazardMsg = hz.label;
  }

  // Saiu da beirada (píer, degrau alto, varanda): cai em vez de escorregar para baixo
  if (playerState.wet && onLand && curTerH < playerState.y - 0.5) {
    playerState.wet = false;
    playerState.vy = 0;
    playerState.vx = mvx * 0.8;
    playerState.vz = mvz * 0.8;
  }

  if (playerState.wet) {
    playerState.y += (targetY - playerState.y) * Math.min(1, dt * 10);
  } else {
    playerState.vy -= TUNING.gravityLand * dt;
    playerState.y += playerState.vy * dt;
    if (playerState.y <= targetY) {
      const impact = playerState.vy;
      playerState.y = targetY;
      playerState.wet = true;
      playerState.vy = 0;
      playerState.vx *= 0.35;
      playerState.vz *= 0.35;
      if (onLand) landStep(playerState.wx, playerState.wz, targetY, impact);
      if (!onLand) {
        spawnSplash(playerState.wx, playerState.wz, 18, 1.25);
        spawnRipple(playerState.wx, playerState.wz, 1.1, 1.5);
        const win = window as any;
        if (win.fishingSystem && win.fishingSystem.playSfx) {
          win.fishingSystem.playSfx('splash');
        }
        // Caiu de alto (da amurada, do mastro, de uma pedra): o corpo afunda antes de boiar de volta
        if (impact < -DIVE.PLUNGE_SPEED && canDiveAt(playerState.wx, playerState.wz)) startDive(impact * 0.35, true);
      }
    }
  }

  const jump = !!(keys.Space || interactionState.tJump);
  // Nadando junto ao píer (ou a uma pedra, um degrau): pular sobe na beirada
  const ledge = playerState.wet && !onLand ? ledgeAhead(playerState.wx, playerState.wz, sn, cs, hw) : null;
  let climbedOut = false;
  if (ledge && jump) {
    climbedOut = true;
    playerState.wx = ledge.x;
    playerState.wz = ledge.z;
    playerState.y = ledge.y;
    playerState.vx = playerState.vz = playerState.vy = 0;
    playerState.wet = true;
  } else if (curTerH >= ILHAS.SEA - 0.4 && playerState.wet && jump) {
    playerState.vy = TUNING.jumpLand;
    playerState.wet = false;
  } else if (playerState.wet && !onLand && !playerState.dive && diveDownHeld() && canDiveAt(playerState.wx, playerState.wz)) {
    // Mergulho de pato: afunda de cabeça a partir da superfície
    startDive(-DIVE.DUCK_DIVE);
    hudMode('Mergulho');
    return;
  }
  if (playerState.dive) {
    hudMode('Mergulho');
    return;
  }

  const curRefX = originRef ? originRef.x : shipState.px;
  const curRefZ = originRef ? originRef.z : shipState.pz;
  _v.set(playerState.wx - curRefX, playerState.y + 1.6, playerState.wz - curRefZ);
  sh.worldToLocal(_v);
  const lz = _v.z, ly = _v.y;
  let boardSide = 0, boardLz = 0, boardNow = false;
  if (lz > -6.4 && lz < 6.1) {
    const yc = clamp(ly, -1.3, WK.rY(lz)), hullEdge = WK.edge(lz, yc);
    let hwd = hullEdge + 0.3;

    if (Math.abs(lz - 2.1) < 0.8) {
      for (const lad of shipModel.ladders) {
        if (lad.unroll < 0.2) continue;
        const t = clamp((lad.topY - ly) / (lad.topY - lad.botY), 0, 1);
        if (t > lad.unroll + 0.15) continue;
        const pt = lad.getPt(t, lad.LZ);
        if (Math.abs(lz - pt.z) < 0.4) {
          hwd = Math.max(hwd, Math.abs(pt.x) + 0.35);
        }
      }
    }

    if (Math.abs(_v.x) < hwd + 1.6) {
      // Junto ao costado (a amurada fica ~1,4 m do dedo do píer: o casco é mais largo sob a água), de pé no píer ou
      // pulando dele, com o convés ao alcance: dá para embarcar
      const feet = ly - 1.6;
      if ((onLand || !playerState.wet) && lz > -1.3 && lz < 4.2 && feet > WK.g(0, lz, 0.35) - 1.1) {
        boardSide = _v.x < 0 ? -1 : 1;
        boardLz = lz;
        // Pulou do píer por cima da amurada, indo para o navio: embarca sem precisar do botão (quem acabou de pular
        // do navio está se afastando dele e não volta)
        const toward = (shipState.px - playerState.wx) * (playerState.vx + mvx) + (shipState.pz - playerState.wz) * (playerState.vz + mvz);
        if (toward > 0 && feet > WK.rY(lz) - 0.2 && Math.abs(_v.x) < hwd + 0.05) boardNow = true;
      }
    }
    if (Math.abs(_v.x) < hwd) {
      _v.x = (_v.x < 0 ? -1 : 1) * hwd;
      sh.localToWorld(_v);
      playerState.wx = curRefX + _v.x;
      playerState.wz = curRefZ + _v.z;
    }
  }
  const ePressed = eEdge();
  if (boardSide && (boardNow || ePressed)) {
    boardShip(boardSide, boardLz, camera);
    return;
  }

  const ey = Math.max(playerState.y + 1.65, hw + 0.15);
  let nearLad: any = null;
  _v.set(playerState.wx - curRefX, ey, playerState.wz - curRefZ);
  sh.worldToLocal(_v);
  if (playerState.wet && Math.abs(_v.z - 2.1) < 0.85 && _v.y > -1.5 && _v.y < 1.5) {
    for (const lad of shipModel.ladders) {
      if (lad.unroll < 0.2) continue;
      // Só a escada do bordo em que o jogador está (a distância abaixo é ao costado, sem sinal)
      if (Math.sign(_v.x) !== lad.side) continue;
      const t = clamp((lad.topY - _v.y) / (lad.topY - lad.botY), 0, 1);
      if (t > lad.unroll + 0.15) continue;
      const pt = lad.getPt(t, lad.LZ);
      const dx = Math.abs(_v.x) - Math.abs(pt.x);
      const dz = Math.abs(_v.z - pt.z);
      if (dx > -0.3 && dx < 0.8 && dz < 0.5) nearLad = lad;
    }
  }
  if (ePressed && nearLad) {
    startClimb(nearLad, true);
    return;
  }

  // Hidrodinâmica da visão: ciclo de braçadas e inclinação com as ondas
  let mode = VIEW_WALK, eyeY = playerState.y + 1.65, pit = fpvView.pit, rollZ = 0;
  if (!onLand) {
    if (l > 0.08) {
      swimStrokePhase += dt * (keys.ShiftLeft || keys.ShiftRight ? 7.2 : 4.8);
    } else {
      swimStrokePhase += dt * 1.8;
    }
    // O balanço entra aos poucos ao cair na água ou vir andando do raso
    const strokeDip = (l > 0.08 ? Math.sin(swimStrokePhase) * 0.05 : Math.sin(swimStrokePhase) * 0.025) * swimMix;
    const strokeRoll = l > 0.08 ? Math.cos(swimStrokePhase) * 0.035 * swimMix : 0;

    // Declividade da onda nos olhos do nadador
    const sampleDist = 0.6;
    const h0 = waveHeightAt(playerState.wx, playerState.wz);
    const hFwd = waveHeightAt(playerState.wx + sn * sampleDist, playerState.wz + cs * sampleDist);
    const hRight = waveHeightAt(playerState.wx + cs * sampleDist, playerState.wz - sn * sampleDist);
    const targetSlopePitch = Math.atan2(hFwd - h0, sampleDist) * 0.35;
    const targetSlopeRoll = -Math.atan2(hRight - h0, sampleDist) * 0.35;

    if (playerState.wet) {
      swimPitch += (targetSlopePitch - swimPitch) * Math.min(1, dt * 7);
      swimRoll += ((targetSlopeRoll + strokeRoll) - swimRoll) * Math.min(1, dt * 7);

      // Linha d'água autêntica: olhos a ~16 cm da água com leve oscilação de braçada
      mode = VIEW_SWIM;
      eyeY = hw + 0.16 + strokeDip;
      pit = fpvView.pit + swimPitch;
      rollZ = swimRoll;

      if (l > 0.15) {
        if (Math.random() < dt * 2.5) {
          spawnRipple(playerState.wx + sn * 0.65, playerState.wz + cs * 0.65, 0.45, 0.8);
        }
      }
    } else {
      // Queda física no ar: câmera acompanha a altitude real de queda do jogador
      swimPitch += (0 - swimPitch) * Math.min(1, dt * 10);
      swimRoll += (0 - swimRoll) * Math.min(1, dt * 10);
      mode = VIEW_AIR;
    }
  } else {
    swimPitch += (0 - swimPitch) * Math.min(1, dt * 8);
    swimRoll += (0 - swimRoll) * Math.min(1, dt * 8);
    if (!playerState.wet) mode = VIEW_AIR;
  }
  // Balanço dos passos em terra firme (`wet` em terra quer dizer com os pés no chão; fora dele, no ar)
  const stepping = onLand && playerState.wet && !playerState.dive;
  const bobL = walkBob(dt, stepping ? curSwimSpeed : 0, stepping);
  if (stepping) {
    // O som do passo cai no ponto mais baixo da cabeça, no mesmo quadro em que a câmera chega lá
    if (bobL.foot) walkStep(playerState.wx, playerState.wz, feet, bobL.foot, curSwimSpeed);
    eyeY += bobL.dy;
    rollZ += bobL.roll;
    pit += bobL.pit;
  }
  // Subiu na beirada neste quadro: já de pé em cima dela (a câmera sobe da água até lá na transição)
  if (climbedOut) {
    mode = VIEW_WALK;
    eyeY = playerState.y + 1.65;
    pit = fpvView.pit;
    rollZ = 0;
  }
  // Troca de modo (pisar no raso, cair n'água, subir no píer, voltar à tona): a câmera vai contínua ao novo alvo
  const v = stepViewBlend(fpvBlend, mode, playerState.wx, eyeY, playerState.wz, pit, rollZ, dt);
  camera.position.set(v.x - curRefX, v.y, v.z - curRefZ);
  camera.rotation.set(v.pit, fpvView.yaw, v.roll, 'YXZ');

  const msg = performance.now() < hazardMsgUntil ? hazardMsg : nearLad ? 'Escada [E]' : boardSide ? 'Embarcar [E]' : ledge ? 'Subir [Pular]' : curTerH >= ILHAS.SEA ? 'Na ilha' : canDiveAt(playerState.wx, playerState.wz) ? 'Na água · Mergulhar [C]' : 'Na água';
  hudMode(msg, nearLad ? 'Escada' : boardSide ? 'Embarcar' : null);
}

export function updFPV(dt: number, camera: THREE.PerspectiveCamera, scene: THREE.Scene): void {
  if (!GAME.canControl) return;
  if (playerState.m === 'swim') return updSwim(dt, camera);
  if (playerState.m === 'climb') return updClimb(dt, camera, scene);

  const W = shipModel.walk;
  const isSprinting = !!(keys.ShiftLeft || keys.ShiftRight || VIRTUAL_ANALOGS.sprint || Math.hypot(joy.dx, joy.dy) > 0.85);
  const sp = isSprinting ? TUNING.shipRunSpeed : TUNING.shipWalkSpeed;
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy,
      r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
  if (interactionState.grab) f = r = 0;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }
  const sn = Math.sin(fpvView.yaw), cs = Math.cos(fpvView.yaw);
  const mvx = (-sn * f + cs * r) * sp;
  const mvz = (-cs * f - sn * r) * sp;
  const nx = fpvView.x + mvx * dt;
  const nz = fpvView.z + mvz * dt;

  if (playerState.air) {
    const ok = (x: number, z: number) => {
      if (z < -5.7 || z > 5.0) return false;
      const y = W.g(x, z, fpvView.y);
      if (y - fpvView.y > 0.3) return false;
      if (W.hit(x, z, y)) return false;
      return !(Math.abs(x) > W.edge(z, y) - 0.22 && fpvView.y <= W.rY(z) + 0.1);
    };
    if (ok(nx, fpvView.z)) fpvView.x = nx;
    if (ok(fpvView.x, nz)) fpvView.z = nz;
  } else {
    if (W.ok(nx, fpvView.z, fpvView.x, fpvView.z, fpvView.y)) fpvView.x = nx;
    if (W.ok(fpvView.x, nz, fpvView.x, fpvView.z, fpvView.y)) fpvView.z = nz;
    if (!interactionState.grab && (keys.Space || interactionState.tJump)) {
      const inCabin = fpvView.z < -2.40 && fpvView.y < 1.25;
      const inHold = fpvView.y < -0.6;
      playerState.vy = inHold ? 1.29 : inCabin ? 2.79 : TUNING.jumpShip;
      playerState.air = true;
    }
  }

  if (playerState.air) {
    playerState.vy -= TUNING.gravityShip * dt;
    fpvView.y += playerState.vy * dt;
    // Teto da cabine do capitão: limita altura do salto no interior (teto a y = 2.55)
    if (fpvView.z < -2.40 && fpvView.y < 1.25 && fpvView.y > 0.88) {
      fpvView.y = 0.88;
      playerState.vy = Math.min(0, playerState.vy);
    }
    // Forro do porão (o convés): a cabeça não passa dele
    if (fpvView.y < -0.6 && fpvView.y > -1.38) {
      fpvView.y = -1.38;
      playerState.vy = Math.min(0, playerState.vy);
    }
    const g = W.g(fpvView.x, fpvView.z, fpvView.y);
    const out = Math.abs(fpvView.x) - W.wr(fpvView.z);
    if (out > 0.08 || (fpvView.y <= g && out > 0)) {
      const ch = Math.cos(shipState.hd), sh = Math.sin(shipState.hd);
      goOverboard(mvx * ch + mvz * sh, -mvx * sh + mvz * ch, camera, scene);
      return updSwim(dt, camera);
    }
    if (fpvView.y <= g && playerState.vy <= 0) {
      fpvView.y = g;
      playerState.vy = 0;
      playerState.air = false;
    }
  } else {
    fpvView.y += (W.g(fpvView.x, fpvView.z, fpvView.y) - fpvView.y) * Math.min(1, dt * 10);
  }

  if (playerState.air) {
    interactionState.near = null;
    mk.visible = false;
    hud();
  } else {
    updInter(dt);
  }

  const bobS = walkBob(dt, playerState.air ? 0 : l * sp, !playerState.air);
  camera.position.set(fpvView.x, fpvView.y + 1.65 + bobS.dy, fpvView.z);
  camera.rotation.set(fpvView.pit + bobS.pit, fpvView.yaw, bobS.roll);
  toWorld();
}
