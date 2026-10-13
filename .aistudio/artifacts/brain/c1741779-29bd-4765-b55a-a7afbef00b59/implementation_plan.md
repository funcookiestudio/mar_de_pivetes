# High-Fidelity Rendering: Dynamic Detail & Fog Controls

Enhance rendering quality and close-up detail for ocean and terrain meshes while preserving high FPS, and provide full settings controls to enable/disable or adjust distance fog.

## User Review & Critical Decisions

> [!IMPORTANT]
> The user confirmed increasing close-up detail with dynamic LOD and adding settings controls (toggle and density) for distance fog.

- **Confirmed Decisions**:
  1. Increase close-up mesh density for ocean (`gridSegments = 160`) and near terrain ring (`cellSize = 1.25m`), while retaining dynamic distance LOD so distant areas use fewer triangles and maintain high FPS.
  2. Add a Distance Fog toggle (`fogEnabled`) and density slider in the Settings modal and graphics configuration so users can disable or adjust the fog to their liking.

## 1. Overview & Core Concept

- **What It Does**: Upgrades visual fidelity near the camera/ship with denser geometry and sharper detail, while allowing players to turn off or adjust the distance fog in settings.
- **Key Value**: Delivers stunning crystal-clear vistas without distance restrictions, while keeping performance high via optimized dynamic LOD.

## 2. Technical Architecture & Data Strategy

```
┌─────────────────────────────────┐       ┌──────────────────────────────────┐
│   GraphicsSettings & UI Modal   │──────►│    OceanScene / Scene Fog Setup  │
│   - fogEnabled / fogDensity     │       │    - Applies / removes scene.fog │
└─────────────────────────────────┘       └──────────────────────────────────┘
                                                           │
                                                           ▼
┌─────────────────────────────────┐       ┌──────────────────────────────────┐
│        OceanMesh (Geometry)     │       │    TerrainChunkRing (LOD)        │
│  - Increased grid segments (160)│       │    - High-detail near ring (1.25m│
└─────────────────────────────────┘       └──────────────────────────────────┘
```

- **Changes**:
  1. **Graphics Settings (`src/core/graphicsSettings.ts`)**: Add `fogEnabled` (boolean, default false or true based on preference) and `fogDensity`.
  2. **Ocean Mesh (`src/ocean/OceanMesh.ts`)**: Increase default `gridSegments` from 128 to 160 for crisper close-up waves, preserving the cubic warp for distant sparser triangles.
  3. **Terrain LOD (`src/world/terrain/TerrainChunkRing.ts`)**: Fine-tune Ring 0 (`cellSize` 1.25m, `outerRadius` 140m) for ultra-sharp near terrain detail.
  4. **Fog Control (`src/ocean/OceanScene.ts` & `src/ocean/shaders/oceanShader.ts`)**: Respect `fogEnabled` in `scene.fog` and ocean fragment shader fog mixing.
  5. **Settings UI (`src/components/SettingsModal.tsx`)**: Add intuitive UI controls for Fog Toggle and Fog Density.

## 3. Verification Plan

- Run `compile_applet` and `lint_applet` to verify zero TypeScript or lint errors.
- Verify in preview that close-up ocean/terrain have high triangle detail and fog can be toggled on/off instantly from Settings.
