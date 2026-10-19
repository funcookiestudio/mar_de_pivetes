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
| Salas | `server/core/hub.ts` | Várias salas num processo (Railway): cria sob demanda, guarda o que chega antes de carregar, salva e descarta a vazia |
| Railway | `server/railway.ts` | Servidor Bun: serve a página e o WebSocket em `/ws`; mundo em SQLite num volume |
| Cloudflare | `server/cloudflare.ts` | Worker serve a página; cada sala é um Durable Object (WebSocket com hibernação, SQLite próprio) |
| Rede no jogo | `src/net/client.ts`, `src/net/net.ts` | Conecta em `/ws` no mesmo endereço da página, sincroniza o relógio e aplica o que chega |

A sala só conversa com uma interface pequena (`RoomHost`: mandar, fechar, hora; `RoomStorage`: ler e gravar) e é
testada com uma conexão de mentira (`tests/netRoom.test.ts`).

### Quem decide o quê

- **O jogo de cada um** decide o próprio navio e o próprio personagem (resposta imediata). A sala confere se não é
  teleporte (mais de 40 m/s, pela menor distância dando a volta no mundo) e recusa; renascer libera um salto a cada 5 s.
- **A sala** decide:
  - o relógio do mar (`epoch`): ondas, vento e hora do dia saem dele, então todos veem o mesmo mar;
  - o terreno: confere alcance (30 m do jogador) e limites, aplica, salva e repassa;
  - quem entra e sai;
  - os acertos de canhão, a vida de cada casco, o afundamento e o renascer (fase 7).
- Peixes continuam locais (não precisam ser iguais para todos).

### Mensagens

- **JSON** para o que é raro: `hello`, `welcome` (vaga, hora, relógio do mar, quem está, mundo salvo), `join`, `leave`,
  `ping`/`pong`, `terrain`, `fx`, `shot`, `hit`, `revive`, `error`, `peek`/`counts` (tela de início).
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

Por enquanto, convidado com nome e lado escolhidos na tela de início (guardados no aparelho; ver fase 8). Depois entra um token assinado pelo servidor;
a chave da assinatura será definida pelo dono do projeto nas variáveis da Railway e do Cloudflare (nunca no código).

### Railway (fase 2)

- `bun run start` (`server/railway.ts`): `/health`, página e assets de `dist/` (cache longo em `/assets`, `no-cache` na
  página, rotas desconhecidas caem na página) e `/ws?room=<nome>` (padrão `publico`, `[a-z0-9-]{1,32}`).
- Uma sala por nome, criada quando alguém entra (lê o mundo antes de aceitar); tique a cada 100 ms só com gente; vazia
  por 1 min é salva e sai da memória.
- SQLite (`bun:sqlite`) em `DATA_DIR/mar.sqlite`, tabela `room_data (room, key, value JSON)`. Na Railway, `DATA_DIR`
  aponta para um Volume; sem ele o mundo zera a cada deploy.
- Limites: mensagem de até 64 KB, 8 conexões por IP.

### Cloudflare (fase 3)

- `server/cloudflare.ts` + `wrangler.toml`: o Worker serve `dist/` pelos Static Assets (rota desconhecida cai na
  página), `/health` e `/ws?room=<nome>` (mesma regra de nome). Cada sala é um Durable Object `RoomDO`
  (`idFromName(sala)`) com a mesma `Room`.
- WebSocket com hibernação: o id e a vaga de cada conexão ficam no attachment do WebSocket; se o objeto é recriado,
  ele relê o mundo (`blockConcurrencyWhile`) e volta as conexões com `Room.restore` (o último estado se perde, o
  próximo é aceito). O tique é um alarme a cada 100 ms enquanto há conexões; sem ninguém, salva e para.
- Mundo no storage do próprio objeto (backend SQLite, `new_sqlite_classes`), chaves `world` e `epoch`.
- Diferenças da Railway: sem limite de conexões por IP; o objeto não hiberna enquanto há gente (o alarme acorda).
- Publicar (dono do projeto, uma vez por máquina): `bun add -g wrangler` (ou `npx wrangler`), `wrangler login`, depois
  `bun run build:cf && wrangler deploy`. Nenhum segredo fica no repositório.
- `bun run check:server` empacota o Worker e o servidor da Railway (faz parte do `bun run check`).

### No jogo (fase 2)

