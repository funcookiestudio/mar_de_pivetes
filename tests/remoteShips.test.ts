// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RemoteShips, REMOTE_LOD } from '../src/ship/remote/remoteShips';
import { CHARACTER_LOD } from '../src/ship/remote/remoteCharacter';
import { remoteShipTemplate, SAIL_VERTS } from '../src/ship/remote/template';
import { FLAG_VERTS } from '../src/ship/factionStyle';
import { shipModel } from '../src/ship/ship';
import { resolveShipContact, HULL_CAPSULE } from '../src/ship/physics/shipContact';
import { NOT_ABOARD, type NetState } from '../src/net/protocol';
import type { RemotePlayer } from '../src/net/client';

const state = (sx: number, sz: number, extra: Partial<NetState> = {}): NetState => ({
  sx, sz, sy: 0, hd: 0, v: 0, heel: 0, pitch: 0, sail: 1, helm: 0, anchor: 0,
  mode: 0, aboard: 1, px: 0, py: 0, pz: 0, yaw: 0, ...extra,
});
const player = (slot: number, sx: number, sz = 0, extra: Partial<NetState> = {}): RemotePlayer => ({
  slot, name: 'P' + slot, faction: 'pirata', s: state(sx, sz, { aboard: slot, ...extra }),
});
const cam = new THREE.Vector3();
const inside = (o: THREE.Object3D, root: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === root) return true;
  return false;
};

