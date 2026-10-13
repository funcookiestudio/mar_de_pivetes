# Correção Definitiva do Piscar de Tela (Screen Flickering) no Oceano Low Poly

Diagnóstico aprofundado e eliminação do efeito de piscar periódico na tela durante a navegação e exploração, estabilizando o buffer de desenho WebGL e otimizando o pipeline de renderização e telemetria.

### Decisões Críticas Confirmadas com o Usuário

> [!IMPORTANT]
> **Causa Raiz Confirmada**: A tela pisca constantemente a cada segundo em todos os dispositivos devido a uma oscilação na lógica de resolução dinâmica no loop de renderização (`OceanScene.ts`, linhas 638–650). A cada 40 quadros (~0,6 s), a verificação de FPS alterava `pixelRatio` e invocava `setSize`, forçando o navegador a desalocar e recriar o framebuffer WebGL, gerando quadros pretos/em branco repetidamente.

- **Frequência do Problema**: O piscar ocorre de forma contínua a cada ~1 segundo durante o jogo normal.
- **Dispositivos Afetados**: Ocorre tanto no computador (desktop) quanto em dispositivos móveis (touch/mobile).
- **Abordagem Escolhida**: Resolução estável e contínua baseada estritamente nas preferências do jogador (`GRAPHICS.pixelRatio`), configurável pelo modal de ajustes (F2 / ⚙️), sem redimensionamento forçado a cada ciclo de quadros.

---

## 1. Visão Geral e Diagnóstico Técnico

### As Três Causas Identificadas

1. **Oscilação do Buffer WebGL (Causa Primária)**:
   - Em `src/ocean/OceanScene.ts`, um bloco no final do loop (`startLoop`) acumulava o tempo de 40 quadros e, caso o frametime médio ficasse acima de 21 ms ou abaixo de 12,5 ms, chamava `renderer.setPixelRatio(...)` e `handleResize()`.
   - Chamar `setPixelRatio` seguido de `setSize` no Three.js redimensiona o elemento `<canvas>` no DOM e seu buffer interno. No WebGL, alterar o tamanho do buffer de desenho apaga o conteúdo do quadro e causa piscadas visíveis.
   - Como a redução aumentava o FPS e a melhora reduzia o tempo abaixo de 12,5 ms, o sistema entrava em um ciclo infinito de aumento e redução a cada 40 quadros.

2. **Interceptação Agressiva de Tela Cheia no Touch/Pointer**:
   - Em `src/core/fullscreen.ts`, a função `initForceFullscreenOnTouch()` registrava ouvintes de captura em `window` e `document` para `touchstart`, `touchend`, `pointerdown` e `click`.
   - A cada clique ou toque no jogo ou nos menus, `requestFullscreen()` era chamado até 8 vezes simultâneas. Em iframes ou navegadores onde permissões de tela cheia são restritas ou geram barras de aviso do sistema operacional, ocorriam saltos de layout e piscamento de viewport.

3. **Inundação de Atualizações de Estado no React (60–120 FPS)**:
   - Em `src/ocean/OceanScene.ts`, os callbacks `onTimeUpdate` e `onNavUpdate` eram invocados todo único quadro, disparando múltiplos `setState` em `App.tsx` (`setTimeStr`, `setHour`, `setNavTelemetry`).
   - A cada quadro, um novo objeto de telemetria era alocado, provocando reconciliação completa da árvore React de interface, competindo com a GPU e gerando quedas de FPS que retroalimentavam o ciclo de oscilação do WebGL.

---

## 2. Experiência do Usuário e Estabilidade Visual

```
┌────────────────────────────────────────────────────────┐
│                   OCEANO LOW POLY                      │
│                                                        │
│  [Buffer WebGL Estável] ───────> Taxa de quadros lisa  │
│  Sem chamadas cíclicas de setSize    (60 FPS cravados) │
│                                                        │
│  [Controle de Gráficos F2] ────> Escala do Usuário     │
│  Qualidade Baixa/Média/Alta      (0.75x a 2.0x fixo)   │
│                                                        │
│  [Telemetria React 10 Hz] ─────> UI Fluida sem Stutter │
│  Bússola, Vento e Âncora         Zero perda de quadros │
└────────────────────────────────────────────────────────┘
```

