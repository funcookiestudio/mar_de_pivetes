# Plano de refatoração

Objetivo: projeto modular, tipado e testado, sem reescrever o que já funciona. Cada fase é uma PR pequena, com `tsc`,
ESLint, testes e build verdes.

| Fase | Entrega | Estado |
| ---- | ------- | ------ |
| 1 | ESLint, Prettier, Vitest, CI, README, CONTRIBUTING; remover lixo do repositório | feito |
| 2 | `strict` e nomes legíveis para os globais | feito (campos internos ainda curtos) |
| 3 | Testes de caracterização: balística, física do navio, vento, menu radial, mapa de altura, encalhe | feito (49 testes) |
| 4 | Loop dividido em sistemas, `GameWorld` com reset e ciclo de vida dos serviços (`resetGameServices`) | feito |
| 5 | Dividir `radialOrders`, `fishing`, `ship`, `SettingsModal` | feito |
| 6 | Divisão do bundle (feito); interface em React: bestiário, HUD do canhão, monitor de FPS, HUD de pesca, profiler `?debug=1` e menu radial (feitos) | feito |

## Dívida técnica registrada pelo ESLint (avisos)

- `no-explicit-any`: ~90 usos; tipar `INT`, `PL.ladder`, `SailObject`.
- ~~`no-dupe-else-if` em `fishing`~~: corrigido. O ramo `else if (S.q && S.r)` nunca executava (estava dentro de `if (S.r)`); agora é
  `else if (S.q)` e dá um nó de linha às varas com guias e sem molinete (Bambu das Índias e Freixo emendado). Coberto por
  `tests/fishingRod.test.ts`.
- `no-empty`, `no-useless-assignment`, `no-useless-escape` e `react-hooks/set-state-in-effect`: corrigir por área.

## Decisões

- TypeScript fixado em 6.x porque o `typescript-eslint` ainda não suporta o TypeScript 7. Reavaliar quando suportar.
- Prettier está configurado, mas o código existente ainda não foi reformatado em massa, para não poluir o histórico.
  Formatar por pasta, junto com cada fase.

## Testes (fase 3)

- `tests/*.test.ts`, executados com Vitest. Arquivos que tocam DOM usam `// @vitest-environment happy-dom`.
- São testes de **caracterização**: fixam o comportamento atual para que as fases 4 e 5 provem que não o alteraram.
- `updShipPhysics` e `resolveStickSelection` ainda são testados pelos singletons globais e pelo módulo inteiro
  (`radialOrders` importa DOM). Na fase 4/5, extrair a lógica pura para módulos próprios e testar sem happy-dom.

## Nomes dos globais (fase 2)

| Antes | Depois | Antes | Depois |
| ----- | ------ | ----- | ------ |
| `ST` | `shipState` | `INT` | `interactionState` |
| `WI` | `windState` | `REF` | `originRef` |
| `HM` | `helmState` | `SH` | `shipModel` |
| `AN` | `anchorState` | `H()` | `waveHeightAt()` |
| `LD` | `ladderState` | `sc` | `worldScene` |
| `PL` | `playerState` | `cv` | `canvasEl` |
| `fp` | `fpvView` | `CAM` | `cameraState` |

O projeto já compilava com `strict`; agora ele está ligado no `tsconfig.json`. Os **campos** dos estados (`d`, `t`, `hd`,
`pt`, `wr`…) continuam curtos e documentados em comentários; renomeá-los fica para a fase 4, junto com o `GameWorld`.

## Loop em sistemas (fase 4A)

`OceanScene` não contém mais o corpo do quadro. Cada etapa é um `SceneSystem` em `src/ocean/systems/<assunto>/` (ver `docs/AMBIENTE.md`), executado na ordem
de `SCENE_SYSTEMS`: `seaClock → wind → helm → ship → camera → lighting → telemetry → entities → sky → lensFlare →
exposure → terrain → cameraShake`. Um sistema recebe `SceneRuntime` (a própria cena) e `FrameState` (`dt` e o vento do
quadro). A ordem importa: `wind` publica `vwx/vwz/wang` que `ship` consome; `lighting` roda antes de `telemetry`.
Para adicionar uma etapa, crie `xxxSystem.ts` e registre no `index.ts`. Renderização e resolução dinâmica seguem na cena.

## GameWorld (fase 4B)

