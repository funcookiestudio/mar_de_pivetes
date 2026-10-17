import * as THREE from 'three';
import { cameraState, fpvView, interactionState, joy, keys, originRef, playerState, shipState, VIRTUAL_ANALOGS } from '../core/state';
import { ILHAS } from '../world/archipelago';
import { getWaveDisplacement, waveHeightAt } from '../world/ocean';
import { spawnRipple, spawnSplash } from '../world/weather';
import { shipModel } from '../ship/ship';
import { PLAYER_RADIUS, WORLD_COLLIDERS } from '../world/islands/colliders';
import { DIVE, pushOutOfHull, stepBreath, swimDirection } from './dive';
import { fpvBlend, stepViewBlend, VIEW_DIVE } from './viewBlend';

const _v = new THREE.Vector3();
const _push = { x: 0, z: 0 };
const _hull = { x: 0, y: 0, z: 0 };
let phase = 0;
let roll = 0;
/** Há quanto tempo (s) está sem fôlego. */
let breathless = 0;
/** Afundou por cair de alto, sem querer mergulhar: boia de volta sozinho até nadar. */
let autoRise = false;

/** Botão/tecla de descer (C ou o botão de mergulho). */
export const diveDownHeld = () => !!(keys.KeyC || interactionState.tDive);
const upHeld = () => !!(keys.Space || interactionState.tJump);

/**
 * Afunda a partir da superfície (mergulho de pato) ou ao cair de alto na água (`plunge`), com velocidade vertical
 * `vy` < 0.
 */
export function startDive(vy: number, plunge = false): void {
  autoRise = plunge;
  const hw = waveHeightAt(playerState.wx, playerState.wz);
  playerState.dive = true;
  playerState.wet = true;
  playerState.air = false;
  playerState.onLand = false;
  playerState.vy = vy;
  // Os olhos logo abaixo da onda: senão volta à tona no mesmo quadro
  playerState.y = Math.min(playerState.y, hw - 0.2 - DIVE.SWIM_EYE);
  spawnSplash(playerState.wx, playerState.wz, 8, 0.7);
  spawnRipple(playerState.wx, playerState.wz, 0.8, 1.2);
}

/** Dá para mergulhar aqui: água com pelo menos ~1,6 m de fundo sob o nadador. */
export function canDiveAt(x: number, z: number): boolean {
  return waveHeightAt(x, z) - ILHAS.tH(x, z) > 1.6;
}

/** Profundidade dos olhos (m abaixo da onda) do mergulhador. */
export function diveDepth(): number {
  return Math.max(0, waveHeightAt(playerState.wx, playerState.wz) - (playerState.y + DIVE.SWIM_EYE));
}

/**
 * Um quadro de nado submerso: anda para onde se olha, sobe (Pular) e desce (C / botão), bate no fundo, nos tetos,
 * nas construções e no casco, gasta o fôlego. Devolve o texto do HUD, ou null se voltou à tona neste quadro.
 */
