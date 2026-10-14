# Implementation Plan: Enhancing Light and Shadow

## Overview

The goal is to improve the atmospheric quality of the scene. The approach focuses on subtle, PBR-compliant enhancements to improve the ship's definition and the water's sense of depth and interaction with the environment.

## Proposed Changes

### 1. Ship Depth & Definition (Rim Lighting)
We will implement rim lighting for the ship by injecting a custom shader chunk into the `MeshStandardMaterial` using the `onBeforeCompile` hook. This approach avoids modifying the core `MeshStandardMaterial` class while allowing us to add a subtle rim light that reacts to the view direction and normal, improving the ship's silhouette against the ocean/sky.

*   **File to modify**: `src/ship/ship.ts`
*   **Method**: Update the `M` function (which creates the materials) to apply a shader injection that adds a rim light calculation to the `fragmentShader`.

### 2. Water Depth & Reflections
We will refine the `oceanFragmentShader` to increase the visual depth of the water.

*   **File to modify**: `src/ocean/shaders/oceanShader.ts`
*   **Adjustments**:
    *   Increase the contribution of the Fresnel term to enhance sky reflection.
    *   Refine the mix between deep and shallow water colors (`uDeep`, `uShal`) based on depth (`vN`) to make the color transition smoother and deeper.
    *   Subtly adjust the sunlight/moonlight specular highlights for better integration with the surface waves.

### 3. Interaction
We will look at blending the hull contact point slightly better.

*   **File to modify**: `src/ocean/shaders/oceanShader.ts`
*   **Adjustments**:
    *   At the hull contact foam, add a subtle dark rim or shadow contribution to anchor the ship in the water more firmly.