`gameWorld` (em `core/state.ts`) agrupa as fatias de estado de uma partida e `resetGameWorld()` as restaura in-place a
partir de um instantâneo do carregamento. `OceanScene.dispose()` chama o reset, então recriar a cena não herda posição,
vida, inventário ou teclas. Os testes usam o mesmo reset.

**Serviços com ciclo de vida (fase 4C):** `shipModel`, `fishManager`, `fishingSystem`, `archipelagoTerrain`,
`playerEquipment` e `Audio` continuam sendo exportados por módulo, mas agora como ligações vivas do ES
(`export let`) e cada um tem `dispose()` e `recreateX()`. `resetGameServices()` (em `core/services.ts`) descarta e recria
todos e reinicia o estado da partida; a `OceanScene.dispose()` o chama. Quem importa o serviço passa a ver a nova
instância, sem mudar os imports. Evita: listeners duplicados, objetos empilhados na câmera/cena global e materiais
descartados reaproveitados numa cena nova. Não evita (de propósito, fica para depois): passar os serviços por parâmetro
(injeção explícita) e ter duas cenas ao mesmo tempo, o que ainda exigiria que `worldScene`, `cam` e `shipState` deixassem
de ser globais.

## Arquivos divididos (fase 5)

| Antes | Depois | Como foi provado que nada mudou |
| ----- | ------ | ------------------------------- |
| `ui/radialOrders.ts` (2276 linhas) | fachada + `ui/radial/*` (geometry, icons, svg, palette, subTabs, needle, actions, menus, menuView, selection, setup, state) | mesma contagem de polígonos ao abrir o menu; testes de geometria sem DOM |
| `world/fishing.ts` (1751) | `world/fishing/*` (FishingSystem, rods, materials, rodModel, inputs, hud, states, reelState, rodPose) | todas as linhas de lógica preservadas; 11 estados exercitados no navegador |
| `ship/ship.ts` (1215) | `ship/build/*` (12 etapas em ordem) + `shipTypes.ts` | impressão digital da geometria idêntica (`tests/shipModel.test.ts`) |
| `components/SettingsModal.tsx` (1173) | modal + `components/settings/*Tab.tsx` | HTML das 5 abas idêntico (`tests/settingsModal.test.ts`) |

Arquivos ainda acima de ~400 linhas: `ui/radial/menus.ts` (dados dos menus), `ship/build/sails.ts`, `OceanScene.ts`,
`player/playerController.ts`, `world/archipelago.ts`, `world/fish.ts`, `ship/playerEquipment.ts`, `core/debugProfiler.ts`.
Os estados de pesca ainda leem muitos campos públicos de `FishingSystem`; um `FishingState` tipado é o próximo passo.

## Remontagem e StrictMode

O app não usa `StrictMode`. Para verificar o ciclo de vida, monte temporariamente com `<StrictMode>` em `main.tsx`
(em desenvolvimento ele monta, desmonta e monta de novo): na `main` anterior o `F` nunca equipava a vara e o WebGL
acusava erro de shader num material já descartado; com `resetGameServices()` funciona. Ligar o `StrictMode` de forma
permanente é uma decisão à parte.

## Divisão do bundle (fase 6a)

Medido no build: `three` é ~55% do JS e `react-dom` ~17%; o código do jogo é ~25%. Como o jogo precisa de `three` e de
React para iniciar, o primeiro acesso baixa quase o mesmo total (-3%); o ganho real é de **cache**: bibliotecas em
arquivos próprios (`vendor-three`, `vendor-react`) que não mudam a cada atualização. O painel de ajustes (`SettingsModal`
e abas) virou um arquivo sob demanda, baixado em segundo plano (com prazo de 3 s, porque o jogo quase não deixa o navegador
ocioso) e montado fechado quando chega. `motion` e `lucide-react` estavam no `package.json` sem nenhum uso e foram
removidos. Tetos de tamanho por arquivo no CI (`scripts/checkBundleSize.mjs`).

## Interface em React (fase 6b)

Uma tela por PR. O que ainda é DOM montado à mão migra para componentes React, sem mudar o visual.