- Conecta em `/ws` no mesmo endereço da página (ou `VITE_SERVER_URL`); não conecta no arquivo único (`SINGLE_FILE=1`),
  em `file:` nem no `bun run dev`; com servidor, só depois de "Zarpar" na tela de início (fase 8). Reconecta esperando 1 s, 2 s, 4 s… até 30 s. Sala da página: `?sala=nome`.
- Relógio: diferença para a hora do servidor pela mediana de 7 pings; depois um ping a cada 10 s.
- Manda o próprio estado a ~12 Hz (`src/net/localState.ts`): a bordo ou na escada, `aboard` é a própria vaga e a
  posição vai em coordenadas do navio (`fpvView`); nadando ou em terra, `NOT_ABOARD` e posição no mundo.
- Guarda os estados dos outros com a hora do servidor; `remotePlayers()` devolve cada um suavizado 120 ms atrás.
- Conectado, ondas (`uT`), viradas e rajadas do vento (`WIND.t`), hora do dia e lua saem de `serverNow − epoch`
  (`src/net/seaClock.ts`). Sem servidor, tudo avança sozinho como antes. Os controles de vento e altura do mar do
  painel continuam de cada jogador; o tempo das ondas dá a volta a cada 4 h (precisão do float32 no shader).
- Selo "online · n/16" ao lado do número da build; tocando, a lista de nomes e o campo para trocar o nome.

### Navios dos outros (fase 4)

- `src/ship/remote/`: um molde feito uma vez do navio local (peças estáticas fundidas com a cor no vértice: madeira,
  metais e um por brilho; sem luzes, escadas nem cordas que se mexem) e compartilhado por todos os navios remotos. Cada
  navio só tem as próprias velas (36 vértices, pano recebido) e o nome (sprite, até 150 m).
- Perto (até 250 m, no máximo 8): 4 desenhos (~11,6 mil triângulos). Longe: 2 desenhos (96 triângulos). Além da
  distância de desenho (`renderDistance`): escondido.
- Posição, rumo, adernamento e caturro do estado suavizado; a onda daquele instante é trocada pela de agora no mesmo
  ponto (o relógio do mar é o mesmo), sem tremor.
- Colisão: cápsula no plano por casco (`src/ship/physics/shipContact.ts`); só o navio local é empurrado.
- O personagem é o pirata da fase 5 (abaixo). Sistema `remoteShipsSystem`, logo depois do navio local; sem conexão não
  faz nada.

### Personagens dos outros (fase 5)

- **Modelo** (`pirateModel.ts`): pirata low poly de ~1,85 m (camisa, colete, faixa, bota, tricórnio, barba e tapa-olho)
  em 5 malhas (tronco com cabeça e chapéu, dois braços, duas pernas) com cor por vértice, 264 triângulos. Geometrias e
  material são compartilhados entre todos os piratas, então cada um custa 5 desenhos. Sem luzes, sem sombra própria.
- **Estado novo, sem mudar o pacote**: o byte de modo ganhou dois bits, `LAND_BIT` (0x40, de pé no chão, em terra ou
  vadeando) e `AIR_BIT` (0x20, pulando ou caindo), ao lado do `RESPAWN_BIT`. `mode & MODE_MASK` é o modo. Jogos antigos
  não mandam os bits e aparecem nadando; por isso `PROTOCOL_VERSION` continua 1.
- **Ação** (`piratePose.ts`, lógica pura): deduzida do modo, dos bits e da velocidade que o receptor mede no próprio
  personagem suavizado (horizontal e vertical, nas coordenadas do navio a bordo e do mundo fora): `idle`, `walk`,
  `run` (≥ 3,8 m/s), `air`, `swim`, `tread` (boiando parado), `climb`. Trocar de navio ou de modo zera a velocidade
  (a base das coordenadas muda), sem pulo falso.
- **Animação**: tudo procedural, em ângulos das juntas. A fase de andar e de subir anda pela distância (passo sem
  escorregar; 1 ciclo a cada 1,4 + 0,25·v m; na escada, a cada 0,9 m de subida); nadar, boiar e respirar andam pelo
  tempo. Nadando o tronco gira nos quadris até ficar quase deitado (crawl, braços em círculo); o pirata fica com os
  quadris na água porque o `py` de quem nada já é o dos pés (olhos 65 cm acima da onda).
- **Onde fica** (`remoteCharacter.ts`): a bordo ou na escada é filho do grupo do navio (posição nas coordenadas do
  navio, giro do olhar no referencial dele); fora é filho da cena (mundo). A bordo só aparece com o navio detalhado
  (até 250 m); fora, até 160 m. O corpo gira para onde o jogador olha (suavizado).
