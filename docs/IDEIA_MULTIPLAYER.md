# Ideia: multiplayer (guardada, ainda não iniciada)

Status: **só ideia**. Nada foi implementado. Retomar quando o dono do projeto pedir.

## Por que não é trivial
Hoje o jogo roda inteiro no navegador, sem servidor de jogo. Fatos verificados no código (out/2026):

- **Ajuda:** o terreno nasce de uma semente (`setTerrainSeedOffset`, `src/world/archipelago.ts`), então todos podem ver as mesmas ilhas
  só compartilhando a semente. O estado do navio (`shipState`, `src/core/state.ts`) é pequeno e fácil de enviar e interpolar.
  A malha do navio já foi unificada (menos draw calls) para mostrar outros navios.
- **Complica:** o terreno é deformável (cavar/aterrar → precisa de registro de edições); relógio, vento e clima são locais a cada
  jogador; há `Math.random()` em ~60 pontos (peixes, clima, vento, pesca); combate (canhão, dano, colisão) exige um servidor que decida;
  o S10+ é limitado por CPU/draw calls, então o número de navios visíveis precisa ser limitado.

## Plano em fases (cada uma em PRs pequenas)
1. **Presença:** servidor leve (WebSocket, salas por código). Todos no mesmo mundo, veem navios e nomes, com semente, hora e vento
   compartilhados. Sem combate.
2. **Mundo compartilhado:** edições de terreno sincronizadas; chat ou emotes rápidos.
3. **Combate:** o servidor decide canhões, dano, afundamento e colisão.

## Hospedagem
- **Railway (recomendado para começar):** programa sempre ligado (Node/Bun) com WebSocket; segundo serviço no mesmo projeto; ideal para
  salas na memória e laço fixo (~20 Hz). Ponto fraco: região única (pelo que se lembra, sem região no Brasil; atraso estimado de
  100–150 ms dos EUA, **não medido**).
- **Cloudflare:** Workers + Durable Objects (uma sala persistente por Durable Object, perto dos jogadores; há presença no Brasil).
  Escala bem, mas é outro modelo de programação e um laço constante é mais trabalhoso/caro. Boa opção para migrar depois, se o jogo crescer.
- Preços e regiões citados de memória: **conferir na documentação atual** antes de decidir.

## Perguntas em aberto (precisam de resposta antes de começar)
1. Estilo: cooperativo com amigos, PvP ou os dois?
2. Quantos jogadores por sala: 4, 8, 16?
3. Público: só amigos (código de sala) ou aberto (contas e antitrapaça)?

Palpite inicial: fase 1, salas por código, para amigos, hospedada na Railway.
