import { describe, expect, it } from 'vitest';
import { BOMB, bombArc, bombVelocity, marchAim, PICKAXE, SHOVEL, shovelHeight, soilKind } from '../src/world/terrain/tools/toolRules';
import { GROUND } from '../src/world/islands/palette';
import { boxCollider, ColliderSet, cylCollider } from '../src/world/islands/colliders';

const flat = (h: number) => () => h;

describe('terrain/tools: mira no relevo', () => {
  it('olhando para baixo acerta o chão plano na distância certa', () => {
    // Olhos a 1,6 m, olhando 45° para baixo: toca o chão a 1,6 m na horizontal
    const s = Math.SQRT1_2;
    const hit = marchAim(0, 1.6, 0, 0, -s, -s, SHOVEL.REACH, flat(0))!;
    expect(hit).not.toBeNull();
    expect(hit.y).toBeCloseTo(0, 1);
    expect(hit.z).toBeCloseTo(-1.6, 1);
  });

  it('olhando para o horizonte não acerta nada ao alcance da pá; um morro à frente sim', () => {
    expect(marchAim(0, 1.6, 0, 0, 0, -1, SHOVEL.REACH, flat(0))).toBeNull();
    const hill = (_x: number, z: number) => (z < -2 ? 2 : 0);
    const hit = marchAim(0, 1.6, 0, 0, 0, -1, SHOVEL.REACH, hill)!;
    expect(hit.z).toBeCloseTo(-2, 1);
  });

  it('com os olhos dentro do chão não mira', () => {
    expect(marchAim(0, -1, 0, 0, -1, 0, 3, flat(0))).toBeNull();
  });
});

describe('terrain/tools: arco da bomba', () => {
  it('a bomba sobe e cai no chão à frente, mais longe quanto mais para cima se mira (até 45°)', () => {
    const out = new Float32Array(90 * 3);
    const v0 = bombVelocity(0, 0, -1);
    const a = bombArc(0, 1.5, 0, v0.x, v0.y, v0.z, flat(0), out);
    const v1 = bombVelocity(0, Math.sin(0.4), -Math.cos(0.4));
    const b = bombArc(0, 1.5, 0, v1.x, v1.y, v1.z, flat(0), out);
    expect(a.z).toBeLessThan(-5);
    expect(b.z).toBeLessThan(a.z);
    expect(a.y).toBe(0);
    expect(a.n).toBeGreaterThan(2);
  });

  it('cai na água quando o fundo está abaixo do mar', () => {
    const out = new Float32Array(90 * 3);
    const v = bombVelocity(0, 0, -1);
    const hit = bombArc(0, 1.5, 0, v.x, v.y, v.z, flat(-5), out);
    expect(hit.water).toBe(true);
    expect(hit.y).toBe(0);
  });

  it('a gravidade da prévia é a mesma da bomba de verdade', () => {
    expect(BOMB.GRAVITY).toBeGreaterThan(9.8);
  });
});

describe('terrain/tools: limites da pá', () => {
  it('cavar desce até MAX_DIG abaixo do chão original e para', () => {
    let h = 2;
    for (let k = 0; k < 50; k++) h = shovelHeight(h, 2, -1, 1);
    expect(h).toBeCloseTo(2 - SHOVEL.MAX_DIG);
  });

  it('aterrar sobe até MAX_FILL e não rebaixa um monte já mais alto', () => {
    let h = 0;
    for (let k = 0; k < 50; k++) h = shovelHeight(h, 0, 1, 1);
    expect(h).toBeCloseTo(SHOVEL.MAX_FILL);
    expect(shovelHeight(4, 0, 1, 1)).toBe(4);
  });

  it('o peso da borda da bacia mexe menos que o centro', () => {
    expect(2 - shovelHeight(2, 2, -1, 0.2)).toBeLessThan(2 - shovelHeight(2, 2, -1, 1));
  });
});

describe('world/islands/colliders: construção por perto (nearAny)', () => {
  it('acha caixas e estacas a menos de r e ignora o que está longe', () => {
    const set = new ColliderSet();
    set.add(boxCollider(0, 0, 4, 2, 0, 0, 3));
    set.add(cylCollider(20, 0, 0.3, -2, 1));
    expect(set.nearAny(2.5, 0, 1)).toBe(true); // 0,5 m da parede
    expect(set.nearAny(4, 0, 1)).toBe(false);
    expect(set.nearAny(20.9, 0, 1)).toBe(true);
    expect(set.nearAny(50, 50, 3)).toBe(false);
  });
});

describe('terrain/tools: pedra ou terra (picareta)', () => {
  it('alto dos morros e encostas íngremes são pedra; praia e campo são terra', () => {
    expect(soilKind(14, 0.2, 14, 0, 0)).toBe('rock');
    expect(soilKind(6, 1.1, 6, 0, 0)).toBe('rock');
    expect(soilKind(6, 0.3, 6, 0, 0)).toBe('soil');
    // Praia íngreme continua areia (a cor também não vira pedra)
    expect(soilKind(1, 1.2, 1, 0, 0)).toBe('soil');
  });

  it('nas ilhas desenhadas vale o chão do modelo', () => {
    expect(soilKind(3, 0.1, 3, 0, GROUND.cliff)).toBe('rock');
    expect(soilKind(3, 0.1, 3, 0, GROUND.scoria)).toBe('rock');
    expect(soilKind(14, 1.5, 14, 0, GROUND.jungle)).toBe('soil');
    expect(soilKind(5, 0.1, 5, 0, GROUND.lava)).toBe('lava');
  });

  it('depois de quebrar a crosta, embaixo é terra (menos no alto das montanhas)', () => {
    expect(soilKind(6, 1.1, 6, 0.8, 0)).toBe('soil');
    expect(soilKind(13, 1.1, 13, 0.8, 0)).toBe('rock');
  });

  it('a picareta tira menos na terra que na pedra', () => {
    expect(PICKAXE.SOIL_DEPTH).toBeLessThan(PICKAXE.DEPTH);
    expect(5 - shovelHeight(5, 5, -1, 1, PICKAXE.DEPTH)).toBeCloseTo(PICKAXE.DEPTH);
  });
});