function countDraws(root: THREE.Object3D) {
  let draws = 0, tris = 0, lights = 0;
  const visible = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  root.traverse((o) => {
    if ((o as THREE.Light).isLight) lights++;
    const m = o as THREE.Mesh;
    if (!m.isMesh || !visible(m)) return;
    draws++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return { draws, tris, lights };
}

describe('ship/remoteShips', () => {
  it('cria o navio de quem entra e tira o de quem sai', () => {
    const scene = new THREE.Scene();
    const ships = new RemoteShips(scene);
    ships.update([player(1, 20), player(2, 40)], cam, 0.016, 650);
    expect(ships.ships.size).toBe(2);
    const g = ships.ships.get(2)!.group;
    expect(g.parent).toBe(scene);
    ships.update([player(1, 20)], cam, 0.016, 650);
    expect(ships.ships.size).toBe(1);
    expect(g.parent).toBeNull();
    ships.dispose();
    expect(scene.children.length).toBe(0);
  });

  it('detalhe por distância, limite de detalhados e escondido além da distância de desenho', () => {
    const scene = new THREE.Scene();
    const ships = new RemoteShips(scene);
    const list = Array.from({ length: 12 }, (_, i) => player(i + 1, 20 + i * 5));
    list.push(player(20, 400), player(21, 900));
    ships.update(list, cam, 0.016, 650);
    const lods = [...ships.ships.values()].map((s) => s.lod);
    expect(lods.filter((l) => l === 'detail').length).toBe(REMOTE_LOD.maxDetailed);
    // Os 8 mais próximos são os detalhados
    for (let i = 1; i <= 8; i++) expect(ships.ships.get(i)!.lod).toBe('detail');
    expect(ships.ships.get(9)!.lod).toBe('far');
    expect(ships.ships.get(20)!.lod).toBe('far');
    expect(ships.ships.get(21)!.lod).toBe('hidden');
    expect(ships.ships.get(21)!.group.visible).toBe(false);
    ships.dispose();
  });

  it('compartilha as geometrias entre os navios, poucos desenhos e nenhuma luz', () => {
    const scene = new THREE.Scene();
    const ships = new RemoteShips(scene);
    ships.update([player(1, 10), player(2, 30), player(3, 300)], cam, 0.016, 650);
    const a = ships.ships.get(1)!, b = ships.ships.get(2)!;
    const geos = (s: typeof a) => {
      const set = new Set<THREE.BufferGeometry>();
      // O pirata a bordo tem as próprias peças compartilhadas (veja `remoteCharacter.test.ts`): não conta aqui
      s.group.traverse((o) => (o as THREE.Mesh).isMesh && !inside(o, s.character.rig.root) && set.add((o as THREE.Mesh).geometry));
      return set;
    };
    const ga = geos(a), gb = geos(b);
    // Só as velas são de cada navio
    const own = [...ga].filter((g) => !gb.has(g));
    expect(own).toEqual([a.sails.geometry]);
    // Velas e bandeira numa malha só (a bandeira e as cores são de cada lado)
    expect(a.sails.geometry.attributes.position.count).toBe(SAIL_VERTS + FLAG_VERTS);
    expect(a.sails.geometry.attributes.position.count).toBeLessThan(80);
    // Nada é copiado do navio local por navio: as peças são as do molde, feitas uma vez
    const t = remoteShipTemplate();
    const parts = new Set([...t.parts.map((p) => p.geometry), t.hullByFaction.pirata, t.hullByFaction.marinha]);
    for (const g of ga) if (g !== a.sails.geometry) expect(parts.has(g) || g === remoteShipTemplate().far.geometry || g === a.cable.geometry || g === t.mastTop).toBe(true);
    const local = new Set<THREE.BufferGeometry>();
    shipModel.ship.traverse((o) => (o as THREE.Mesh).isMesh && local.add((o as THREE.Mesh).geometry));
    for (const g of ga) expect(local.has(g)).toBe(false);

    const near = countDraws(a.group), far = countDraws(ships.ships.get(3)!.group);
    // O pirata a bordo soma 5 desenhos (tronco, dois braços, duas pernas) ao navio detalhado
    const pirate = countDraws(a.character.rig.root).draws;
    expect(pirate).toBe(5);
    expect(near.lights).toBe(0);
    let lights = 0;
    scene.traverse((o) => (o as THREE.Light).isLight && lights++);
    expect(lights).toBe(0);
    expect(near.draws - pirate).toBeLessThanOrEqual(remoteShipTemplate().parts.length + 2);
    expect(near.draws - pirate).toBeLessThanOrEqual(8);
    expect(far.draws).toBe(2);
    ships.dispose();
  });

  it('velas seguem o pano e a âncora mostra o cabo', () => {
    const ships = new RemoteShips(new THREE.Scene());
    ships.update([player(1, 10, 0, { sail: 0, anchor: 1 })], cam, 0.016, 650);
    const s = ships.ships.get(1)!;
    // Pano recolhido: as velas viram uma tira na verga (a bandeira, na mesma malha, continua)
    expect(s.cable.visible).toBe(true);
    ships.update([player(1, 10, 0, { sail: 1 })], cam, 0.016, 650);
    expect(s.sails.visible).toBe(true);
    s.sails.geometry.computeBoundingBox();
    const full = s.sails.geometry.boundingBox!.min.y;
    ships.update([player(1, 10, 0, { sail: 0.5 })], cam, 0.016, 650);
    s.sails.geometry.computeBoundingBox();
    expect(s.sails.geometry.boundingBox!.min.y).toBeGreaterThan(full);
    ships.dispose();
  });

  it('nome some além da distância e esmaece perto do limite', () => {
    const ships = new RemoteShips(new THREE.Scene());
    ships.update([player(1, 30), player(2, REMOTE_LOD.label - 10), player(3, REMOTE_LOD.label + 20)], cam, 0.016, 650);
    const op = (i: number) => (ships.ships.get(i)!.label.material as THREE.SpriteMaterial).opacity;
    expect(ships.ships.get(1)!.label.visible).toBe(true);
    expect(op(1)).toBe(1);
    expect(ships.ships.get(2)!.label.visible).toBe(true);
    expect(op(2)).toBeLessThan(1);
    expect(ships.ships.get(3)!.label.visible).toBe(false);
    ships.dispose();
  });

  it('o pirata fora do navio fica na cena, no lugar do mundo; a bordo vira filho do navio', () => {
    const scene = new THREE.Scene();
    const ships = new RemoteShips(scene);
    ships.update([player(1, 10, 0, { aboard: NOT_ABOARD, px: 15, py: 0, pz: 3 })], cam, 0.016, 650);
    const c = ships.ships.get(1)!.character;
    expect(c.rig.root.parent).toBe(scene);
    expect(c.rig.root.visible).toBe(true);
    expect(c.rig.root.position.x).toBe(15);
    ships.update([player(1, 10, 0, { aboard: 1, px: 0.5, py: 0.35, pz: 1 })], cam, 0.016, 650);
    expect(c.rig.root.parent).toBe(ships.ships.get(1)!.group);
    expect(c.rig.root.position.z).toBe(1);
    ships.dispose();
    expect(c.rig.root.parent).toBeNull();
  });

  it('o pirata some com o navio de longe e com a distância quando está fora dele', () => {
    const ships = new RemoteShips(new THREE.Scene());
    ships.update(
      [
        player(1, 400), // a bordo, navio simples
        player(2, 30, 0, { aboard: NOT_ABOARD, px: CHARACTER_LOD.visible - 5, py: 0, pz: 0 }),
        player(3, 30, 0, { aboard: NOT_ABOARD, px: CHARACTER_LOD.visible + 5, py: 0, pz: 0 }),
      ],
      cam,
      0.016,
      650
    );
    expect(ships.ships.get(1)!.character.rig.root.visible).toBe(false);
    expect(ships.ships.get(2)!.character.rig.root.visible).toBe(true);
    expect(ships.ships.get(3)!.character.rig.root.visible).toBe(false);
    ships.dispose();
  });
});

describe('ship/shipContact', () => {
  it('empurra o navio local para fora do outro e tira a velocidade de encontro', () => {
    // Indo para +X, a proa contra o costado de um navio parado
    const me = { px: 0, pz: 0, hd: Math.PI / 2, v: 4, sw: 0 };
    const impact = resolveShipContact(me, [{ x: 6, z: 0, hd: 0, v: 0 }]);
    expect(impact).toBeGreaterThan(3);
    expect(6 - (me.px + HULL_CAPSULE.half)).toBeCloseTo(HULL_CAPSULE.radius * 2, 5);
    expect(me.v).toBeLessThanOrEqual(0);
  });

  it('não mexe em navios afastados nem nos que se afastam', () => {
    const me = { px: 0, pz: 0, hd: 0, v: 3, sw: 0 };
    expect(resolveShipContact(me, [{ x: 10, z: 0, hd: 0, v: 0 }])).toBe(0);
    expect(me).toEqual({ px: 0, pz: 0, hd: 0, v: 3, sw: 0 });
    // Lado a lado encostados, mas indo para frente: separa sem frear
    const me2 = { px: 0, pz: 0, hd: 0, v: 3, sw: 0 };
    resolveShipContact(me2, [{ x: 2.5, z: 0, hd: 0, v: 3 }]);
    expect(me2.px).toBeCloseTo(-0.5, 5);
    expect(me2.v).toBeCloseTo(3, 5);
  });

  it('proa contra popa no mesmo rumo', () => {
    const me = { px: 0, pz: 0, hd: 0, v: 5, sw: 0 };
    resolveShipContact(me, [{ x: 0, z: 10, hd: 0, v: 0 }]);
    const d = 10 - me.pz - HULL_CAPSULE.half * 2;
    expect(d).toBeCloseTo(HULL_CAPSULE.radius * 2, 5);
    expect(me.v).toBeLessThan(0.5);
  });

  it('tripulante: quem está a bordo do navio de outro aparece no convés dele (ou no do próprio jogador)', () => {
    const scene = new THREE.Scene();
    const ships = new RemoteShips(scene);
    const local = new THREE.Group();
    ships.localSlot = 0;
    ships.localShip = local;
    ships.update([player(1, 10), player(2, 40, 0, { aboard: 1, px: 0.5, py: 0.4, pz: 1 })], cam, 0.016, 650);
    expect(ships.ships.get(2)!.character.rig.root.parent).toBe(ships.ships.get(1)!.group);
    ships.update([player(1, 10), player(2, 40, 0, { aboard: 0, px: 0.5, py: 0.4, pz: 1 })], cam, 0.016, 650);
    expect(ships.ships.get(2)!.character.rig.root.parent).toBe(local);
    ships.dispose();
  });

  it('afundando: o casco desce e deita', () => {
    const ships = new RemoteShips(new THREE.Scene());
    ships.update([player(1, 10)], cam, 0.016, 650);
    const s = ships.ships.get(1)!;
    const y0 = s.group.position.y;
    s.sinkT = 0;
    for (let i = 0; i < 100; i++) ships.update([player(1, 10)], cam, 0.05, 650);
    expect(s.group.position.y).toBeLessThan(y0 - 5);
    expect(Math.abs(s.group.rotation.z)).toBeGreaterThan(0.5);
    ships.dispose();
  });
});

import { MAST_BREAK } from '../src/ship/remote/template';
import { rigSailScale, hullBarColor, mastBroken, mastTopMatrix } from '../src/ship/remote/remoteShips';

describe('dano visual dos navios remotos', () => {
  it('o pano encolhe com o velame e some em zero', () => {
    expect(rigSailScale(100)).toBe(1);
    expect(rigSailScale(50)).toBeCloseTo(0.675, 3);
    expect(rigSailScale(1)).toBeGreaterThan(0.35);
    expect(rigSailScale(0)).toBe(0);
  });
  it('o mastro só quebra com o velame zerado', () => {
    expect(mastBroken(0)).toBe(true);
    expect(mastBroken(1)).toBe(false);
  });
  it('a cor da barra vai de verde a vermelho', () => {
    expect(hullBarColor(1)).toBe(0x4cd964);
    expect(hullBarColor(0.5)).toBe(0xf5c542);
    expect(hullBarColor(0.1)).toBe(0xe5484d);
  });
});

describe('mastro que parte de verdade', () => {
  it('o topo do mastro grande sai do molde: só triângulos acima da emenda e perto do eixo', () => {
    const t = remoteShipTemplate();
    const pos = t.mastTop.attributes.position;
    expect(pos.count).toBeGreaterThan(30);
    expect(pos.count % 3).toBe(0);
    t.mastTop.computeBoundingBox();
    const b = t.mastTop.boundingBox!;
    expect(b.min.y).toBeGreaterThan(MAST_BREAK.y - 0.5);
    expect(b.max.y).toBeGreaterThan(9.5);
    expect(b.min.z).toBeGreaterThan(MAST_BREAK.z - MAST_BREAK.reach - 1);
    expect(b.max.z).toBeLessThan(MAST_BREAK.z + MAST_BREAK.reach + 1);
    // o resto do molde não tem mais nada lá em cima junto ao mastro
    for (const part of t.parts) {
      const p = part.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
        expect(cy > MAST_BREAK.y && Math.abs(cz - MAST_BREAK.z) < MAST_BREAK.reach).toBe(false);
      }
    }
  });
  it('quebrado, o topo gira em torno da emenda (a emenda não sai do lugar) e cai de lado', () => {
    const m = mastTopMatrix(true);
    const seam = new THREE.Vector3(0, MAST_BREAK.y, MAST_BREAK.z).applyMatrix4(m);
    expect(seam.distanceTo(new THREE.Vector3(0, MAST_BREAK.y, MAST_BREAK.z))).toBeLessThan(1e-6);
    const tip = new THREE.Vector3(0, 10.4, MAST_BREAK.z).applyMatrix4(m);
    expect(tip.y).toBeLessThan(MAST_BREAK.y + 2);
    expect(Math.abs(tip.x)).toBeGreaterThan(3);
    expect(mastTopMatrix(false).equals(new THREE.Matrix4())).toBe(true);
  });
});
