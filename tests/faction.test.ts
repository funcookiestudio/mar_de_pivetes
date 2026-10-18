// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { canJoinFaction, cleanPlayerName, countFactions, FACTION_MAX, PLAYER_NAME_MAX } from '../src/net/faction';
import { NAME_MAX, PROTOCOL_VERSION } from '../src/net/protocol';
import { FactionProbe, PROBE_MS } from '../src/net/factionProbe';
import type { SocketLike } from '../src/net/client';
import { FACTION_STYLE, FLAG_VERTS, paintStripe, writeFlag, writeSailColors } from '../src/ship/factionStyle';
import { applyShipFaction } from '../src/ship/shipFaction';
import { shipModel } from '../src/ship/ship';
import { RemoteShip } from '../src/ship/remote/remoteShips';
import { remoteShipTemplate, SAIL_VERTS } from '../src/ship/remote/template';
import { pirateGeometry } from '../src/ship/remote/pirateModel';

describe('lados: regra de equilíbrio', () => {
  it('recusa o lado que já tem 2 a mais que o outro', () => {
    expect(canJoinFaction({ pirata: 0, marinha: 0 }, 'pirata')).toBe(true);
    expect(canJoinFaction({ pirata: 1, marinha: 0 }, 'pirata')).toBe(true);
    expect(canJoinFaction({ pirata: 2, marinha: 0 }, 'pirata')).toBe(false);
    expect(canJoinFaction({ pirata: 2, marinha: 0 }, 'marinha')).toBe(true);
    expect(canJoinFaction({ pirata: 5, marinha: 4 }, 'pirata')).toBe(true);
    expect(canJoinFaction({ pirata: 3, marinha: 5 }, 'marinha')).toBe(false);
  });

  it('entrando um por um, numa sala de 16 nenhum lado passa de 9', () => {
    // Pior caso: todos preferem o mesmo lado e só vão para o outro quando recusados
    const c = { pirata: 0, marinha: 0 };
    for (let i = 0; i < 16; i++) c[canJoinFaction(c, 'pirata') ? 'pirata' : 'marinha']++;
    expect(Math.max(c.pirata, c.marinha)).toBeLessThanOrEqual(FACTION_MAX);
    expect(c.pirata - c.marinha).toBe(2);
  });

  it('conta os lados', () => {
    expect(countFactions([{ faction: 'pirata' }, { faction: 'marinha' }, { faction: 'pirata' }, {}])).toEqual({ pirata: 2, marinha: 1 });
  });
});

describe('nome do jogador (o que aparece sobre o navio)', () => {
  it('até 14 caracteres, sem espaços sobrando nem controle; vazio vira o padrão do lado', () => {
    expect(PLAYER_NAME_MAX).toBe(14);
    expect(NAME_MAX).toBe(PLAYER_NAME_MAX);
    expect(cleanPlayerName('  Barba   Ruiva  ')).toBe('Barba Ruiva');
    expect(cleanPlayerName('Capitão Gancho de Sá')).toBe('Capitão Gancho');
    expect(cleanPlayerName('Ana\u0000\u0007Bia')).toBe('AnaBia');
    expect(cleanPlayerName('   ', 'pirata')).toBe('Pirata');
    expect(cleanPlayerName('', 'marinha')).toBe('Marinheiro');
    expect(cleanPlayerName(42, 'marinha')).toBe('Marinheiro');
    // Corta por caractere, sem partir emoji
    expect([...cleanPlayerName('☠'.repeat(20))].length).toBe(14);
    expect(PROTOCOL_VERSION).toBe(6);
  });
});

class FakeSocket implements SocketLike {
  binaryType = '';
  readyState = 1;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  send(d: string | Uint8Array) {
    this.sent.push(String(d));
  }
  close() {
    this.closed = true;
  }
}

