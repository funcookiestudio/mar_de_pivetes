# Implementation Plan: Ship Damage Mechanics

## Overview
Implement ship damage mechanics triggered by grounding/impact with terrain.

## Planned Changes

### 1. Game State
- Modify `src/core/state.ts` to include `hp` in the `GAME` state object (e.g., `hp: 100`).

### 2. Grounding Physics Logic
- Modify `src/ship/physics/grounding.ts`:
    - Integrate damage calculation within `resolveGrounding` based on `impactSpeed`.
    - Access `GAME.hp` to reduce it upon significant impact.

## Implementation Steps

1.  Update `src/core/state.ts` to add `hp` to the `GAME` object.
2.  Update `src/ship/physics/grounding.ts` to:
    - Import `GAME` from `../../core/state`.
    - Apply damage to `GAME.hp` when `impactSpeed` exceeds a threshold.
3.  Compile and verify.
