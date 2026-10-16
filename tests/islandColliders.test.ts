// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { boxCollider, ColliderSet, cylCollider, moveCollider, BODY_HEIGHT, PLAYER_RADIUS, STEP_HEIGHT } from '../src/world/islands/colliders';

describe('world/islands/colliders: consultas', () => {
  it('topo da caixa é chão só quando dá para subir; fora dela não há chão', () => {
    const set = new ColliderSet();
    set.add(boxCollider(0, 0, 4, 2, 0, 0.6, 0.9));
    expect(set.topAt(0, 0, 1.2)).toBeCloseTo(0.9);
    expect(set.topAt(0, 0, 0.5)).toBe(-Infinity); // alto demais para quem está embaixo
    expect(set.topAt(3, 0, 5)).toBe(-Infinity);
  });

  it('caixa girada e rampa: o topo segue a inclinação no z local', () => {
    const set = new ColliderSet();
    set.add(boxCollider(10, 10, 2, 10, Math.PI / 2, 0, 1, 0.1));
    // Girada 90°: o z local aponta para +x do mundo
    expect(set.topAt(10 + 4, 10, 9)).toBeCloseTo(1.4);
    expect(set.topAt(10 - 4, 10, 9)).toBeCloseTo(0.6);
  });

  it('empurra para fora de caixas e cilindros que cruzam a faixa do corpo, e ignora o que está abaixo dos pés', () => {
    const set = new ColliderSet();
    set.add(boxCollider(0, 0, 2, 2, 0, 0, 3));
    set.add(cylCollider(10, 0, 0.5, 0, 3));
    set.add(boxCollider(20, 0, 2, 2, 0, 0, 0.3));
    const out = { x: 0, z: 0 };
    expect(set.resolve(0.9, 0, 0.45, 1.75, 0.3, out)).toBe(true);
    expect(out.x).toBeCloseTo(1.3);
    expect(set.resolve(10.5, 0, 0.45, 1.75, 0.3, out)).toBe(true);
    expect(Math.hypot(out.x - 10, out.z)).toBeCloseTo(0.8);
    expect(set.resolve(20, 0, 0.45, 1.75, 0.3, out)).toBe(false);
  });

  it('mover um colisor equivale a girar e deslocar o conjunto (como PropBuilder.group)', () => {
    const k = moveCollider(boxCollider(2, 0, 1, 1, 0, 0, 1), 5, 1, 5, Math.PI / 2);
    // (2, 0) girado 90° em y vai para (0, −2)
    expect(k.x).toBeCloseTo(5);
    expect(k.z).toBeCloseTo(3);
    expect(k.y1).toBeCloseTo(2);
  });
});

/** Caminhada simplificada como a do jogador: anda em passos curtos, empurra para fora e acompanha o chão. */
async function islandWalker() {
  const { meshHeight } = await import('../src/world/islands/groundMesh');
  const { PIRATE_OUTPOST: O } = await import('../src/world/islands/landmarks');
  const { buildPirateOutpost } = await import('../src/world/islands/pirateOutpost');
  const { buildPirateDock } = await import('../src/world/islands/pirateDock');
  const { buildPirateDetails } = await import('../src/world/islands/pirateDetails');
  const outpost = buildPirateOutpost();
  const set = new ColliderSet();
  set.addAll([...outpost.colliders, ...buildPirateDock().colliders, ...buildPirateDetails(outpost.occupied, outpost.fortY).colliders], O.x, 0, O.z);
  const ground = (x: number, z: number, feet: number) => Math.max(meshHeight(x, z), set.topAt(x, z, feet + STEP_HEIGHT));
  const out = { x: 0, z: 0 };
  /** Anda em linha reta (coordenadas locais da ilha) e devolve onde parou e a altura mínima dos pés no caminho. */
  return {
    outpost,
    set,
    walk(from: [number, number], to: [number, number], feet0?: number) {
      let x = from[0] + O.x;
      let z = from[1] + O.z;
      let feet = feet0 ?? ground(x, z, 99);
      let minFeet = feet;
      const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05);
      for (let i = 0; i < n; i++) {
        x += (to[0] - from[0]) / n;
        z += (to[1] - from[1]) / n;
        set.resolve(x, z, feet + STEP_HEIGHT, feet + BODY_HEIGHT, PLAYER_RADIUS, out);
        x = out.x;
        z = out.z;
        feet = ground(x, z, feet);
        minFeet = Math.min(minFeet, feet);
      }
      return { x: x - O.x, z: z - O.z, feet, minFeet };
    },
  };
}

describe('world/islands: colisão do posto pirata', () => {
  it('desce a rampa e anda pela passarela e pelo dedo do píer sem cair na água', async () => {
    const w = await islandWalker();
    const a = w.walk([0, 11], [0, 27]);
    expect(a.z).toBeGreaterThan(26);
    const b = w.walk([a.x, a.z], [10.4, 27.4], a.feet);
    expect(b.x).toBeGreaterThan(10.2);
    const c = w.walk([10.4, 27.4], [10.4, 38.5], b.feet);
    expect(c.z).toBeGreaterThan(38);
    expect(Math.min(a.minFeet, b.minFeet, c.minFeet)).toBeGreaterThan(0.8);
  }, 60000);

  it('parede bloqueia; o vão da porta deixa entrar na casa grande', async () => {
    const w = await islandWalker();
    // Pela parede da frente (fora da porta e das janelas): fica do lado de fora
    const wall = w.walk([2.4, 0], [2.4, -6]);
    expect(wall.z).toBeGreaterThan(-2.2);
    // Pela porta: entra e chega ao fundo da casa
    const door = w.walk([0, 0], [0, -6]);
    expect(door.z).toBeLessThan(-6 + 0.1);
    expect(door.feet).toBeGreaterThan(1.5); // sobre o assoalho
  }, 60000);

  it('não atravessa a paliçada; o portão fica livre', async () => {
    const w = await islandWalker();
    expect(w.walk([-8, 9], [-8, 17]).z).toBeLessThan(13);
    expect(w.walk([0, 8], [0, 18]).z).toBeGreaterThan(16.5);
  }, 60000);

  it('entra no forte pela escadaria do portão', async () => {
    const w = await islandWalker();
    // O portão dá para oeste, para a trilha
    const r = w.walk([19, -22], [30, -22]);
    expect(r.x).toBeGreaterThan(29.5);
    expect(r.feet).toBeCloseTo(w.outpost.fortY, 1);
  }, 60000);
});
