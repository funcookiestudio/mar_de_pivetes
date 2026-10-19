# Ambiente: quem cuida de quê

Cada assunto tem um dono, uma pasta de sistemas (`src/ocean/systems/<assunto>/`), um lugar nos Ajustes e um grupo no painel de FPS.

| Assunto | Dono do valor | Sistemas (por quadro) | Ajustes | Painel de FPS (Isolar) |
|---|---|---|---|---|
| **Luz** (sol, lua, interior, luzes pontuais, sombras, flare) | `ocean/light/DayNightCycle.ts` (hora → cores, sol, lua, luz hemisférica) | `light/`: `lightingSystem`, `exposureSystem`, `lensFlareSystem`, `lightBudgetSystem` | Gráficos (sombras, reflexo, flare) e Ambiente (hora e ciclo) | Luz: Sombras, Areia molhada, Luzes, Luz PBR, Flare |
| **Mar** (ondas, espuma, mergulho) | `ocean/sea/seaControl.ts` (altura e agitação: jogador **ou** sala; só o `seaClockSystem` escreve o resultado) | `sea/`: `seaClockSystem`, `underwaterSystem` | Ambiente (ondas, agitação, espuma, opacidade da água) e Gráficos (preset: qualidade da malha das ondas) | Mundo: Oceano, Ondas, Fundo do mar |
| **Céu e neblina** | `light/DayNightCycle` (base) → `ocean/sky/fogControl.ts` (único que escreve `uFogDensity`) | `sky/`: `skySystem` | Gráficos (nuvens só no painel de FPS) | Mundo: Céu |
| **Vento e clima** | `world/wind.ts` (simulação) e a sala, online (`net/weather.ts`) | `wind/`: `windSystem` | Ambiente (vento, rajadas) — online é do servidor | Partículas e efeitos: Vento (riscos), Respingos |
| **Navio e tripulação** | `core/state.ts` (`shipState`…) | `ship/`: `helmSystem`, `shipSystem`, `combatSystem`, `crewSystem`, `remoteShipsSystem` | Controles | Navios e vida |
| **Câmera** | `core/state.ts` (`cameraState`, `fpvView`) | `camera/`: `cameraSystem`, `cameraShakeSystem` | Controles | — |
| **Mundo** (terreno, peixes, telemetria) | `world/archipelago.ts` | `world/`: `terrainSystem`, `terrainNetSystem`, `entitiesSystem`, `telemetrySystem` | Ilhas | Mundo: terreno; Navios e vida: peixes |
| **Diagnóstico** | `core/debugProfiler.ts` (`DEBUG_FLAGS`) | `debug/`: `debugFlagsSystem` | — | tudo |

## Onde ficam os arquivos de cada assunto (`src/ocean/`)

- `light/`: `DayNightCycle`, `LensFlare`, `RimLighting`, `sunShadow`
- `sea/`: `OceanMesh`, `waterClarity`, `seaControl`, `TerrainHeightmap`, `shipLocal`
- `sky/`: `SkyDome`, `CloudPass`, `fogControl`
- `shaders/` (GLSL do mar, do céu e das ondas), `systems/<assunto>/` (um sistema por quadro) e `OceanScene.ts` (monta a cena e roda os sistemas) ficam como estavam.

## Ajustes → Gráficos, por assunto

**Desempenho** (preset, resolução, resolução dinâmica, FPS máximo, antialiasing e contador de FPS), **Mundo** (distância de renderização e detalhe das ilhas) e **Luz, reflexo e água** (sombras, reflexo da água, brilho solar e qualidade da malha das ondas). A hora do dia, as ondas, o vento e a câmera ficam em **Ambiente**.

## Regras

- **Um valor, um escritor.** Altura e agitação do mar: só o `seaClockSystem` escreve (o jogador e a sala pedem pelo `seaControl`). Neblina no shader: só o `fogControl`. Se for preciso mudar um valor de outro lugar, peça ao dono, não escreva direto.
- **A ordem dos sistemas não mudou** (`systems/index.ts`, `SCENE_SYSTEMS`); a pasta é só para achar o arquivo.
- **Uma chave do painel de FPS desliga uma coisa só** e ela de fato some (ou para de atualizar). Ao criar um efeito novo, ele ganha uma chave em `DEBUG_FLAGS` e entra no grupo certo do painel.
- **Sem nuvens, sem sombra de nuvem**: o ruído que escurece o mar só existe com `uClouds` ligado.