- **Nome**: o do navio continua 12 m acima dele; quem está fora do navio ganha o próprio nome sobre a cabeça, até 60 m.
- Por jogador: 5 desenhos do pirata (+ o navio). Com 15 outros, até 75 desenhos a mais; ainda falta medir no aparelho.

### Terreno compartilhado (fase 6)

- **Ao entrar**, o mundo salvo da sala (`welcome.world`) substitui as alterações locais do terreno (o que alguém cavou
  sozinho antes de conectar some). O cliente guarda um espelho do mundo da sala (o que veio ao entrar, mais o que
  chega e o que ele mesmo manda), e o sistema `terrainNet` aplica o espelho inteiro quando a entrada é nova ou o
  terreno local foi recriado (reinício da cena), então nada se perde entre a chegada da mensagem e o primeiro quadro.
- **O que este jogador muda**: o terreno avisa as chaves das células grossas (`modifyArea`) e finas (`modifyFine`)
  tocadas por pá, picareta, bomba ou casco raspando o fundo. O `TerrainOutbox` (`src/net/terrainSync.ts`) junta e
  manda o valor atual de cada uma, uma mensagem a cada 130 ms no máximo (a sala aceita 8 por segundo) e até 600 células
  por mensagem (uma bomba pode ir em duas). Célula a mais de 29 m de onde a sala vê o jogador não vai (a sala recusaria
  a mensagem inteira e contaria como erro).
- **O que os outros mudam** chega em `terrain` e é aplicado com `applyCells` (grava e redesenha só os chunks tocados,
  sem avisar de volta: não há eco).
- **Efeitos** (`fx`, mensagem nova, `PROTOCOL_VERSION` 2): estouro da bomba (com cratera, sem ela, na água), pá
  (cavar, aterrar) e picareta. A sala repassa se o efeito está a até 45 m de quem mandou, no máximo 8 por segundo. Quem
  recebe mostra partículas e onda de choque até 200 m e toca o som até 70 m (`remoteFx`, sem mexer no relevo).
- Sem conexão, os ganchos saem e o terreno volta a ser só de quem joga.

### Combate e tripulação (fase 7)

- **Balística compartilhada** (`src/combat/cannon/ballisticsCore.ts`, sem three): o passo da bala (gravidade, arrasto
  relativo ao vento, 120 subpassos por segundo), o volume do casco para acertos (a cápsula de `shipContact.ts` com
  1,8 m de raio e uma faixa de −1,4 m a +3,4 m da altura do casco) e `traceShot`, o voo inteiro contra uma lista de
  cascos que andam pelo rumo e velocidade. O jogo (`ballistics.ts`) e a sala usam a mesma conta.
- **Disparo**: cada bala do próprio navio vai à sala em `shot` (boca do canhão, velocidade, munição, vento e a hora do
  servidor no disparo; na metralha, só uma das esferas). A sala confere: navio inteiro, boca a até 10 m do próprio
  navio, até 65 m/s, vento até 30 m/s, no máximo 4 balas por segundo; malformada conta como erro.
- **Acerto**: a sala repassa a bala aos outros (que a desenham com os mesmos efeitos: bala, clarão, fumaça, borrifo;
  o canhão sem modelo `CannonRig.fireAt`, sem luzes) e simula o voo contra o último estado de cada outro navio (levado
  pela velocidade até a hora do disparo, descontando até 500 ms de atraso). O primeiro casco atravessado leva 25 de
  dano quando a bala chega (`hit`: vaga, quem atirou, vida, ponto). Cada jogo também para a bala no casco que ela
  atravessa (só visual: faíscas e som), mas o dano é só o da sala.
- **Chão nos tiros** (`src/world/terrain/groundPure.ts`, puro): a bala da sala para quando `y <= max(terreno, onda)`.
  Terreno = `baseH` (relevo + ilhas desenhadas), **sem as edições dos jogadores** (a sala não as guarda por célula);
  longe das ilhas o fundo é considerado abaixo das ondas. Onda = soma da rede `waveLattice` no **estado de repouso**
  (amplitude 1, sem a transição do swell, que no cliente depende do vento; durante a troca de vetor os clientes
  diferem um pouco da sala), no tempo do relógio da sala (`waveTime((disparo - epoch)/1000 + tempo de voo)`, o mesmo
  de `seaClock`). O casco é conferido antes do chão em cada passo. O visual do cliente (`cannonEnv`) usa o terreno
  com edições e as ondas ao vivo: pequenas diferenças são esperadas, o dano é só o da sala. Custo medido: ~200 µs
  por tiro de 10 s (o corte `y > 24` pula a conta quando a bala voa alto). Formato do protocolo inalterado.
