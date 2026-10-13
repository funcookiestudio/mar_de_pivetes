# Implementation Plan: Ship Health Bar Enhancements

## Overview
Enhance the circular ship health bar to provide better visual feedback based on hull integrity.

## Planned Changes

### 1. UI Styling
- Update `src/index.css` to add a subtle pulse animation for low-health warning.

### 2. Component Update (`src/components/WindCompassHUD.tsx`)
- Implement logic to select the appropriate color and animation based on the current `hullIntegrity`:
    - `> 30%`: Green (`#38ef7d`)
    - `15% - 30%`: Yellow (`#f59e0b`)
    - `< 15%`: Red (`#ff4d4d`) with pulse animation.

## Implementation Steps

1.  Add a `pulse` CSS animation in `src/index.css` (or utilize Tailwind's `animate-pulse`).
2.  Refactor `WindCompassHUD.tsx` to include a function that returns the stroke color and animation class based on the hull integrity value.
3.  Update the health bar `circle` element to apply these styles dynamically.
4.  Compile and verify.
