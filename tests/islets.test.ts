import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HALF_WORLD, WORLD_SIZE } from '../src/core/torus';
import { ISLET_DEFS, ISLET_MAX_Y, ISLET_REACH_K, isletHeight } from '../src/world/islands/isletLayout';
import { ISLETS, LANDMARKS } from '../src/world/islands/landmarks';
import { LAYOUT, SEAM_MARGIN, torusDistance } from '../src/world/islands/layout';
import { buildIslet, IsletProps } from '../src/world/islands/isletProps';
import { baseH } from '../src/world/terrain/heightField';
import { groundHeightPure, terrainHeightPure } from '../src/world/terrain/groundPure';
import { cylCollider } from '../src/world/islands/colliders';

describe('ilhotas', () => {
  it('layout: distâncias mínimas e folga da emenda', () => {
    expect(ISLET_DEFS.length).toBe(9);
    for (const a of ISLET_DEFS) {
      for (const f of Object.values(LAYOUT)) expect(torusDistance(a, f)).toBeGreaterThanOrEqual(900);
      for (const b of ISLET_DEFS) if (a !== b) expect(torusDistance(a, b)).toBeGreaterThanOrEqual(900);
      expect(Math.max(Math.abs(a.x), Math.abs(a.z)) + a.r * ISLET_REACH_K).toBeLessThanOrEqual(HALF_WORLD - 300);
      expect(Math.max(Math.abs(a.x), Math.abs(a.z))).toBeLessThanOrEqual(HALF_WORLD - SEAM_MARGIN);
    }
  });

  it('ficam fora de LANDMARKS (bússola/teleportes) e dentro do teto de altura', () => {
    expect(LANDMARKS.length).toBe(6);
    expect(ISLETS.length).toBe(ISLET_DEFS.length);
    for (const d of ISLET_DEFS) {
      expect(d.peak).toBeLessThanOrEqual(ISLET_MAX_Y);
      expect(isletHeight(d, 0, 0)).toBeCloseTo(d.peak, 5);
    }
  });

  it('terreno: pico no centro, mar fora, periódico e igual ao do servidor', () => {
    for (const d of ISLET_DEFS) {
      expect(baseH(d.x, d.z)).toBeCloseTo(d.peak, 1);
      expect(baseH(d.x + d.r * 3, d.z)).toBeLessThan(-15);
      expect(baseH(d.x + WORLD_SIZE, d.z - WORLD_SIZE)).toBeCloseTo(baseH(d.x, d.z), 6);
      expect(terrainHeightPure(d.x, d.z)).toBeCloseTo(baseH(d.x, d.z), 6);
      expect(groundHeightPure(d.x, d.z, 0, 5)).toBeGreaterThan(d.peak - 0.5);
    }
    expect(terrainHeightPure(100, 1000)).toBeLessThan(-20); // mar aberto
  });

  it('vegetação: contagens e colisores determinísticos, tudo em terra', () => {
    const pg = new THREE.BufferGeometry();
    const a = buildIslet(ISLET_DEFS[0], pg, pg);
    const b = buildIslet(ISLET_DEFS[0], pg, pg);
    expect(a.colliders).toEqual(b.colliders);
    for (const d of ISLET_DEFS) {
      const i = buildIslet(d, pg, pg);
      const [palms, rocks] = i.group.children as THREE.InstancedMesh[];
      expect(palms.count).toBeGreaterThan(0);
      expect(palms.count).toBeLessThanOrEqual(d.palms);
      expect(rocks.count).toBeLessThanOrEqual(d.rocks);
      expect(i.colliders.length).toBe(palms.count + rocks.count);
    }
    expect(cylCollider(0, 0, 1, 0, 1).hz).toBe(-1);
  });

  it('IsletProps: no máximo uma ilhota visível perto, nenhuma no mar aberto, imagem mais próxima', () => {
    const p = new IsletProps();
    expect(p.group.children.length).toBe(9);
    p.update(100, 1000, 300);
    expect(p.islets.filter((i) => i.group.visible).length).toBe(0);
    const d = ISLET_DEFS[4];
    p.update(d.x + 100, d.z, 300);
    expect(p.islets.filter((i) => i.group.visible).length).toBe(1);
    p.update(d.x + WORLD_SIZE + 100, d.z, 300);
    expect(p.islets[4].group.position.x).toBeCloseTo(d.x + WORLD_SIZE);
    expect(p.colliders().length).toBe(p.islets.reduce((n, i) => n + i.colliders.length, 0));
    const t0 = performance.now();
    for (let k = 0; k < 20000; k++) baseH(d.x + (k % 50), d.z);
    console.log('baseH na ilhota µs', ((performance.now() - t0) * 1000) / 20000);
    p.dispose();
  });
});
