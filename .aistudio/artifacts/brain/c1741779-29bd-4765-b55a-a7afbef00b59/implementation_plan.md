# Refined Maritime Shadow Pipeline: Sail & Hull Projection

This plan details the technical approach to refining the ship's shadow interactions with the ocean, specifically focusing on dynamic sail-based projections, soft penumbra blending, and selective structural self-shadowing.

## User Review & Critical Decisions

> [!IMPORTANT]
> Based on your feedback, the shadow refinement will implement:
> - **Dynamic Sail Shadows**: Real-time projection based on sail deformation states.
> - **Ocean Interaction**: Soft, wave-blended penumbra shadows for natural surface integration.
> - **Self-Shadowing Scope**: Targeted self-shadowing focusing on the hull and major masts/structures to maintain performance while improving depth.

- **Confirmed Decision 1**: Use the existing sail deformation logic to update shadow-casting meshes dynamically.
- **Confirmed Decision 2**: Adjust shadow map bias and soft filtering parameters to blend with ocean wave heights.
- **Confirmed Decision 3**: Optimize the shadow-casting hierarchy to include only primary hull/mast objects, excluding high-density rigging.

## 1. Overview & Core Concept

- **What It Does**: Enhances the realism of shadows cast by the ship and its sails onto the ocean surface, ensuring they follow sail deformations and blend naturally with wave geometry.
- **Key Value**: Provides a cohesive visual link between the ship, its sails, and the moving sea, preventing "floating" ship artifacts and increasing immersion during navigation.

## 2. Technical Architecture & Data Strategy

- **Dynamic Sail Shadows**:
  - The sail meshes currently deform in the vertex shader. To cast shadows based on this, we must either:
    1. Update the sail geometry data on the CPU if possible (expensive).
    2. Utilize a shadow-proxy mesh that replicates the deformation logic in a vertex shader (more efficient).
  - *Chosen Approach*: Update the sail shadow caster geometry in the `upd` loop of the `SailObject` to ensure shadow map synchronization, optimizing for frequency.
- **Wave-Blended Penumbras**:
  - Modify shadow map sampling in the ocean shader to incorporate wave height values (vN) from the vertex shader.
  - Apply `smoothstep` on shadow strength based on surface roughness and wave slope.
- **Selective Self-Shadowing**:
  - Traverse the ship's `Object3D` hierarchy and explicitly set `castShadow = true` on `hull`, `deck`, and `masts` ONLY. Explicitly set `castShadow = false` on small props, rigging, and ropes.

## 3. Implementation Steps

1.  **Refine Shadow Caster Hierarchy**: Iterate through the ship model components in `src/ship/ship.ts` (or the cannon/rig builders) and explicitly flag primary structures for shadow casting.
2.  **Synchronize Sail Shadow Geometry**: Update `src/ship/ship.ts`'s sail `upd` method to update the shadow caster geometry buffer whenever sail deformation parameters change.
3.  **Adjust Ocean Shader Shadow Sampling**: Update `src/ocean/shaders/oceanShader.ts` to modulate shadow intensity based on wave height and surface normals.
4.  **Tuning Shadow Bias**: Adjust directional light shadow camera biases to eliminate shadow acne on the water surface while retaining depth.
