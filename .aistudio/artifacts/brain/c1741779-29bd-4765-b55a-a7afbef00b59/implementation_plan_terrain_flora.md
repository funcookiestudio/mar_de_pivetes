# Implementation Plan: Enhanced Terrain Complexity and Vegetation

## Objective
Enhance island terrain to include high peaks, deep valleys, and hidden lagoons. Implement sparse, beach-only palm tree placement.

## Proposed Changes

### 1. Terrain Complexity
- Update `/src/world/terrain/heightField.ts` to increase terrain FBM complexity (more octaves, varied amplitudes) based on local noise to create more dramatic elevation changes.
- Introduce a "lagoon" pass by lowering terrain in areas with specific FBM characteristics (e.g., lower frequency, specific elevation range near the coast).

### 2. Vegetation (Palm Trees)
- Create a new component `/src/world/flora/palmTree.ts` to define the low-poly palm tree mesh.
- Update `/src/world/archipelago.ts` to include a placement pass for palm trees.
- The placement logic will check for "beach" conditions: altitude near sea level, low slope, and proximity to ocean.

## Verification
- Run the app and explore several islands to verify the presence of peaks, valleys, and lagoons.
- Verify palm trees are positioned appropriately (only on sandy beaches, sparsely distributed).
