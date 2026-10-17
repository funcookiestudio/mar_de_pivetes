# Mar de Pivetes

Jogo de navegação e exploração pirata em low poly, feito com React, Three.js e Vite: oceano procedural com ciclo dia/noite,
vento e clima, física de veleiro, ilhas deformáveis, pesca e canhões.

## Como rodar

```bash
bun install
bun run dev        # http://localhost:3000
```

Adicione `?debug=1` à URL para abrir o profiler de desempenho.

### Com o servidor (multiplayer)

```bash
bun run build
bun run start      # http://localhost:3000 (ou PORT=5300 bun run start)
```

O servidor (`server/railway.ts`, Bun) serve o build de `dist/` e o multiplayer em `/ws`. Abra a página em duas abas para
ver os dois jogadores no selo "online" ao lado do número da build (tocando nele aparece a lista e o campo do nome). Outra
sala: `?sala=nome` na URL (letras minúsculas, números e `-`). O mundo das salas fica em SQLite em `DATA_DIR` (padrão
`./data`). `bun run smoke:mp` sobe o servidor numa porta livre e confere tudo com 2 clientes. No `bun run dev` não há
servidor de jogo; para apontar para um, defina `VITE_SERVER_URL`. Veja `docs/MULTIPLAYER.md`.

## Railway

`railway.json` define o build (`bun install --frozen-lockfile && bun run build`), o início (`bun run start`) e a
verificação de saúde (`/health`). A porta vem de `PORT`, que a Railway define. Para o mundo das salas ficar salvo entre
deploys, adicione um **Volume** ao serviço e defina `DATA_DIR` com o caminho onde ele foi montado (por exemplo `/data`);
sem volume tudo funciona, mas o mundo zera a cada deploy.

## Cloudflare

`wrangler.toml` publica o mesmo jogo num Worker (`server/cloudflare.ts`): a página sai de `dist/` e cada sala é um
Durable Object com o mundo salvo nele. Para publicar (feito pelo dono da conta, sem segredos no repositório):

```bash
bun add -g wrangler   # ou use npx wrangler
wrangler login        # abre o navegador para entrar na conta Cloudflare
bun run build:cf
wrangler deploy
```

## Número da build

O centro da base do jogo mostra `B.<n>` (por exemplo `B.26`). `n` é a contagem de commits do histórico (`git rev-list
--count HEAD`), então sobe sozinho a cada atualização, sem ninguém precisar editar nada. Um `*` ao lado (`B.26*`) indica
que há alterações ainda não commitadas; `B.dev` aparece quando o git não está disponível. Passe o mouse sobre o selo para
ver o hash do commit e a data. O número é calculado quando o Vite inicia ou faz o build (`buildInfo.config.ts`); em
desenvolvimento, reinicie o servidor para atualizá-lo depois de novos commits.

Em hospedagens que não enviam a pasta `.git` (como a Railway), o número vem da API do GitHub, usando as variáveis
`RAILWAY_GIT_REPO_OWNER`, `RAILWAY_GIT_REPO_NAME` e `RAILWAY_GIT_COMMIT_SHA` que a própria Railway define. Em repositório
privado, defina `GITHUB_TOKEN` (somente leitura) no serviço. Para fixar o número à mão, defina `BUILD_NUMBER`.

## Scripts

| Comando              | O que faz                                      |
| -------------------- | ---------------------------------------------- |
| `bun run dev`        | Servidor de desenvolvimento                    |
| `bun run build`      | Build de produção em `dist/`                   |
| `bun run start`      | Servidor (página + multiplayer), depois do `build` |
| `bun run smoke:mp`   | Teste de fumaça do servidor com 2 clientes (depois do `build`) |
| `bun run lint`       | Checagem de tipos (`tsc --noEmit`)             |
| `bun run lint:eslint`| ESLint                                         |
| `bun run test`       | Testes (Vitest)                                |
| `bun run format`     | Formata com Prettier                           |
| `bun run check:bundle`| Confere os tetos de tamanho do build (rode depois do `build`) |
| `bun run check`      | Tipos + ESLint + testes + build + tetos (igual ao CI) |

## Estrutura

```
src/
  ocean/    oceano, céu, nuvens, câmera, ciclo dia/noite, shaders
  world/    terreno, vento, clima, peixes, pesca
  ship/     modelo, física e equipamentos
  player/   controle do jogador (a bordo, nadando, escalando)
  combat/   canhões, balística, efeitos
  ui/       menus e HUDs
  components/  componentes React
  core/     estado, áudio, configurações, utilitários
  net/      multiplayer no jogo (protocolo, conexão, relógio do mar)
server/     servidor do multiplayer (núcleo das salas em core/, Railway em railway.ts, Cloudflare em cloudflare.ts)
tests/      testes automatizados
docs/       planos e decisões de arquitetura
```

Veja `docs/REFACTOR_PLAN.md` para o plano de modularização e `CONTRIBUTING.md` para as regras de contribuição.

## Tamanho do build

O build gera arquivos separados: `index-*.js` (código do jogo, ~330 kB), `vendor-three-*.js` (~720 kB),
`vendor-react-*.js` (~215 kB) e `SettingsModal-*.js` (~38 kB, painel de ajustes, baixado em segundo plano). As bibliotecas
quase nunca mudam, então o navegador as mantém em cache entre as atualizações do jogo e só rebaixa o código do jogo
(~110 kB comprimido, contra ~375 kB quando era um arquivo só). `scripts/checkBundleSize.mjs` falha o CI se algum arquivo
passar do teto; ao crescer de propósito, ajuste os tetos no script e explique na PR.

`SINGLE_FILE=1 bun run build` junta tudo em um único JS (útil para embutir o jogo numa página só).
