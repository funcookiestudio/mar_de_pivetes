// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { actionOf, advancePhase, cycleLength, poseFor, RUN_SPEED, type Action } from '../src/ship/remote/piratePose';
import { createPirate, pirateGeometry, PIRATE_HEIGHT } from '../src/ship/remote/pirateModel';
import { RemoteCharacter } from '../src/ship/remote/remoteCharacter';
import { AIR_BIT, LAND_BIT, MODE, NOT_ABOARD, decodeState, encodeState, type NetState } from '../src/net/protocol';

const state = (extra: Partial<NetState> = {}): NetState => ({
  sx: 0, sz: 0, sy: 0, hd: 0, v: 0, heel: 0, pitch: 0, sail: 0, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 1, px: 0, py: 0, pz: 0, yaw: 0, ...extra,
});

describe('multiplayer: ação do personagem dos outros', () => {
  it('deduz a ação do modo, dos bits de estado e da velocidade', () => {
    expect(actionOf(MODE.ship, 0)).toBe('idle');
    expect(actionOf(MODE.ship, 2.5)).toBe('walk');
    expect(actionOf(MODE.ship, RUN_SPEED + 0.5)).toBe('run');
    expect(actionOf(MODE.ship | AIR_BIT, 2)).toBe('air');
    expect(actionOf(MODE.climb, 0)).toBe('climb');
    // `swim` sem o bit de chão é nado de verdade; com ele, é caminhada em terra ou vadeando
    expect(actionOf(MODE.swim, 2)).toBe('swim');
    expect(actionOf(MODE.swim, 0)).toBe('tread');
    expect(actionOf(MODE.swim | LAND_BIT, 2.5)).toBe('walk');
    expect(actionOf(MODE.swim | LAND_BIT, 0)).toBe('idle');
    expect(actionOf(MODE.swim | AIR_BIT, 2)).toBe('air');
  });

  it('os bits de estado vão e voltam no pacote, junto com o modo', () => {
    const s = state({ mode: MODE.swim | LAND_BIT | AIR_BIT });
    const back = decodeState(encodeState(s))!;
    expect(back.mode).toBe(MODE.swim | LAND_BIT | AIR_BIT);
  });
});

describe('multiplayer: pose do pirata', () => {
  const ACTIONS: Action[] = ['idle', 'walk', 'run', 'air', 'swim', 'tread', 'climb'];

  it('é finita e limitada em qualquer fase', () => {
    for (const a of ACTIONS) {
      for (let i = 0; i <= 200; i++) {
        const p = poseFor(a, (i / 200) * 12 * Math.PI);
        for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
        expect(Math.abs(p.bob)).toBeLessThan(0.1);
        expect(Math.abs(p.lean)).toBeLessThan(1.6);
      }
    }
  });

  it('andando, os braços e as pernas se alternam e o corpo desce quando os pés se abrem', () => {
    const p = poseFor('walk', Math.PI / 2);
    expect(p.legL).toBeCloseTo(-p.legR, 6);
    expect(p.armL).toBeCloseTo(-p.armR, 6);
    // Braço do mesmo lado da perna que vai para trás vai para a frente
    expect(Math.sign(p.armL)).toBe(-Math.sign(p.legL));
    expect(p.bob).toBeLessThan(poseFor('walk', 0).bob);
    expect(poseFor('run', Math.PI / 2).legL).toBeGreaterThan(p.legL);
  });

  it('nadando, o tronco fica quase deitado; boiando e subindo, em pé', () => {
    expect(poseFor('swim', 0).lean).toBeGreaterThan(1.1);
    expect(poseFor('tread', 0).lean).toBe(0);
    expect(poseFor('climb', 0).lean).toBeLessThan(0.3);
  });

  it('a fase anda pela distância (passos e escada) e para quando o jogador para', () => {
    const one = advancePhase('walk', 0, 1, 2.75);
    expect(one).toBeCloseTo((2 * Math.PI * 2.75) / cycleLength(2.75), 6);
    expect(advancePhase('walk', 1, 1, 0)).toBe(1);
    expect(advancePhase('climb', 1, 1, 0, 0)).toBe(1);
    expect(advancePhase('climb', 0, 1, 0, 0.9)).toBeCloseTo(2 * Math.PI, 6);
    expect(advancePhase('climb', 0, 1, 0, -0.9)).toBeCloseTo(2 * Math.PI, 6);
  });
});