export function updDive(dt: number, camera: THREE.PerspectiveCamera): string | null {
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.dy;
  let r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.dx;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }
  const up = (upHeld() ? 1 : 0) - (diveDownHeld() ? 1 : 0);
  const sprint = !!(keys.ShiftLeft || keys.ShiftRight || VIRTUAL_ANALOGS.sprint || Math.hypot(joy.dx, joy.dy) > 0.85);
  const moving = l > 0.08 || up !== 0;
  if (moving) autoRise = false;
  playerState.o2 = stepBreath(playerState.o2, dt, true, sprint && moving);
  const rescue = playerState.o2 <= 0;
  breathless = rescue ? breathless + dt : 0;

  // Velocidade alvo: para onde se olha, mais subir/descer; parado, o empuxo leva devagar para cima
  const sp = sprint ? DIVE.SPRINT : DIVE.SPEED;
  const d = swimDirection(fpvView.yaw, fpvView.pit, f, r);
  let tx = d.x * sp;
  let tz = d.z * sp;
  let ty = d.y * sp + up * DIVE.VERTICAL + (moving ? 0 : autoRise ? DIVE.PLUNGE_RISE : DIVE.BUOYANCY);
  if (rescue) {
    // Sem fôlego: sobe à força, quase sem controle
    tx *= 0.3;
    tz *= 0.3;
    ty = DIVE.RESCUE_RISE;
  }
  // Inércia da água: acelera e freia aos poucos (mais rápido para frear um mergulho de cima)
  const a = 1 - Math.exp(-dt * 2.6);
  playerState.vx += (tx - playerState.vx) * a;
  playerState.vz += (tz - playerState.vz) * a;
  playerState.vy += (ty - playerState.vy) * (1 - Math.exp(-dt * (playerState.vy < -2 ? 3.2 : 2.6)));

  // A ondulação do mar empurra pouco quem está fundo
  const hw0 = waveHeightAt(playerState.wx, playerState.wz);
  let eye = playerState.y + DIVE.SWIM_EYE;
  const sway = 0.14 * Math.exp(-(hw0 - eye) * 0.35);
  const wd = getWaveDisplacement(playerState.wx, playerState.wz);
  playerState.wx += (playerState.vx + wd.x * sway) * dt;
  playerState.wz += (playerState.vz + wd.z * sway) * dt;
  eye += playerState.vy * dt;

  // Construções (estacas do píer, cascos, paredes): o corpo deitado ocupa ~0,55 m abaixo dos olhos até a cabeça
  if (WORLD_COLLIDERS.resolve(playerState.wx, playerState.wz, eye - 0.55, eye + 0.2, PLAYER_RADIUS, _push)) {
    playerState.wx = _push.x;
    playerState.wz = _push.z;
    playerState.vx *= 0.5;
    playerState.vz *= 0.5;
  }

  // Fundo (terreno ou o topo de uma construção) e teto (a base de uma laje ou convés por cima)
  const floor = Math.max(ILHAS.tH(playerState.wx, playerState.wz), WORLD_COLLIDERS.topAt(playerState.wx, playerState.wz, eye - DIVE.EYE_OVER_GROUND + 0.3));
  if (eye < floor + DIVE.EYE_OVER_GROUND) {
    eye = floor + DIVE.EYE_OVER_GROUND;
    playerState.vy = Math.max(0, playerState.vy);
  }
  // Preso sob um teto sem fôlego (dentro de um naufrágio): depois de uns segundos desmaia e boia até a tona
  const ceil = breathless > 4 ? Infinity : WORLD_COLLIDERS.bottomAt(playerState.wx, playerState.wz, eye - 0.3);
  if (eye > ceil - DIVE.EYE_UNDER_CEILING) {
    eye = ceil - DIVE.EYE_UNDER_CEILING;
    playerState.vy = Math.min(0, playerState.vy);
  }

  // Casco do navio: passa por baixo da quilha, não por dentro
  const sh = shipModel.ship;
  sh.updateMatrixWorld(true);
  const refX = originRef ? originRef.x : shipState.px;
  const refZ = originRef ? originRef.z : shipState.pz;
  _v.set(playerState.wx - refX, eye, playerState.wz - refZ);
  sh.worldToLocal(_v);
  if (pushOutOfHull(_v.x, _v.y, _v.z, PLAYER_RADIUS, _hull)) {
    _v.set(_hull.x, _hull.y, _hull.z);
    sh.localToWorld(_v);
    playerState.wx = refX + _v.x;
    playerState.wz = refZ + _v.z;
    eye = _v.y;
    playerState.vx *= 0.5;
    playerState.vz *= 0.5;
    playerState.vy = Math.min(0, playerState.vy);
  }

  const hw = waveHeightAt(playerState.wx, playerState.wz);
  playerState.y = eye - DIVE.SWIM_EYE;
  playerState.speed = 0;
  playerState.onLand = false;

  // De volta à tona: respira e continua nadando na superfície
  if (eye > hw - DIVE.SURFACE_EPS && playerState.vy > -0.2 && ceil > hw + 0.1) {
    playerState.dive = false;
    playerState.y = hw - 1.0;
    playerState.vy = 0;
    spawnRipple(playerState.wx, playerState.wz, 1.0, 1.4);
    if (Math.hypot(playerState.vx, playerState.vz) > 0.6 || rescue) spawnSplash(playerState.wx, playerState.wz, 6, 0.6);
    return null;
  }

  // Visão: balanço leve das pernadas
  const kick = Math.hypot(playerState.vx, playerState.vz, playerState.vy);
  phase += dt * (1.2 + kick * 2.2);
  roll += (Math.sin(phase) * 0.025 * Math.min(1, kick) - roll) * Math.min(1, dt * 5);
  // Vindo da superfície, os olhos e a inclinação descem contínuos até o alvo do mergulho
  const v = stepViewBlend(fpvBlend, VIEW_DIVE, playerState.wx, eye + Math.sin(phase * 2) * 0.02 * Math.min(1, kick), playerState.wz, fpvView.pit, roll, dt);
  camera.position.set(v.x - refX, v.y, v.z - refZ);
  camera.rotation.set(v.pit, fpvView.yaw, v.roll, 'YXZ');

  if (rescue) return 'Sem fôlego!';
  return `Mergulho · ${Math.max(0, hw - eye).toFixed(1)} m`;
}

let hudBtn = '';
let hudO2 = -1;

/** Botão de mergulho (só nadando no mar) e barra de fôlego (mergulhando ou recuperando o ar). Chamado todo quadro. */
export function updDiveHud(): void {
  const swimming = cameraState.fpv && playerState.m === 'swim';
  const btn = !swimming ? '' : playerState.dive ? 'down' : playerState.wet && !playerState.onLand ? 'dive' : '';
  if (btn !== hudBtn) {
    hudBtn = btn;
    const el = document.getElementById('btn-dive');
    if (el) {
      el.classList.toggle('on', !!btn);
      const lb = el.querySelector('.dive-label');
      if (lb) lb.textContent = btn === 'down' ? 'DESCER' : 'MERGULHO';
    }
  }
  // Barra só muda de 1 em 1% (sem mexer no DOM todo quadro)
  const o2 = swimming && (playerState.dive || playerState.o2 < 0.995) ? Math.round(playerState.o2 * 100) : -1;
  if (o2 !== hudO2) {
    hudO2 = o2;
    const bar = document.getElementById('o2');
    if (bar) {
      bar.classList.toggle('on', o2 >= 0);
      bar.classList.toggle('low', o2 >= 0 && o2 < 25);
      const u = bar.querySelector('u') as HTMLElement | null;
      if (u) u.style.width = Math.max(0, o2) + '%';
    }
  }
}
