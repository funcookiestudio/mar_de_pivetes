# Multiplayer

Plano e decisões do modo multiplayer. O mesmo servidor roda na **Railway** e no **Cloudflare**: a lógica fica num núcleo
sem nada de plataforma (`server/core`), e cada hospedagem é só uma camada fina por cima.

## Decisões

- **16 jogadores por sala** (cada sala é um "mar" com o próprio mundo).
- **Combate de canhões entre jogadores.**
- **O mundo de cada sala fica salvo** (alterações no terreno e, depois, o que mais for compartilhado).
- Sem servidor, o jogo continua sozinho como hoje (inclusive a prévia de arquivo único).

## Como funciona

### Peças

| Peça | Onde | O que faz |
| --- | --- | --- |
| Protocolo | `src/net/protocol.ts` | Formato das mensagens, comum ao jogo e ao servidor |
| Sala | `server/core/room.ts` | Entrada e saída, relógio do mar, repasse de estados, terreno, salvamento |
| Railway | `server/railway.ts` (fase 2) | Servidor Bun: serve a página e o WebSocket em `/ws`; mundo em SQLite num volume |
| Cloudflare | `server/cloudflare.ts` (fase 3) | Worker serve a página; cada sala é um Durable Object (WebSocket com hibernação, SQLite próprio) |
| Rede no jogo | `src/net/client.ts` (fase 2) | Conecta em `/ws` no mesmo endereço da página, sincroniza o relógio e aplica o que chega |

A sala só conversa com uma interface pequena (`RoomHost`: mandar, fechar, hora; `RoomStorage`: ler e gravar) e é
testada com uma conexão de mentira (`tests/netRoom.test.ts`).

### Quem decide o quê

- **O jogo de cada um** decide o próprio navio e o próprio personagem (resposta imediata). A sala confere se não é
  teleporte (mais de 40 m/s) e recusa; renascer libera um salto a cada 5 s.
- **A sala** decide:
  - o relógio do mar (`epoch`): ondas, vento e hora do dia saem dele, então todos veem o mesmo mar;
  - o terreno: confere alcance (30 m do jogador) e limites, aplica, salva e repassa;
  - quem entra e sai;
  - depois, os acertos de canhão (fase 7).
- Peixes continuam locais (não precisam ser iguais para todos).

### Mensagens

- **JSON** para o que é raro: `hello`, `welcome` (vaga, hora, relógio do mar, quem está, mundo salvo), `join`, `leave`,
  `ping`/`pong`, `terrain`, `error`.
- **Binário** para o estado, 36 bytes por jogador:
  - navio: posição, altura, rumo, velocidade, adernamento, caturro, pano, leme, âncora;
  - personagem: modo, navio em que está, posição (no mundo ou nas coordenadas do navio) e rumo do olhar.
- O jogo manda o próprio estado 10–15 vezes por segundo. A sala manda a cada um, a cada 100 ms, os estados de quem está
  num raio de 700 m, com a hora do servidor para a suavização (~120 ms de atraso, extrapolando pela velocidade).
- Limites por segundo (30 estados, 8 de terreno). Mensagens erradas repetidas derrubam a conexão. Sem `hello` em 10 s,
  a conexão também cai.

### Salvamento

- O mundo da sala (`world`: `edits` grosso e `fine` detalhado, o mesmo formato que o jogo já salva) é gravado no
  máximo a cada 5 s quando muda, e quando o último jogador sai.
- O relógio do mar (`epoch`) é criado na primeira vez e mantido entre reinícios.

### Identidade

Por enquanto, convidado com nome. Na fase 2 entra um token assinado pelo servidor; a chave da assinatura é definida
pelo dono do projeto nas variáveis da Railway e do Cloudflare (nunca no código).

### Desempenho (S10+)

Cada navio de outro jogador é mais um modelo para desenhar: no máximo ~8 navios de perto, versões simplificadas de
longe. O FPS precisa ser medido no aparelho a cada fase.

## Fases (uma PR cada)

1. **Núcleo**: protocolo e sala, testados sem plataforma. *(esta)*
2. **Railway**: servidor Bun e a conexão no jogo; relógio, vento e hora iguais para todos; quem está online.
3. **Cloudflare**: Worker, Durable Object e configuração; o CI compila as duas versões.
4. **Navios dos outros**: navegando, suavizados, com nome e colisão simples entre navios.
5. **Personagens dos outros**: modelo do pirata e animações (parado, andando, nadando, subindo escada).
6. **Terreno compartilhado**: pá, picareta e bomba sincronizadas e salvas no servidor.
7. **Combate e tripulação**: canhões entre jogadores (a sala confere os acertos com a mesma balística do jogo), dano e
   afundamento; entrar como tripulante no navio de outro.