describe('multiplayer: modelo do pirata', () => {
  it('é um modelo leve, de 5 malhas que dividem geometria e material', () => {
    const a = createPirate(), b = createPirate();
    const meshes = (r: THREE.Object3D) => {
      const m: THREE.Mesh[] = [];
      r.traverse((o) => (o as THREE.Mesh).isMesh && m.push(o as THREE.Mesh));
      return m;
    };
    const ma = meshes(a.root), mb = meshes(b.root);
    expect(ma.length).toBe(5);
    ma.forEach((m, i) => {
      expect(m.geometry).toBe(mb[i].geometry);
      expect(m.material).toBe(mb[i].material);
    });
    const g = pirateGeometry();
    const tris = [g.torso, g.arm, g.leg].map((x) => x.attributes.position.count / 3);
    expect(tris[0] + tris[1] * 2 + tris[2] * 2).toBeLessThan(300);
  });

  it('tem a altura de uma pessoa, com os pés no chão', () => {
    const { root } = createPirate();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    expect(box.min.y).toBeGreaterThan(-0.05);
    expect(box.min.y).toBeLessThan(0.1);
    expect(box.max.y).toBeCloseTo(PIRATE_HEIGHT, 1);
  });
});

describe('multiplayer: personagem remoto', () => {
  const run = (c: RemoteCharacter, frames: number, f: (i: number) => NetState, scene: THREE.Object3D) => {
    for (let i = 0; i < frames; i++) c.update(f(i), 1 / 60, scene, scene, true, 10);
  };

  it('andando no mundo: ação e posição seguem o estado, e olha para onde a câmera olha', () => {
    const scene = new THREE.Scene();
    const c = new RemoteCharacter('Ana');
    run(c, 60, (i) => state({ mode: MODE.swim | LAND_BIT, aboard: NOT_ABOARD, px: i * (2.75 / 60), pz: 0, py: 1, yaw: 0 }), scene);
    expect(c.action).toBe('walk');
    expect(c.speed).toBeGreaterThan(2.3);
    expect(c.rig.root.position.y).toBe(1);
    // Guinada 0 olha para −Z, e o pirata modelado olha para +Z: gira meia volta
    expect(Math.abs(Math.cos(c.rig.root.rotation.y) + 1)).toBeLessThan(1e-6);
    run(c, 30, () => state({ mode: MODE.swim | LAND_BIT, aboard: NOT_ABOARD, px: 2.75, py: 1 }), scene);
    expect(c.action).toBe('idle');
  });

  it('nadando fica deitado; na escada agarrado; no ar de braços erguidos', () => {
    const scene = new THREE.Scene();
    const c = new RemoteCharacter('Bia');
    run(c, 60, (i) => state({ mode: MODE.swim, aboard: NOT_ABOARD, px: i * (2 / 60), py: -1 }), scene);
    expect(c.action).toBe('swim');
    expect(c.rig.body.rotation.x).toBeGreaterThan(1.1);
    run(c, 60, () => state({ mode: MODE.swim, aboard: NOT_ABOARD, px: 2, py: -1 }), scene);
    expect(c.action).toBe('tread');
    expect(c.rig.body.rotation.x).toBe(0);
    run(c, 10, (i) => state({ mode: MODE.climb, py: i * 0.02 }), scene);
    expect(c.action).toBe('climb');
    run(c, 5, () => state({ mode: MODE.ship | AIR_BIT }), scene);
    expect(c.action).toBe('air');
  });

  it('trocar de navio ou de modo não gera velocidade falsa', () => {
    const scene = new THREE.Scene();
    const c = new RemoteCharacter('Caio');
    run(c, 20, () => state({ px: 0.5, pz: 1 }), scene);
    // Sai do navio: as coordenadas passam a ser do mundo (centenas de metros de diferença)
    c.update(state({ mode: MODE.swim | LAND_BIT, aboard: NOT_ABOARD, px: 800, pz: -400 }), 1 / 60, scene, scene, true, 10);
    expect(c.speed).toBe(0);
    expect(c.action).toBe('idle');
  });

  it('o nome só aparece sobre quem está fora do navio e perto', () => {
    const scene = new THREE.Scene();
    const c = new RemoteCharacter('Duda');
    c.update(state({ mode: MODE.swim | LAND_BIT, aboard: NOT_ABOARD }), 1 / 60, scene, scene, true, 20);
    expect(c.label.visible).toBe(true);
    c.update(state({ mode: MODE.swim | LAND_BIT, aboard: NOT_ABOARD }), 1 / 60, scene, scene, true, 200);
    expect(c.label.visible).toBe(false);
    c.update(state(), 1 / 60, new THREE.Group(), scene, true, 20);
    expect(c.label.visible).toBe(false);
  });
});