describe('FactionProbe (contagens na tela de início)', () => {
  it('pergunta ao abrir e a cada PROBE_MS, entrega as contagens e fecha ao parar', () => {
    const sockets: FakeSocket[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    const got: unknown[] = [];
    const p = new FactionProbe(
      'ws://x/ws',
      { socket: () => (sockets.push(new FakeSocket()), sockets[sockets.length - 1]), setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {} },
      (c) => got.push(c)
    );
    p.start();
    sockets[0].onopen!();
    expect(sockets[0].sent).toEqual([JSON.stringify({ t: 'peek' })]);
    expect(timers[0].ms).toBe(PROBE_MS);
    sockets[0].onmessage!({ data: JSON.stringify({ t: 'counts', counts: { pirata: 2, marinha: 1 }, max: 16 }) });
    expect(got).toEqual([{ pirata: 2, marinha: 1 }]);
    timers[0].fn();
    expect(sockets[0].sent.length).toBe(2);
    p.stop();
    expect(sockets[0].closed).toBe(true);
    timers[timers.length - 1].fn();
    expect(sockets[0].sent.length).toBe(2);
  });
});

describe('cores dos lados (sem malha nem desenho a mais)', () => {
  it('a faixa do casco troca de cor nos dois sentidos, mantendo a variação de claridade', () => {
    const red = new THREE.Color(FACTION_STYLE.pirata.stripe).offsetHSL(0, 0, 0.012);
    const wood = new THREE.Color(0x7a4a28);
    const a = new Float32Array([red.r, red.g, red.b, wood.r, wood.g, wood.b]);
    expect(paintStripe(a, 'marinha')).toBe(1);
    const blue = new THREE.Color(FACTION_STYLE.marinha.stripe).offsetHSL(0, 0, 0.012);
    expect(a[0]).toBeCloseTo(blue.r, 5);
    expect(a[3]).toBeCloseTo(wood.r, 5);
    expect(paintStripe(a, 'pirata')).toBe(1);
    expect(a[0]).toBeCloseTo(red.r, 5);
  });

  it('bandeira e velas na mesma lista de vértices, com as cores do lado', () => {
    const pos = new Float32Array((SAIL_VERTS + FLAG_VERTS) * 3);
    writeFlag(pos, SAIL_VERTS * 3, 'marinha');
    for (let v = SAIL_VERTS; v < SAIL_VERTS + FLAG_VERTS; v++) expect(pos[v * 3 + 1]).toBeGreaterThan(10);
    const col = new Float32Array((SAIL_VERTS + FLAG_VERTS) * 3);
    writeSailColors(col, SAIL_VERTS, 'marinha');
    const flag = new THREE.Color(FACTION_STYLE.marinha.flag);
    expect(col[SAIL_VERTS * 3 + 2]).toBeCloseTo(flag.b, 5);
  });

  it('o próprio navio: bandeira, velas e faixa trocam; volta igual ao de sempre', () => {
    const sail = shipModel.faction.sail as THREE.MeshStandardMaterial;
    const before = sail.color.getHex();
    applyShipFaction(shipModel, 'marinha');
    // A faixa do casco (cor por vértice da malha fundida) ficou azul
    let blue = 0;
    shipModel.ship.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.material !== shipModel.faction.vc) return;
      const c = m.geometry.getAttribute('color').array as Float32Array;
      const copy = Float32Array.from(c);
      blue += paintStripe(copy, 'marinha');
    });
    expect(blue).toBeGreaterThan(100);
    expect(shipModel.faction.flagNavy.visible).toBe(true);
    expect(shipModel.faction.flagJolly.visible).toBe(false);
    expect(sail.color.getHex()).toBe(new THREE.Color(FACTION_STYLE.marinha.sail).getHex());
    applyShipFaction(shipModel, 'pirata');
    expect(shipModel.faction.flagJolly.visible).toBe(true);
    expect(sail.color.getHex()).toBe(before);
  });

  it('navio dos outros: a Marinha tem o mesmo número de desenhos e só troca geometria da faixa, cores e roupa', () => {
    const count = (s: RemoteShip) => {
      let n = 0;
      s.group.traverse((o) => (o as THREE.Mesh).isMesh && o.visible && n++);
      return n;
    };
    const a = new RemoteShip(1, 'Ana', 'pirata');
    const b = new RemoteShip(2, 'Bia', 'marinha');
    a.setLod('detail');
    b.setLod('detail');
    expect(count(b)).toBe(count(a));
    const t = remoteShipTemplate();
    const hullGeo = (s: RemoteShip) => s.detail.children.map((m) => (m as THREE.Mesh).geometry);
    expect(hullGeo(a)).toContain(t.hullByFaction.pirata);
    expect(hullGeo(b)).toContain(t.hullByFaction.marinha);
    a.setFaction('marinha');
    expect(hullGeo(a)).toContain(t.hullByFaction.marinha);
    const torso = (s: RemoteShip) => (s.character.rig.body.children[0] as THREE.Mesh).geometry;
    expect(torso(a)).toBe(pirateGeometry('marinha').torso);
    expect(torso(b)).toBe(pirateGeometry('marinha').torso);
    a.dispose();
    b.dispose();
  });
});
