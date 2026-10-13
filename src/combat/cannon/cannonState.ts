export type Battery = 'port' | 'both' | 'starboard';
export const ELEV_PRESETS = [5, 12, 25];
export const ELEV_MIN = 0;
export const ELEV_MAX = 40;
export const AZ_LIMIT = 30;     // graus para cada lado (positivo = proa)
export const AZ_RATE = 25;      // °/s com o controle no máximo
export const ELEV_RATE = 20;    // °/s com o controle no máximo
export const SLEW_AZ = 60;      // °/s: giro máximo do cano
export const SLEW_ELEV = 45;    // °/s: elevação máxima do cano
export const AZIMUTH_PRESETS = [-45, 0, 45];
export const CANNON_CTRL = {
  active: false, ammo: 0, charge: 1, battery: 'both' as Battery,
  elevDeg: 12,      // elevação alvo (graus)
  azDeg: 0,         // azimute alvo (graus): positivo = proa, negativo = popa, nos DOIS bordos
  aimMode: false,   // câmera livre: analógico/WASD miram os canhões em vez de governar
  get azimuthDeg(): number { return this.azDeg; },
  set azimuthDeg(v: number) { this.azDeg = v; }
};