- **Bestiário (feito):** `components/BestiaryModal.tsx`, com o estado aberto/fechado em `ui/bestiaryStore.ts`. O menu radial, que não é React, abre pelo `bestiaryStore.open()`. Fechado, o componente não renderiza nada; Esc e o X fecham.
- **HUD do canhão (feito):** `components/CannonHud.tsx` lê o estado a cada quadro (`ui/cannonHudView.ts`, função pura e testada) e só redesenha quando algo muda. O teclado (Z/X/M) e o disparo ficaram em `ui/cannonInput.ts`; os botões chamam as mesmas funções. A regra "sem canhões ativos, a mira volta ao leme" saiu do HUD e foi para o `shipSystem`.
- **Monitor de FPS (F3) (feito):** a coleta saiu do DOM. `debug/perfMetrics.ts` mede, monta o relatório CSV e publica um snapshot (`getPerfSnapshot`/`subscribePerf`), e `components/PerfOverlay.tsx` desenha o botão, o painel e o modal de cópia. O F3 e o redimensionamento agora são ligados e desligados com o componente, e religar a coleta (cena recriada) não duplica nada.
- **HUD de pesca (feito):** `components/FishingHud.tsx` lê `fishing/hudView.ts` (função pura, testada) a cada quadro, pelo hook `useFrameSnapshot` que o HUD do canhão também usa. Os botões da tela chamam `fishing/buttons.ts`. O `FishingSystem` deixou de guardar referências do DOM (`ui`, `bindUI`, `updateHUD`); `inputs.ts` ficou só com o teclado e o mouse livre.
- **Profiler `?debug=1` (feito):** `core/debugProfiler.ts` só mede (intercepta rAF, timers e listeners, tempos por sistema, log de 30 s) e publica um snapshot a 1 Hz (`getDebugSnapshot`/`subscribeDebug`); `components/DebugProfilerPanel.tsx` desenha o painel. As chaves e o PixelRatio passam por `setDebugFlag`/`setDebugPixelRatio`, em vez de a interface alterar imports.
- **Menu radial (em andamento, em fatias):** é a tela mais acoplada (SVG desenhado à mão, ponteiro, joystick, agulha). Cada fatia é uma PR com o mesmo visual, comprovado comparando o HTML do overlay antes e depois (a cena 3D ao fundo é animada, então captura de tela não serve para isso).
  - **Fatia 1 (feita):** `components/RadialMenuOverlay.tsx` tem a casca (título, roda, centros, descrição, joystick) e `ui/radial/radialStore.ts` guarda aberto/fechado e o título. O overlay fica sempre montado e só muda o `display`, porque o desenho das fatias e a seleção ainda procuram os elementos pelo id.
  - **Fatia 2 (feita):** os auxiliares de `svg.ts` montam uma árvore de dados (`SvgNode`) na mesma ordem de chamadas de antes (o sorteio das rachaduras não muda); `radial/radialScene.ts` (`buildRadialScene`, sem DOM) devolve a árvore; `radialStore` a publica junto com o banner inferior; `components/RadialScene.tsx` a desenha. Os ouvintes (`pointerenter`, `click`) seguem nativos, ligados por `ref`, para o `stopPropagation` se comportar como antes.
  - **Fatia 3a (feita):** código morto fora. A agulha (`updateNeedleVisual`, `createRadialNeedle`, os campos de estado dela) procurava elementos que nada cria, e os botões HTML escondidos do centro (`radial-hub-top/bottom/center`) nunca eram mostrados, então os handlers deles não disparavam.
  - **Fatia 3b (feita):** `radial/pointerInput.ts` tem os tratadores de ponteiro (descer, mover, soltar, cancelar, clique no fundo), tipados só nos campos que leem, e `RadialMenuOverlay` os recebe como props. O joystick virtual é um componente pequeno (`RadialJoystickView`) alimentado por uma fatia própria do `radialStore`, para arrastar o dedo não redesenhar a roda; `needle.ts` virou `joystick.ts`.
  - **Fatia 3c (feita):** `radial/keyboardInput.ts` (Q, Tab, Esc, WASD/setas, Enter/Espaço, e o C dos canhões que estava em `cannonMenu.ts`), ligado por `useRadialKeyboard`, que solta os ouvintes ao desmontar (o do C ficava global para sempre); os três botões de abrir são `onClick` com `toggleRadialMenu`; o toast é o store `radial/orderToast.ts` mais o componente `OrderToast`. O `setup.ts` deixou de existir. Código morto removido: o ouvinte do evento `spots-order-toast` (nada o dispara) e `registerRadialHelpers`/`setAllFn` (nada passa `helpers`).
  - **Observação:** a visibilidade dos botões de ordens/inventário/canhões é decidida **uma única vez**, na montagem da interface (`updateRadialOrdersVisibility` só era chamada ali). Mantive o comportamento; reavaliar ao vivo seria uma mudança à parte.
