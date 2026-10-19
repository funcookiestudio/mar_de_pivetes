import { describe, expect, it } from 'vitest';
import { createHmac, createHash } from 'node:crypto';
import { hmacHex, sha256, toHex } from '../server/core/hmac';
import { makeIdentity } from '../server/core/identity';
import { PROTOCOL_VERSION, type ServerMsg } from '../src/net/protocol';
import { CLOSE, Room, type RoomHost, type RoomStorage } from '../server/core/room';

const enc = new TextEncoder();

describe('hmac-sha256 (sem dependências)', () => {
  it('SHA-256 confere com o do Node (vazio, "abc", mensagens de 55 a 130 bytes, 1 MB)', () => {
    expect(toHex(sha256(enc.encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const n of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 130, 1_000_000]) {
      const b = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 255);
      expect(toHex(sha256(b)), `n=${n}`).toBe(createHash('sha256').update(b).digest('hex'));
    }
  });

  it('HMAC-SHA256 confere com o vetor RFC 4231 nº 1 e com o do Node (chave curta, de 64 e longa)', () => {
    const key = new Uint8Array(20).fill(0x0b);
    expect(toHex(sha256(enc.encode('x')).slice(0, 0))).toBe('');
    const mac = hmacHex(String.fromCharCode(...key), 'Hi There');
    expect(mac).toBe('b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
    for (const k of ['k', 'x'.repeat(64), 'segredo-longo-'.repeat(20)]) {
      expect(hmacHex(k, 'uid:abc')).toBe(createHmac('sha256', k).update('uid:abc').digest('hex'));
    }
  });
});

describe('identidade assinada', () => {
  it('o token emitido confere; mudar o id, a assinatura ou a chave não confere', () => {
    const a = makeIdentity('chave-a');
    const { uid, token } = a.issue();
    expect(a.verify(token)).toBe(uid);
    expect(a.verify(token.replace(uid[0], uid[0] === 'a' ? 'b' : 'a'))).toBeNull();
    expect(a.verify(token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'))).toBeNull();
    expect(makeIdentity('chave-b').verify(token)).toBeNull();
    for (const bad of [undefined, null, 5, '', 'x', '.', 'zz.zz', uid, `${uid}.`, token + 'x']) expect(a.verify(bad)).toBeNull();
  });

  it('cada emissão traz um id novo', () => {
    const a = makeIdentity('k');
    const ids = new Set(Array.from({ length: 50 }, () => a.issue().uid));
    expect(ids.size).toBe(50);
  });
});

function setup(key: string | null) {
  const sent = new Map<string, string[]>();
  const closed = new Map<string, number>();
  const t = 4_000_000;
  const host: RoomHost = {
    send: (c, d) => {
      if (typeof d === 'string') sent.set(c, [...(sent.get(c) ?? []), d]);
    },
    close: (c, code) => void closed.set(c, code),
    now: () => t,
  };
  const data = new Map<string, unknown>();
  const st: RoomStorage = { get: async <T>(k: string) => structuredClone(data.get(k)) as T | undefined, put: async (k, v) => void data.set(k, structuredClone(v)) };
  const room = new Room(host, st, key);
  const json = (c: string) => (sent.get(c) ?? []).map((d) => JSON.parse(d) as ServerMsg);
  const hello = (c: string, name: string, token?: string, faction = 'pirata') => {
    room.open(c);
    room.message(c, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, faction, ...(token ? { token } : {}) }));
  };
  const tokenOf = (c: string) => {
    const w = json(c).find((m) => m.t === 'welcome');
    return w && w.t === 'welcome' ? w.token : undefined;
  };
  return { room, json, hello, tokenOf, closed, data, st };
}

describe('sala: identidade e nomes', () => {
  it('sem chave a identidade fica desligada: ninguém recebe token e o nome é livre', async () => {
    const r = setup(null);
    await r.room.load();
    r.hello('a', 'Barba');
    r.hello('b', 'Barba');
    expect(r.tokenOf('a')).toBeUndefined();
    expect(r.room.playerCount).toBe(2);
  });

  it('com chave: a primeira entrada recebe um token; quem o apresenta mantém o id e o nome', async () => {
    const r = setup('segredo');
    await r.room.load();
    r.hello('a', 'Barba');
    const token = r.tokenOf('a')!;
    expect(token).toMatch(/^[0-9a-f]{24}\.[0-9a-f]{32}$/);
    r.room.closed('a');
    r.hello('b', 'Barba', token);
    expect(r.tokenOf('b')).toBeUndefined(); // token válido: não emite outro
    expect(r.room.peerInfo('b')?.name).toBe('Barba');
  });

  it('o nome reservado por um id não vale para outro (e vale de novo para o dono)', async () => {
    const r = setup('segredo');
    await r.room.load();
    r.hello('a', 'Barba');
    const token = r.tokenOf('a')!;
    r.room.closed('a');
    r.hello('x', 'barba'); // outro id, mesmo nome (sem diferenciar maiúsculas)
    expect(r.json('x')).toContainEqual(expect.objectContaining({ t: 'error', code: 'name_taken' }));
    expect(r.closed.get('x')).toBe(CLOSE.nameTaken);
    expect(r.room.peerInfo('x')).toBeNull();
    r.hello('b', 'Barba', token);
    expect(r.room.peerInfo('b')?.name).toBe('Barba');
  });

  it('token falso ou de outra chave ganha um id novo; nome genérico não se reserva', async () => {
    const r = setup('segredo');
    await r.room.load();
    const fake = makeIdentity('outra-chave').issue().token;
    r.hello('a', 'Ana', fake);
    expect(r.tokenOf('a')).toBeDefined();
    expect(r.tokenOf('a')).not.toBe(fake);
    r.hello('b', '', undefined, 'pirata'); // vira "Pirata"
    r.hello('c', '', undefined, 'marinha');
    r.hello('d', '', undefined, 'pirata');
    expect(r.room.peerInfo('b')?.name).toBe('Pirata');
    expect(r.room.peerInfo('d')?.name).toBe('Pirata');
  });

  it('o mesmo id reconectando derruba a sessão antiga', async () => {
    const r = setup('segredo');
    await r.room.load();
    r.hello('a', 'Barba');
    const token = r.tokenOf('a')!;
    r.hello('b', 'Barba', token);
    expect(r.closed.get('a')).toBe(CLOSE.replaced);
    expect(r.room.peerInfo('a')).toBeNull();
    expect(r.room.peerInfo('b')?.name).toBe('Barba');
  });

  it('um id guarda um nome só: trocar de nome libera o anterior; os nomes ficam guardados', async () => {
    const r = setup('segredo');
    await r.room.load();
    r.hello('a', 'Barba');
    const token = r.tokenOf('a')!;
    r.room.closed('a');
    r.hello('b', 'Negra', token);
    r.room.closed('b');
    r.hello('c', 'Barba'); // o nome antigo ficou livre
    expect(r.room.peerInfo('c')?.name).toBe('Barba');
    expect(r.data.get('names')).toMatchObject({ negra: expect.any(String), barba: expect.any(String) });
    // Depois de reiniciar a sala (mesmo armazenamento) os nomes continuam reservados
    const again = new Room({ send: () => {}, close: () => {}, now: () => 5_000_000 }, r.st, 'segredo');
    await again.load();
    again.open('z');
    again.message('z', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'Negra', faction: 'pirata' }));
    expect(again.peerInfo('z')).toBeNull();
  });
});