- **Vida e afundamento**: 100 por casco (vai no `welcome` de quem entra). Em 0 o navio afunda (`sinking.ts`: deita e
  desce 9 m em 5 s; cada jogo anima o próprio e os dos outros), não atira nem leva bala; 7 s depois a sala manda
  `revive`, a vida volta cheia e o salto seguinte é aceito: o jogo põe o navio na vaga livre (`spawn.ts`), como ao
  entrar. Quem tomou a bala treme a câmera. Conectado, a vida que a sala decide aparece no anel de casco da bússola.
- **Tripulante** (só de passageiro): nadando colado ao costado de um navio de outro (detalhado, até 1,4 m da borda),
  [E] sobe a bordo. Lá anda no convés (as mesmas contas de convés do próprio navio, o modelo é o mesmo) e vai junto
  com o navio; pular sai pela borda e volta a nadar. O estado vai com `aboard` = vaga daquele navio e a posição nas
  coordenadas dele; a sala aceita se o navio existe e a posição cabe no convés (|x| ≤ 3,5 m, |z| ≤ 8 m), senão volta
  para o próprio. Quem vê desenha o pirata no convés daquele navio (inclusive no próprio navio de quem vê). Se o
  navio afunda ou some, o tripulante cai na água.
- **Sem conexão**, os ganchos saem: o canhão volta a ser só deste jogador, sem dano da sala.
- `PROTOCOL_VERSION` 3.

**Falta (depois da fase 7):** tripulante usar leme, velas e canhões do navio do outro (hoje só vai junto); a sala
ignora as edições de terreno dos jogadores nos tiros; dano por munição e por
parte (mastro, vela) e acertos em quem está nadando; a sala confia na velocidade da bala que o jogo manda (só
limita); placar e quem afundou quem; medir FPS no S10+ com balas e afundamentos.

### Lados e tela de início (fase 8)

- **Só com servidor** (o mesmo teste de `startNet`: página por http(s), fora do arquivo único, e no `bun run dev` só com
  `VITE_SERVER_URL`), depois da tela de carregamento, aparece a tela de início (`MultiplayerStart` + `StartScreen`,
  baixada à parte): título, nome, dois cartões (Pirata e Marinha, bandeiras em SVG) e **Zarpar**. Sem servidor o jogo
  abre direto, como antes. Nome e lado ficam no aparelho (`mar-de-pivetes:nome`, `mar-de-pivetes:lado`) e voltam
  preenchidos. A conexão do jogo só abre depois de Zarpar.
- **Nome**: até 14 caracteres (`PLAYER_NAME_MAX` = `NAME_MAX`), campo com contador "n/14", espaços das pontas tirados e
  os do meio juntados; vazio vira "Pirata" ou "Marinheiro". A sala aplica a mesma regra (`cleanPlayerName`). É o nome
  sobre o navio e sobre a cabeça.
- **Contagens antes de entrar**: a tela abre uma conexão que só pergunta (`peek`, a cada 3 s; a sala responde
  `counts` sem dar vaga, e quem pergunta não cai pelo prazo do `hello` enquanto pergunta). Os cartões mostram "n no
  mar" e marcam o lado cheio. A conexão de pergunta fecha ao sair da tela.
- **Equilíbrio** (`canJoinFaction`, `src/net/faction.ts`): se o lado escolhido já tem 2 ou mais jogadores a mais que o
  outro, a sala recusa o `hello` com `error` `faction_full` (com as contagens) e fecha com 4005. O cliente não reconecta
  sozinho; a tela volta com "Lado cheio — escolha o outro ou aguarde". Com 16 na sala um lado tem no máximo 9.
  Quem já está não é tirado se os outros saírem.
- **Protocolo** (`PROTOCOL_VERSION` 4): `hello` leva `faction`; `PlayerInfo` leva `faction` e `berth`; `welcome` leva
  `me` (o próprio jogador como a sala o vê); mensagens novas `peek`/`counts`. Um `hello` sem lado válido entra como
  Pirata. Fogo amigo continua como antes (todo mundo acerta todo mundo).
