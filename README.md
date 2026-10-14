# Mar de Pivetes

Jogo de navegação e exploração pirata em low poly, feito com React, Three.js e Vite: oceano procedural com ciclo dia/noite,
vento e clima, física de veleiro, ilhas deformáveis, pesca e canhões.

## Como rodar

```bash
bun install
bun run dev        # http://localhost:3000
```

Adicione `?debug=1` à URL para abrir o profiler de desempenho.

## Scripts

| Comando              | O que faz                                      |
| -------------------- | ---------------------------------------------- |
| `bun run dev`        | Servidor de desenvolvimento                    |
| `bun run build`      | Build de produção em `dist/`                   |
| `bun run lint`       | Checagem de tipos (`tsc --noEmit`)             |
| `bun run lint:eslint`| ESLint                                         |
| `bun run test`       | Testes (Vitest)                                |
| `bun run format`     | Formata com Prettier                           |
| `bun run check`      | Tipos + ESLint + testes + build (igual ao CI)  |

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
tests/      testes automatizados
docs/       planos e decisões de arquitetura
```

Veja `docs/REFACTOR_PLAN.md` para o plano de modularização e `CONTRIBUTING.md` para as regras de contribuição.
