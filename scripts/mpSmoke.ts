/**
 * Teste de fumaça do multiplayer (rode com bun, depois de `bun run build`): sobe o servidor numa porta livre com
 * dados numa pasta temporária, confere /health e a página, conecta 2 clientes e confere entrada, estados e saída.
 *
 *   bun run smoke:mp
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeStates, encodeState, MODE, PROTOCOL_VERSION, type NetState, type ServerMsg } from '../src/net/protocol';

const port = 20000 + Math.floor(Math.random() * 20000);
const dataDir = mkdtempSync(join(tmpdir(), 'mar-smoke-'));
const proc = spawn('bun', ['server/railway.ts'], { env: { ...process.env, PORT: String(port), DATA_DIR: dataDir }, stdio: 'inherit' });
const base = `http://127.0.0.1:${port}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fail(msg: string): never {
  console.error(`FALHOU: ${msg}`);
  proc.kill('SIGTERM');
  process.exit(1);
}

const state = (sx: number): NetState => ({
  sx, sz: 0, sy: 0, hd: 0, v: 0, heel: 0, pitch: 0, sail: 1, helm: 0, anchor: 0,
  mode: MODE.ship, aboard: 0, px: 0, py: 0.35, pz: 0.9, yaw: 0,
});

interface Peer {
  ws: WebSocket;
  json: ServerMsg[];
  states: { slot: number; s: NetState }[];
}

function connect(name: string, faction: 'pirata' | 'marinha' = 'pirata'): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=fumaca`);
    ws.binaryType = 'arraybuffer';
    const p: Peer = { ws, json: [], states: [] };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name, faction }));
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        const m = JSON.parse(ev.data) as ServerMsg;
        p.json.push(m);
        if (m.t === 'welcome') resolve(p);
      } else {
        const d = decodeStates(new Uint8Array(ev.data as ArrayBuffer));
        if (d) p.states.push(...d.list);
      }
    };
    ws.onerror = () => reject(new Error('erro no WebSocket'));
  });
}

try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    await sleep(100);
    up = await fetch(`${base}/health`).then((r) => r.ok, () => false);
  }
  if (!up) fail('/health não respondeu');
  console.log('ok /health');

  const page = await fetch(`${base}/`);
  if (!page.ok || !(page.headers.get('content-type') ?? '').startsWith('text/html')) fail('página não veio');
  console.log(`ok página (${page.headers.get('cache-control')})`);
  const bad = await fetch(`${base}/ws?room=Sala!`);
  if (bad.status !== 400) fail(`sala inválida deu ${bad.status}`);
  console.log('ok sala inválida recusada');

  const a = await connect('Ana');
  const b = await connect('Bia', 'marinha');
  const wa = a.json[0] as Extract<ServerMsg, { t: 'welcome' }>;
  const wb = b.json[0] as Extract<ServerMsg, { t: 'welcome' }>;
  if (wa.slot === wb.slot) fail('mesma vaga');
  if (wa.epoch !== wb.epoch) fail('relógios do mar diferentes');
  await sleep(50);
  if (!a.json.some((m) => m.t === 'join' && m.p.name === 'Bia')) fail('Ana não viu a Bia entrar');
  console.log(`ok entrada (vagas ${wa.slot} e ${wb.slot}, mesmo relógio do mar)`);

  for (let i = 0; i < 6; i++) {
    a.ws.send(encodeState(state(10 + i * 0.1)) as Uint8Array<ArrayBuffer>);
    b.ws.send(encodeState(state(50 + i * 0.1)) as Uint8Array<ArrayBuffer>);
    await sleep(90);
  }
  await sleep(150);
  const seenByA = a.states.filter((x) => x.slot === wb.slot);
  if (!seenByA.length || Math.abs(seenByA.at(-1)!.s.sx - 50.5) > 0.01) fail('Ana não recebeu os estados da Bia');
  if (!b.states.some((x) => x.slot === wa.slot)) fail('Bia não recebeu os estados da Ana');
  console.log(`ok estados (Ana recebeu ${seenByA.length} da Bia)`);

  b.ws.close();
  await sleep(150);
  if (!a.json.some((m) => m.t === 'leave' && m.slot === wb.slot)) fail('Ana não viu a Bia sair');
  console.log('ok saída');
  a.ws.close();
  console.log('TUDO CERTO');
} finally {
  proc.kill('SIGTERM');
  await sleep(300);
  rmSync(dataDir, { recursive: true, force: true });
}