- **Cores** (`src/ship/factionStyle.ts`), sem malha, luz nem desenho a mais:
  - próprio navio: a bandeira troca (Jolly Roger ou a azul de cruz branca, as duas no mesmo mastro, uma escondida), a
    cor das velas (um material) e a faixa do casco (cor por vértice da malha fundida: vermelha ou azul);
  - navios dos outros: a peça da madeira do molde existe em duas versões (só a faixa muda; mesmo material, mesmos 4
    desenhos), e a bandeira passou para a malha das velas de cada navio (cor por vértice, emblema de cada lado), então
    aparece também de longe;
  - personagem dos outros: o mesmo boneco com a roupa do lado (geometrias por lado, mesmo material); nome na cor do
    lado (dourado ou azul claro). O selo "online" mostra ☠ n ⚓ n e a lista de nomes com o lado.

### Onde cada um nasce

Cada jogador nasce **de pé no píer do próprio lado, ao lado do próprio navio** (fundeado, velas arriadas): os Piratas no
píer do posto pirata, a Marinha no cais novo do forte da Marinha. Cada píer tem **9 vagas** (o máximo de um lado),
10 m entre elas, cada navio entre dois dedos de 11 m, numa bacia dragada (fundo < −3 m sob todo o casco, ≥ 0,4 m das
estacas), e o jogador fica no dedo a leste da vaga, olhando para o navio (`src/world/islands/berths.ts`).

- A sala dá a cada um a primeira vaga livre do lado ao entrar (`PlayerInfo.berth`); se já há um navio parado nela
  (a menos de 5 m), vale a próxima livre do mesmo píer (`pickBerth`, `src/net/spawn.ts`). Não há mais lugares no mar.
- O píer pirata ganhou mais 4 vagas para oeste, sobre a água (`BERTH_COUNT` 9). O cais da Marinha (`NAVY_PIER`,
  `marinhaIsland.ts`; montado em `marinhaDock.ts`, no arquivo da ilha baixado sob demanda) fica ao largo do porto:
  passarela paralela à costa, dedos rumo ao mar (proa para a Ilha Pirata) e uma ponte até o píer do porto, com bacia
  dragada própria. Antes de pôr alguém da Marinha no cais o jogo espera a ilha chegar (até 12 s).
- Ao entrar o jogo ainda espera até 1 s pelo estado dos outros. Só muda de lugar quem está onde o jogo começa ou no
  píer do próprio lado (a menos de 20 m): quem reconecta depois de sair navegando fica onde está.
- **Ao renascer** depois de afundar, o mesmo: o navio volta à vaga (ou à próxima livre do lado) e o jogador fica de pé
  ao lado dele. O salto vai com o bit de renascer, para a sala aceitar.
- Sem servidor, o jogo começa como sempre (na cabine do capitão, no píer pirata).

### Mundo em toro (protocolo 5)

O mapa tem `WORLD_SIZE` = 8192 m de lado e dá a volta nos dois eixos (`src/core/torus.ts`). A simulação local de cada
jogador nunca teleporta (o quadro local cresce: 4097, 5000...), então **a rede é que usa coordenadas canônicas**.

- **No fio, toda posição do mundo é canônica**, em [-W/2, W/2): `sx/sz` do navio, `px/pz` do personagem fora de navio, a
  boca e o ponto de acerto das balas, o ponto dos efeitos. (`px/pz` de quem está a bordo continuam nas coordenadas do
  navio.) As chaves de célula de terreno já eram canônicas (`cellKey`, módulo `W/2` e `W/0,5` células).
- **Cliente, saída** (`localState.ts`, `client.ts`): `wrap()` em estado, tiro e efeito. Cruzar a emenda é um passo comum:
  o remendo da etapa 3 (`RESPAWN_BIT` no primeiro estado depois da travessia) foi removido. O bit só vale para
  teleporte de verdade (`placeShip`, renascer).
- **Cliente, entrada** (`client.ts`): toda coordenada recebida vai ao quadro local **uma vez, na entrada**, com
  `nearestImage`. Estados: a referência é a amostra anterior do mesmo jogador (se tem menos de 1 s: sequência contínua,
  a emenda nunca vira salto de 8 km na interpolação) ou, sem ela, o próprio navio. Tiro, acerto e efeito: o próprio
  navio. Assim `sampleAt`, `RemoteShips`, `shipContact`, `combatSystem` e o resto trabalham em coordenadas locais
  contínuas, como antes. Depois de um rebase do quadro local (`src/core/rebase*.ts`) os buffers dos outros recebem o
  mesmo deslocamento (`NetClient.rebase`, ligado em `net.ts`).
