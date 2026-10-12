export type Battery = 'port' | 'both' | 'starboard';
export const ELEV_PRESETS = [5, 12, 25];
export const AZIMUTH_PRESETS = [-45, 0, 45];
export const CANNON_CTRL = { active: false, ammo: 0, charge: 1, battery: 'both' as Battery, elevDeg: 12, azimuthDeg: 0 };
