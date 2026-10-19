// Falha se algum arquivo do build passar do teto. Rode depois de `vite build` (veja `bun run check:bundle`).
// Os tetos ficam ~15% acima do tamanho atual: pegam um salto grande sem barrar crescimento normal.
// Ao mudar de propósito, ajuste aqui e explique na PR.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const KB = 1024;
// Prefixo do arquivo -> teto em bytes (sem comprimir).
const BUDGETS = [
  // A montagem da Caveira, da Lua, do Vulcão, do Kraken e do Posto da Marinha vai em arquivos à parte, baixados depois da abertura (402,3 kB aqui).
  // +10 kB: terreno compartilhado do multiplayer (fase 6). +10 kB: combate e tripulação (fase 7, ~7 kB).
  // +10 kB: histórico de desempenho de 10 s e medição fora do loop (long tasks, LoAF, WebSocket, React; ~7 kB), que
  // precisa rodar desde o início do jogo e por isso não pode ir no arquivo do painel.
  // +10 kB: lados do multiplayer (Pirata e Marinha: regra de equilíbrio, vagas dos dois píeres, cores dos navios e das
  // roupas, contagens antes de entrar; ~7 kB). A tela de início em si vai à parte (StartScreen, sob demanda).
  // +10 kB: otimizações de desempenho (~7 kB): peixes fundidos, malha instanciada das escadas, sombras de peças pequenas,
  // agendador de chunks do terreno (estoque, ordem, orçamento), cache do terreno distante e comparação da telemetria do App.
  // O arquivo estava a 0,7 kB do teto antes.
  // +3 kB: ondas do mar na rede do toro (waveLattice.ts: quantização, transição de direção, vagas; ~2 kB) e a estreia do mundo em toro (etapa 2 de 5); o arquivo fechou a etapa 2 em 510,0 kB, colado no teto.
  // +6 kB: laço do mundo em toro (etapa 3 de 5): rebase do quadro local (core/rebase*.ts) e os ouvintes de cada módulo com posições (terreno, balas, peixes, pesca, efeitos), ilhas na imagem mais perto, mapeamento de teleportes e a ponte provisória da rede; o arquivo fechou a etapa em 514,7 kB.
  // +5 kB: marcadores de ilhas na bússola (compassMarks.ts + IslandMarks.tsx + lista no HUD, ~4 kB).
  { prefix: 'index-', ext: '.js', label: 'código do jogo', maxBytes: 536 * KB }, // 536: benchmark (porta de entrada e aviso na tela, ~1 kB; o resto é carregado sob demanda); 534: 534: mastro que parte de verdade (separar o topo do molde dos navios remotos, ~1 kB) e folga
  { prefix: 'caveiraBuild-', ext: '.js', label: 'Ilha da Caveira (sob demanda)', maxBytes: 30 * KB },
  { prefix: 'luaBuild-', ext: '.js', label: 'Ilha da Lua (sob demanda)', maxBytes: 25 * KB },
  { prefix: 'volcanoBuild-', ext: '.js', label: 'Ilha do Vulcão (sob demanda)', maxBytes: 25 * KB },
  { prefix: 'krakenBuild-', ext: '.js', label: 'Ilha do Kraken (sob demanda)', maxBytes: 30 * KB },
  { prefix: 'marinhaBuild-', ext: '.js', label: 'Posto da Marinha (sob demanda)', maxBytes: 60 * KB },
  { prefix: 'vendor-three-', ext: '.js', label: 'three', maxBytes: 820 * KB },
  { prefix: 'vendor-react-', ext: '.js', label: 'react', maxBytes: 250 * KB },
  { prefix: 'SettingsModal-', ext: '.js', label: 'painel de ajustes (sob demanda)', maxBytes: 55 * KB },
  { prefix: 'index-', ext: '.css', label: 'estilos', maxBytes: 65 * KB },
];
const TOTAL_JS_MAX = 1670 * KB; // +20 kB: benchmark (2/3 e 3/3: matriz de custo, histórico e comparação, sob demanda); +14 kB: benchmark (contas, rodada e aba do painel, ~13 kB, quase tudo sob demanda); +6 kB: mastro que parte de verdade (~1 kB no código do jogo) e folga; +10 kB: série multiplayer e combate (placar, tripulante, clima, identidade; ~4 kB de código do jogo e o placar sob demanda); +6 kB: folga para o que vem do multiplayer (placar, dano por munição, reparo no servidor; o código do jogo foi para 530 kB); +5 kB: marcadores de ilhas na bússola (~4 kB); +6 kB: laço do mundo em toro (ver o teto do código do jogo); +3 kB: ondas do mar na rede do toro (ver o teto do código do jogo); +10 kB: otimizações de desempenho (~7 kB, ver o teto do código do jogo); +5 kB: preset Celular, detecção do aparelho e resolução dinâmica (~3 kB de código + interface); +15 kB: lados do multiplayer e tela de início (~11 kB, ~4 kB sob demanda); +20 kB: histórico de desempenho (~7 kB no código do jogo, ~8 kB na tabela/relatório do PerfPanel, sob demanda); +5 kB: pré-compilação de shaders na abertura (~2 kB); +10 kB: painel de diagnóstico do FPS (PerfPanel, ~15 kB, só baixado ao abrir o monitor); +10 kB: combate e tripulação (fase 7); +10 kB: personagens dos outros jogadores (multiplayer, fase 5); antes +15 kB: navios (fase 4)

const dir = process.argv[2] ?? 'dist/assets';
const files = readdirSync(dir);
const kb = (n) => `${(n / KB).toFixed(1)} kB`;
let failed = false;
let totalJs = 0;

for (const f of files.filter((f) => f.endsWith('.js'))) totalJs += readFileSync(join(dir, f)).length;

for (const b of BUDGETS) {
  const matches = files.filter((f) => f.startsWith(b.prefix) && f.endsWith(b.ext));
  if (matches.length === 0) {
    console.error(`FALTA   ${b.label}: nenhum arquivo ${b.prefix}*${b.ext} em ${dir}`);
    failed = true;
    continue;
  }
  for (const f of matches) {
    const buf = readFileSync(join(dir, f));
    const ok = buf.length <= b.maxBytes;
    if (!ok) failed = true;
    console.log(`${ok ? 'ok     ' : 'ESTOUROU'} ${f.padEnd(34)} ${kb(buf.length).padStart(10)} (gzip ${kb(gzipSync(buf).length)}) teto ${kb(b.maxBytes)}  ${b.label}`);
  }
}
const totalOk = totalJs <= TOTAL_JS_MAX;
if (!totalOk) failed = true;
console.log(`${totalOk ? 'ok     ' : 'ESTOUROU'} total de JS ${kb(totalJs)} teto ${kb(TOTAL_JS_MAX)}`);

if (failed) {
  console.error('\nAlgum arquivo passou do teto. Se foi de propósito, ajuste scripts/checkBundleSize.mjs.');
  process.exit(1);
}