- **Sala** (`server/core/room.ts`), tudo com `wrapDelta`: teste de teleporte do estado (navio e personagem), filtro de
  interesse (700 m: quem está do outro lado da emenda é vizinho), alcance do efeito (`FX_REACH`), da boca do canhão
  (`SHOT_REACH`) e do terreno (`TERRAIN_REACH`). Os alvos de um tiro andam por `v·dt` e a balística
  (`insideHull`/`traceShot`, compartilhada com o jogo) mede navio-bala por `wrapDelta`, então um tiro que cruza a emenda
  acerta o navio do outro lado.
- **Estado guardado é canônico.** Coordenada fora de ±(W/2 + 1 m) é erro (`posição fora do mundo`, conta como mensagem
  inválida). Dentro da folga (o float32 arredonda 4095,99999 para 4096) a sala embrulha com `wrap`. Tiros e efeitos
  fora de ±W/2 são aceitos se o `wrapDelta` cabe no alcance, e repassados já canônicos. Chaves de terreno não
  canônicas são re-chaveadas (`i` e `i + N` são a mesma célula).
- **Tripulante**: a conferência de `aboard` usa só as coordenadas do convés do navio, sem mundo, então não muda; a
  posição de quem está a bordo de outro é a do navio dele (`where`), que é canônica. A vaga de nascimento (`pickBerth`)
  mede a distância aos navios por `wrapDelta`.
- **`PROTOCOL_VERSION` 5**: um cliente 4 mandaria posições sem volta (para a sala 5, teleporte) e a sala 4 não conhece
  a emenda. `hello` leva `w` (tamanho do mundo do jogo) e `welcome` leva `worldSize`: se forem diferentes, a sala
  responde `error` `world` (fecha com 4006) e o jogo também recusa um `welcome` de outro tamanho; em ambos o cliente não
  reconecta e a tela de início mostra o aviso ("Atualize a página"). Versão diferente (`version`) agora também para e
  avisa em vez de reconectar para sempre.
- **Mundo salvo** (`world`): ganha `w`. Sem `w` (salvo antes do toro) as chaves são re-chaveadas pelo módulo (sem
  perdas: as edições existem perto das ilhas, longe da emenda). Com `w` diferente do atual as edições são descartadas
  (`console.info`) e o mundo é regravado com o `w` certo. O `welcome.world` também traz `w`.

Testes: `tests/torusNet.test.ts` (sala: travessia sem congelar, interesse, tiro, efeito, terreno e W; cliente: entrada,
continuidade, rebase; balística; `pickBerth`), além dos testes de antes.

### Layout das ilhas (protocolo 6, `LAYOUT_VERSION` 2)

As 6 ilhas foram reposicionadas (só as posições; formas e giros ficaram): `src/world/islands/layout.ts` guarda as
coordenadas e como foram escolhidas (`bun scripts/islandLayout.ts [--search]` reproduz a tabela de distâncias).

| ilha | x, z (m) |
| --- | --- |
| Kraken (centro do mundo) | 0, 0 |
| Posto pirata (partida offline e Pirata online) | -2048, -2048 |
| Posto da Marinha | 2046, 2047 |
| Caveira | 704, -3136 |
| Lua Minguante | -3136, 704 |
| Vulcão | -1472, 3136 |

Pirata e Marinha ficam em lados opostos do toro (5790 m pelo caminho mais curto); a menor distância entre quaisquer
duas ilhas é 2894 m, e todas ficam a >= 800 m da emenda. O jogo continua começando atracado no píer pirata (`SPAWN`),
agora longe da origem.

- **`PROTOCOL_VERSION` 6**: vagas e nascimento só fazem sentido no mesmo layout; cliente 5 com sala 6 (ou o contrário)
  recebe `version`, não reconecta e a tela de início avisa. Os jogadores precisam recarregar a página.
- **Mundo salvo**: `world.layout` na sala (storage `world`) e `layout` no JSON do navegador (`mar-de-pivetes:world`).
  Sem o campo (layout 1) ou com outro valor, as edições de terreno são descartadas com `console.info` (seed e `epoch`
  ficam) e o mundo é regravado com `LAYOUT_VERSION`. Edições perto da antiga Ilha Pirata cairiam em mar aberto.
- **Carga das ilhas**: no ocioso, só se baixa ilha a menos de `IDLE_PREFETCH_DIST` (2 x `ISLAND_LOAD_DIST`) da câmera.

