// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { baseH } from '../src/world/terrain/heightField';
import { CAVEIRA, LUA, SPAWN, toWorld } from '../src/world/islands/landmarks';
import { luaHeight, luaShoreRadius } from '../src/world/islands/luaIsland';
import { BODY_HEIGHT, ColliderSet, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands: Ilha da Lua Minguante no mapa', () => {
  it('fica a ~1,2 km da partida, longe da Caveira, com a baía virada para quem vem do posto pirata', () => {
    const d = Math.hypot(LUA.x - SPAWN.x, LUA.z - SPAWN.z);
    expect(d).toBeGreaterThan(1190);
    expect(d).toBeLessThan(1210);
    expect(Math.hypot(LUA.x - CAVEIRA.x, LUA.z - CAVEIRA.z)).toBeGreaterThan(600);
    // +x local (para onde a baía abre) aponta para a partida
    const [fx, fz] = toWorld(LUA, 1, 0);
    expect(((fx - LUA.x) * (SPAWN.x - LUA.x) + (fz - LUA.z) * (SPAWN.z - LUA.z)) / d).toBeGreaterThan(0.99);
  });

  it('o relevo é o do modelo, com mar livre em volta e na baía', () => {
    for (const [lx, lz] of [[-30, 0], [-24.5, -4.5], [0, 30], [-10, -32]]) {
      const [x, z] = toWorld(LUA, lx, lz);
      expect(baseH(x, z), `(${lx}, ${lz})`).toBeCloseTo(luaHeight(lx, lz), 5);
    }
    // Baía funda (o navio cabe)
    const [bx, bz] = toWorld(LUA, 8, -3);
    expect(baseH(bx, bz)).toBeLessThan(-4);
    for (let lx = -150; lx <= 150; lx += 3) {
      for (let lz = -150; lz <= 150; lz += 3) {
        const r = luaShoreRadius(lx, lz);
        if (r < 2.4 || r > 3) continue;
        const [x, z] = toWorld(LUA, lx, lz);
        expect(baseH(x, z), `(${lx}, ${lz})`).toBeLessThan(-3);
      }
    }
  });
});

describe('world/islands: galeão partido da Lua Minguante', () => {
  it('entra-se na metade da proa pela quebra do casco, subindo da água no porão, mas não pelo costado', async () => {
    const { landmarkGroundY } = await import('../src/world/islands/groundMesh');
    const { buildLuaIsland, WRECK } = await import('../src/world/islands/luaBuild');
    const isl = buildLuaIsland();
    const set = new ColliderSet();
    set.addAll(isl.colliders);
    const gy = landmarkGroundY(LUA);
    const ground = (x: number, z: number, feet: number) => Math.max(gy(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
    const out = { x: 0, z: 0 };
    const walk = (from: [number, number], to: [number, number]) => {
      let [x, z] = from;
      // começa no assoalho do porão (não no convés, que fica por cima)
      let feet = Math.max(gy(x, z), set.topAt(x, z, 1.5));
      const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05);
      for (let i = 0; i < n; i++) {
        x += (to[0] - from[0]) / n;
        z += (to[1] - from[1]) / n;
        set.resolve(x, z, feet + STEP_HEIGHT, feet + BODY_HEIGHT, PLAYER_RADIUS, out);
        x = out.x;
        z = out.z;
        feet = ground(x, z, feet);
      }
      return [x, z];
    };
    // Pontos no casco da proa (x ao longo da quilha, z para o lado), levados ao chão da ilha
    const w = WRECK.bow;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(w.x, w.y, w.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(w.rx, w.ry, w.rz)), new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-w.cx, 0, 0));
    const at = (hx: number, hz: number): [number, number] => {
      const v = new THREE.Vector3(hx, 0.5, hz).applyMatrix4(m);
      return [v.x, v.z];
    };
    // A quebra dá para a água: o assoalho do porão aparece ali a menos de 1,7 m da superfície, então nadando até
    // a quebra dá para subir nele (Pular)
    const brk = at(14.5, 0);
    const floor = set.topAt(brk[0], brk[1], 1.5);
    expect(floor).toBeGreaterThan(-0.3);
    expect(floor).toBeLessThan(1.7);
    // Lá dentro, anda-se pelo porão até o mastro de vante
    const target = at(18.2, 0);
    const inside = walk(brk, target);
    expect(Math.hypot(inside[0] - target[0], inside[1] - target[1])).toBeLessThan(0.6);
    // Pelo costado inteiro não se entra
    const blocked = walk(at(18.2, 7), target);
    expect(Math.hypot(blocked[0] - target[0], blocked[1] - target[1])).toBeGreaterThan(1.5);
  }, 60000);
});
