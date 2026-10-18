import * as THREE from 'three';
import { worldScene } from '../core/renderer';
import { waveHeightAt } from './ocean';
import { onRebase } from '../core/rebaseCore';

const T = THREE;

interface Ripple {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  age: number;
  maxAge: number;
  initialScale: number;
  maxScale: number;
}

interface SplashParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

const ripples: Ripple[] = [];
const splashes: SplashParticle[] = [];

// Geometrias e materiais compartilhados para alta performance
const rippleGeo = new T.RingGeometry(0.3, 0.42, 16);
rippleGeo.rotateX(-Math.PI / 2);
const rippleMat = new T.MeshBasicMaterial({
  color: 0xcee9f7,
  transparent: true,
  opacity: 0.7,
  side: T.DoubleSide,
  depthWrite: false
});

const splashGeo = new T.DodecahedronGeometry(0.04, 0);
const splashMat = new T.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.2,
  metalness: 0.1,
  transparent: true,
  opacity: 0.85
});

const fxContainer = new T.Group();
fxContainer.name = 'ocean_weather_fx';
worldScene.add(fxContainer);

/** Mostra ou esconde respingos e ondulações (chave "Efeitos" do painel de FPS). */
export function setWeatherFxVisible(v: boolean): void {
  fxContainer.visible = v;
}

/**
 * Cria ondulação concêntrica de choque/queda na água
 */
export function spawnRipple(x: number, z: number, scale = 1.0, duration = 1.5): void {
  const mesh = new T.Mesh(rippleGeo, rippleMat.clone());
  mesh.position.set(x, waveHeightAt(x, z) + 0.04, z);
  mesh.scale.setScalar(scale * 0.5);
  fxContainer.add(mesh);

  ripples.push({
    mesh,
    x,
    z,
    age: 0,
    maxAge: duration,
    initialScale: scale * 0.5,
    maxScale: scale * 2.5
  });
}

/**
 * Cria partículas de respingo balístico
 */
export function spawnSplash(x: number, z: number, count = 12, force = 1.0): void {
  const baseY = waveHeightAt(x, z) + 0.05;
  const num = Math.min(count, 20);

  for (let i = 0; i < num; i++) {
    const pMesh = new T.Mesh(splashGeo, splashMat);
    pMesh.position.set(x, baseY, z);
    fxContainer.add(pMesh);

    const angle = Math.random() * Math.PI * 2;
    const speed = (0.8 + Math.random() * 1.8) * force;

    splashes.push({
      mesh: pMesh,
      vx: Math.cos(angle) * speed * 0.6,
      vy: (1.5 + Math.random() * 2.0) * force,
      vz: Math.sin(angle) * speed * 0.6,
      age: 0,
      maxAge: 0.6 + Math.random() * 0.4
    });
  }
}

/**
 * Cria rastro de esteira rápida na água (descontinuado em favor do shader contínuo de esteira)
 */
export function spawnLineWake(_x: number, _z: number, _vx: number, _vz: number): void {
  // Círculos de esteira removidos
}

/**
 * Atualiza todas as partículas e ondulações ativas
 */
export function updateWeatherFx(dt: number): void {
  // Atualiza ondulações (ripples)
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.age += dt;
    const progress = r.age / r.maxAge;

    if (progress >= 1.0) {
      fxContainer.remove(r.mesh);
      if (r.mesh.material && !Array.isArray(r.mesh.material)) {
        r.mesh.material.dispose();
      }
      ripples.splice(i, 1);
    } else {
      const curScale = r.initialScale + (r.maxScale - r.initialScale) * progress;
      r.mesh.scale.set(curScale, 1, curScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1.0 - progress);
      r.mesh.position.y = waveHeightAt(r.x, r.z) + 0.03;
    }
  }

  // Atualiza respingos (splashes)
  for (let i = splashes.length - 1; i >= 0; i--) {
    const s = splashes[i];
    s.age += dt;
    s.vy -= 9.8 * dt; // Gravidade
    s.mesh.position.x += s.vx * dt;
    s.mesh.position.y += s.vy * dt;
    s.mesh.position.z += s.vz * dt;

    const progress = s.age / s.maxAge;
    const waterY = waveHeightAt(s.mesh.position.x, s.mesh.position.z);

    if (progress >= 1.0 || (s.mesh.position.y <= waterY && s.vy < 0)) {
      fxContainer.remove(s.mesh);
      splashes.splice(i, 1);
    }
  }
}

export function getRipplesCount(): number {
  return ripples.length;
}

export function getSplashesCount(): number {
  return splashes.length;
}


// Rebase do quadro local (core/rebase.ts): ondulações e respingos andam com o mundo
onRebase((dx, dz) => {
  for (const r of ripples) {
    r.x -= dx;
    r.z -= dz;
    r.mesh.position.x -= dx;
    r.mesh.position.z -= dz;
  }
  for (const s of splashes) {
    s.mesh.position.x -= dx;
    s.mesh.position.z -= dz;
  }
});