**Ainda falta (etapa 5):** persistência do cliente com polimento (ilhas perto da emenda, pré-carregar chunks dos dois
lados) e medir no aparelho; a sala conhece ilhas e ondas de repouso nos tiros (sem edições).

### Desempenho (S10+)

Cada navio de outro jogador é mais um modelo para desenhar: no máximo ~8 navios de perto, versões simplificadas de
longe. O FPS precisa ser medido no aparelho a cada fase.

## Fases (uma PR cada)

1. **Núcleo**: protocolo e sala, testados sem plataforma. *(feita)*
2. **Railway**: servidor Bun e a conexão no jogo; relógio, vento e hora iguais para todos; quem está online. *(feita)*
3. **Cloudflare**: Worker, Durable Object e configuração; o CI compila as duas versões. *(feita)*
4. **Navios dos outros**: navegando, suavizados, com nome e colisão simples entre navios. *(feita)*
5. **Personagens dos outros**: modelo do pirata e animações (parado, andando, nadando, subindo escada). *(feita)*
6. **Terreno compartilhado**: pá, picareta e bomba sincronizadas e salvas no servidor. *(feita)*
7. **Combate e tripulação**: canhões entre jogadores (a sala confere os acertos com a mesma balística do jogo), dano e
   afundamento; entrar como tripulante no navio de outro (só de passageiro). *(feita)*
8. **Lados**: tela de início (nome e lado), Pirata ou Marinha com equilíbrio dos times, cores de cada lado e partida no
   píer de cada lado. *(esta PR)*

## Ilhotas

`src/world/islands/isletLayout.ts` lista 9 ilhotas fixas (areia, palmeiras e pedras; sem construções, fora da bússola, do spawn e dos teleportes). O relevo entra em `applyLandmarks`/`landmarkGround` via `TERRAIN_LANDMARKS` e em `groundPure.ts`, então o servidor as considera nos tiros com o mesmo cálculo do cliente. Sem mudança de protocolo nem de `LAYOUT_VERSION` (as ilhotas ocupam mar vazio). Tabela: `bun scripts/isletGen.ts`.

## Protocolo 7: combate de verdade no servidor

Cada navio tem duas integridades que a sala decide: o **casco** (`hp`, 0..100, a 0 afunda) e o **velame** (`rig`, 0..100, rende menos propulsão: `rigFactor`, de 100% a 30%). O dano de uma bala depende da munição (tabelas em `protocol.ts`, derivadas de `AMMO.k`):

| Munição | Casco | Velame |
|---|---|---|
| Maciça | 25 | 4 |
| Corrente | 6 | 30 |
| Metralha | 12 | 18 |

`hit` e `revive` levam `rig`; `welcome` leva o velame de cada jogador. O jogo mostra o aviso "Velame avariado" no próprio navio e reduz a propulsão de acordo.

### Reparo e encalhe (servidor decide)

- `repair` (cliente → sala, no máximo 2 por segundo): com a âncora lançada (extensão ≥ 0,9) e o navio quase parado (< 0,6 m/s), devolve 1 de casco por pedido; com o casco cheio, 2 de velame. A resposta é `cond` (`slot`, `hp`, `rig`) para todos. Online o jogo gasta a madeira e manda um `repair` por segundo; sozinho o casco sobe localmente.
- `ground` (cliente → sala, até 3 por segundo): o jogo avisa a velocidade de impacto no fundo. A sala só aceita com fundo raso sob o navio (relevo > −4 m) e impacto até a velocidade do navio + 2 m/s, calcula o dano com a mesma conta (`groundDamage`: 10 por m/s acima de 2, máximo 20 por aviso) e responde `cond`; se o casco zera, o navio afunda (`hit` com `by` = o próprio).
- Online o jogo não aplica dano nem reparo local: a vida do casco vem sempre da sala.

### Nadadores e quem anda fora de navio

Quem está fora de navio (nadando ou em terra, `aboard = NOT_ABOARD`) tem **vida do corpo** (`BODY_HP` 100) e leva bala: a balística da sala testa o corpo (cilindro de raio 0,7 m, de 0,6 m abaixo a 1,3 m acima do `py`) junto com os cascos, o primeiro que a bala atravessa vale. Dano por munição: maciça 50, corrente 15, metralha 35 (`BODY_DAMAGE`). `phit` (`slot`, `by`, `hp`, ponto do acerto) vai a todos; com 0 o jogador cai e `previve` chega `BODY_DEAD_MS` (3 s) depois: o jogo o devolve ao convés do próprio navio. Sem levar bala por 10 s a vida do corpo volta ao máximo. Quem está a bordo de um navio é protegido pelo casco.

