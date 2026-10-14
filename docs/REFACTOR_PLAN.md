# Plano de refatoração

Objetivo: projeto modular, tipado e testado, sem reescrever o que já funciona. Cada fase é uma PR pequena, com `tsc`,
ESLint, testes e build verdes.

| Fase | Entrega | Estado |
| ---- | ------- | ------ |
| 1 | ESLint, Prettier, Vitest, CI, README, CONTRIBUTING; remover lixo do repositório | feito |
| 2 | `strict` e nomes legíveis para os globais | feito (campos internos ainda curtos) |
| 3 | Testes de caracterização: balística, física do navio, vento, menu radial, mapa de altura, encalhe | feito (49 testes) |
| 4 | Loop dividido em sistemas e `GameWorld` com reset (feito); instanciar o mundo em vez de singletons (pendente) | parcial |
| 5 | Dividir `radialOrders`, `fishing`, `ship`, `SettingsModal` | feito |
| 6 | Interface toda em React; divisão do bundle | pendente |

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

`OceanScene` não contém mais o corpo do quadro. Cada etapa é um `SceneSystem` em `src/ocean/systems/`, executado na ordem
de `SCENE_SYSTEMS`: `seaClock → wind → helm → ship → camera → lighting → telemetry → entities → sky → lensFlare →
exposure → terrain → cameraShake`. Um sistema recebe `SceneRuntime` (a própria cena) e `FrameState` (`dt` e o vento do
quadro). A ordem importa: `wind` publica `vwx/vwz/wang` que `ship` consome; `lighting` roda antes de `telemetry`.
Para adicionar uma etapa, crie `xxxSystem.ts` e registre no `index.ts`. Renderização e resolução dinâmica seguem na cena.

## GameWorld (fase 4B)

`gameWorld` (em `core/state.ts`) agrupa as fatias de estado de uma partida e `resetGameWorld()` as restaura in-place a
partir de um instantâneo do carregamento. `OceanScene.dispose()` chama o reset, então recriar a cena não herda posição,
vida, inventário ou teclas. Os testes usam o mesmo reset.

**Ainda singletons (próximo passo):** `shipModel` (malha e velas), `WIND`/`WIND_CFG`, `fishManager`, `fishingSystem`,
`archipelagoTerrain`, `playerEquipment`, `Audio`. Eles guardam recursos de GPU/DOM e precisam virar instâncias criadas e
destruídas pelo `GameWorld`. Só depois disso dá para ter mais de um navio (inimigos) ou duas cenas na mesma página.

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