describe('sala: pontos por jogador guardados', () => {
  type Hack = { peers: Map<string, unknown>; score(by: unknown, victim: unknown, kind: 'sink' | 'kill'): void; career: Record<string, unknown> };
  it('quem tem identidade volta com os próprios pontos, mesmo com a sala reiniciada', async () => {
    const r = setup('segredo');
    await r.room.load();
    r.hello('a', 'Barba');
    r.hello('b', 'Ana', undefined, 'marinha');
    const ta = r.tokenOf('a')!;
    const h = r.room as unknown as Hack;
    h.score(h.peers.get('a'), h.peers.get('b'), 'sink');
    h.score(h.peers.get('a'), h.peers.get('b'), 'kill');
    h.score(h.peers.get('b'), h.peers.get('a'), 'kill'); // a morre uma vez
    expect(r.room.careerOf('x')).toBeNull();
    await r.room.save();
    r.room.closed('a');
    r.hello('a2', 'Barba', ta);
    const w = r.json('a2').filter((m) => m.t === 'score').at(-1)!;
    expect(w).toMatchObject({ rows: expect.arrayContaining([expect.arrayContaining([1, 1, 1])]) });

    // sala nova com o mesmo armazenamento: os pontos vêm do disco
    const again = new Room(
      { send() {}, close() {}, now: () => 1 } as never,
      r.st,
      'segredo',
    );
    await again.load();
    expect(Object.values((again as unknown as Hack).career)).toContainEqual([1, 1, 1]);
  });

  it('sem identidade nada é guardado', async () => {
    const r = setup(null);
    await r.room.load();
    r.hello('a', 'Barba');
    r.hello('b', 'Ana', undefined, 'marinha');
    const h = r.room as unknown as Hack;
    h.score(h.peers.get('a'), h.peers.get('b'), 'sink');
    await r.room.save();
    expect(r.data.get('career')).toBeUndefined();
  });
});
