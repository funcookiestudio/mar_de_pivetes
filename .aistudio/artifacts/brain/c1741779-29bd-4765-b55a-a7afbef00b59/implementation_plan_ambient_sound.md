# Implementation Plan: Procedural Ambient Sound (Wind/Ocean)

## Objective
Implement procedural, dynamic ambient wind and ocean sounds that react to game conditions (wind speed, ocean intensity).

## Implementation Details

### 1. Audio Engine Enhancement (`src/core/audio.ts`)
*   **State Management**: Add `ambientEnabled: boolean` and `ambientVolume: number` to `AudioManager`.
*   **Procedural Loops**:
    *   Implement `startAmbient()`: Sets up `AudioContext` nodes (oscillators/noise buffers, gain, filters) for continuous wind and ocean sound loops.
    *   Implement `stopAmbient()`: Cleanly disconnects and nullifies audio nodes.
    *   Implement `updateAmbient(windSpeed: number, oceanIntensity: number)`: Dynamically updates frequency parameters (for filters and oscillators) and gain levels based on simulation parameters.
*   **External API**: Add `setAmbientVolume(vol: number)` and `toggleAmbient(enabled: boolean)`.

### 2. UI Updates (`src/components/SettingsModal.tsx`)
*   Add a new "Audio" tab in the `SettingsModal`.
*   Include a toggle switch for ambient sounds.
*   Include a volume slider for ambient sounds.

### 3. Integration (`src/App.tsx`)
*   Hook into the main component state to monitor `windSpeed` and `waveHeight` (as proxy for ocean intensity).
*   Use `useEffect` to trigger `Audio.updateAmbient(windSpeed, waveHeight)` whenever these values change.
*   Use `useEffect` to manage ambient audio playback (start/stop) based on the settings toggle.

## Feedback Requested
Does this approach align with your expectations for procedural ambient audio management?