- **Experiência de Jogo Contínua**: O mar, ilhas, navio e céu permanecem renderizados sem interrupções pretas ou brancas.
- **Transição Suave de Controles**: Toques e cliques na interface respondem imediatamente sem disparar requisições em cascata de tela cheia.
- **Configurações Respeitadas**: Se o jogador selecionar um preset gráfico mais leve (ex: modo Baixo/Médio) ou configurar a escala em 1.0x / 1.5x, o renderizador mantém a resolução escolhida de forma consistente.

---

## 3. Decisões Arquiteturais e Trade-Offs

### Decisão 1: Remoção do Redimensionamento Forçado a cada 40 Quadros
- **Abordagem**: Eliminar a alteração de `pixelRatio` e chamada de `handleResize()` no loop de animação de `OceanScene.ts`. Delegar o controle de resolução inteiramente para o sistema de preferências de vídeo `GRAPHICS.pixelRatio` e o listener `subscribeGraphicsSettings`.
- **Justificativa**: Garante que o canvas só seja redimensionado quando o jogador explicitamente alterar as configurações gráficas ou quando a janela do navegador mudar de tamanho (`resize`).
- **Alternativa Descartada**: Manter resolução dinâmica com histerese mais ampla. Descartada pois no WebGL moderno qualquer alteração na dimensão física do canvas sempre causa recompilação/recriação de textura de buffer e flash de tela em diversos navegadores.

### Decisão 2: Correção do Módulo de Tela Cheia
- **Abordagem**: Tornar a tela cheia opcional e segura, acionada apenas sob intenção explícita ou em interação controlada, sem disparar repetidamente em múltiplos eventos (`touchstart`, `touchend`, `pointerdown`, `click`). Prevenir erros silenciosos e chamadas redundantes se o navegador estiver em iframe ou já estiver em tela cheia.
- **Justificativa**: Evita piscadas provocadas pelo navegador tentando entrar/sair de modo fullscreen ao interagir com analógicos e botões do HUD.

### Decisão 3: Estrangulamento (Throttling) da Telemetria para o React
- **Abordagem**: Em `OceanScene.ts`, atualizar os callbacks `onTimeUpdate` e `onNavUpdate` em intervalos controlados (ex: a cada 100 ms / 10 Hz) em vez de a cada quadro de animação (16 ms / 60 Hz).
- **Justificativa**: O olho humano lê valores numéricos de telemetria perfeitamente a 10 Hz. Isso reduz a carga do React em mais de 80%, liberando a thread principal para manter 60 FPS estáveis na GPU.

---

## 4. Arquitetura Técnica e Plano de Execução

```
[Loop de Renderização (OceanScene.ts)]
  │
  ├── 1. Atualiza Física & Ondas (dt)
  ├── 2. Renderiza Cena: renderer.render(scene, camera)
  ├── 3. Throttling de Telemetria (10 Hz):
  │        onNavUpdate / onTimeUpdate (só a cada 6 quadros)
  └── 4. [REMOVIDO] Bloco de oscilação pixelRatio / setSize

[Configurações Gráficas (graphicsSettings.ts & SettingsModal.tsx)]
  │
  └── Controla pixelRatio estavelmente:
        subscribeGraphicsSettings -> atualiza uma única vez
```

### Arquivos Alvo para a Execução

1. **`src/ocean/OceanScene.ts`**:
   - Remover as linhas de redimensionamento e alteração periódica de `pixelRatio` (linhas 637–650).
   - Adicionar acumulador de telemetria para limitar o disparo de `onNavUpdate` e `onTimeUpdate` para 10 Hz.
   
2. **`src/core/fullscreen.ts`**:
   - Sanitizar os ouvintes de evento para evitar chamadas duplicadas por clique/toque, adicionando debounce e checagem de suporte a fullscreen.

3. **`src/App.tsx`**:
   - Evitar re-renders desnecessários garantindo que os estados atualizados por telemetria sejam estáveis.
