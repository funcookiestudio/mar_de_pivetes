// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { OCCLUSION_EVERY, ProceduralLensFlare } from '../src/ocean/light/LensFlare';

describe('lens flare: oclusão a 10 Hz', () => {
  const setup = (blocked: boolean) => {
    const flare = new ProceduralLensFlare();
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
    cam.position.set(0, 5, 0);
    cam.lookAt(0, 20, 400); // olhando para o sol
    cam.updateMatrixWorld(true);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    wall.position.set(0, 20, 100);
    wall.updateMatrixWorld(true);
    const sun = new THREE.Vector3(0, 20, 400).sub(cam.position).normalize();
    const spy = vi.spyOn(THREE.Raycaster.prototype, 'intersectObjects');
    return { flare, cam, sun, occluders: blocked ? [wall] : [], spy };
  };

  it('faz o raycast uma vez por intervalo, não a cada quadro', () => {
    const { flare, cam, sun, occluders, spy } = setup(true);
    for (let i = 0; i < 60; i++) flare.update(cam, sun, new THREE.Color(1, 1, 1), occluders, 1 / 60);
    // 60 quadros = 1 s: o primeiro mais ~1/OCCLUSION_EVERY
    expect(spy.mock.calls.length).toBeLessThanOrEqual(Math.ceil(1 / OCCLUSION_EVERY) + 2);
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(5);
    spy.mockRestore();
  });

  it('o resultado guardado continua valendo entre um teste e o outro (parede na frente: some o flare)', () => {
    const { flare, cam, sun, occluders, spy } = setup(true);
    for (let i = 0; i < 90; i++) flare.update(cam, sun, new THREE.Color(1, 1, 1), occluders, 1 / 60);
    expect(flare.group.visible).toBe(false);
    spy.mockRestore();
  });

  it('sem nada na frente o flare aparece', () => {
    const { flare, cam, sun, occluders, spy } = setup(false);
    for (let i = 0; i < 30; i++) flare.update(cam, sun, new THREE.Color(1, 1, 1), occluders, 1 / 60);
    expect(flare.group.visible).toBe(true);
    spy.mockRestore();
  });
});