### Placar por facção

A sala conta por jogador (navios afundados, abates e mortes, só na sessão) e por lado (totais guardados com o mundo, chave `score`). Afundar um navio de outro lado vale 3 pontos e matar quem está fora de navio, 1 (`SCORE_POINTS`); fogo amigo e encalhe não dão crédito, mas contam a morte da vítima. `score` (`rows` e totais `f`) vai a todos no máximo uma vez por segundo, quando muda, e a quem entra. No jogo, **Tab** (ou o botão 🏆 no canto) abre o placar com os dois lados.

### Passageiro nos controles

Quem está a bordo do navio de outro (tripulante) pode mandar ordens ao dono: leme, velas, vergas, âncora e canhões. As ordens saem dos mesmos menus do jogo (Ordens do Capitão, **Q**; o menu novo **Leme** prende o leme a bombordo, boreste ou ao centro) e do disparo dos canhões: se o jogador é tripulante, a ordem vai como `crewcmd` (`CrewCmd`) e **não** muda o próprio navio. A sala confere que o remetente está a bordo de um navio vivo que não é o dele (no máximo 10 por segundo) e repassa a ordem só ao dono, que a aplica (`applyCrewCmd`). O leme preso por tripulante solta quando o dono mexe no leme em 3ª pessoa. Um comando malformado conta como erro do remetente.

### Clima pelo servidor

A sala decide o vento e o mar de todos: a cada `WEATHER_MS` (4 min) troca o tempo, escolhido por `weatherFor(índice, semente)` entre Calmaria, Brisa leve, Vento ideal, Vento forte e Tempestade (pesos 1, 2, 3, 2, 1; nunca o mesmo duas vezes seguidas; direção em passos de 15°). A semente é o início do relógio da sala, então reiniciar a sala não embaralha o clima. `welcome` leva o clima de agora (`weather`) e `weather` vai a todos na virada. O jogo (online) aplica a velocidade, a direção e as rajadas do vento, a altura das ondas e a agitação, aproximando-se do novo tempo em ~25 s e avisando "O tempo mudou". Os ajustes locais de vento e mar não existem online.

### Identidade assinada

Com a variável **`IDENTITY_KEY`** definida no servidor (na Railway: Variables; no Cloudflare: segredo do Worker; um texto longo e aleatório que só o dono conhece), a sala emite a cada jogador um token `<id>.<assinatura>` (HMAC-SHA256 do id com essa chave, em `server/core/hmac.ts`, sem dependências). O jogo o guarda no aparelho (`mar-de-pivetes:token`) e o apresenta no `hello`; a sala confere a assinatura, então ninguém forja o id de outro. O id estável faz duas coisas: **reserva o nome** (um id guarda um nome por vez; outro id pedindo o mesmo nome, sem diferenciar maiúsculas, recebe `name_taken`; os nomes genéricos "Pirata" e "Marinheiro" não se reservam; ficam guardados com a sala) e **derruba a sessão antiga** quando o mesmo id reconecta. Sem a variável a identidade fica desligada e nada muda. Trocar a chave invalida todos os tokens (cada jogador ganha um id novo; os nomes reservados ficam com ids que ninguém mais tem, então convém limpar a chave `names` do armazenamento da sala ao trocar). O servidor nunca imprime a chave.

### Pontos por jogador entre sessões

Com `IDENTITY_KEY` ligada, a sala guarda (chave `career` do armazenamento, junto com o mundo) os afundados, abates e mortes de cada id de jogador, até 2000 ids (os mais antigos saem primeiro). Ao entrar com o token, o jogador volta com os próprios pontos no placar (Tab). Sem chave não há id e nada é guardado. Os totais dos lados continuam valendo só para a sala atual do volume.

O mar e o vento online são calibrados pelo jogo offline (onda 0,4, agitação 0,5, vento 8 m/s): Calmaria 0,2 de onda e 2 m/s; Vento ideal 0,4 e 8 m/s; Tempestade 0,65 e 16 m/s (o vento ainda multiplica a onda por até 1,6). Por cima do tempo da sala o jogo aplica uma variação lenta do relógio compartilhado (`driftWeather`: vento ±15%, direção ±10°, onda ±12%), igual para todos, para o clima não ficar parado entre as trocas.
