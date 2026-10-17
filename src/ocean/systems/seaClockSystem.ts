import { SEAS } from '../../core/state';
import { setWaveHeading } from '../../world/ocean';
import { stepSwellHeading, windSeaFactor } from '../../world/wind';
import { sharedSeaTime, waveTime } from '../../net/seaClock';
import { DEFAULT_WAVE_PARAMS } from '../OceanMesh';
import type { SceneSystem } from './types';

/** Relógio do mar: avança o tempo das ondas e deixa altura e direção do mar seguirem o vento. */
export const seaClockSystem: SceneSystem = {
  name: 'seaClock',
  update(rt, frame) {
    const { dt } = frame;
    // Atualiza tempo de animação das ondas (conectado: o relógio da sala, igual para todos)
    const shared = sharedSeaTime();
    if (shared !== null) rt.uniforms.uT.value = waveTime(shared);
    else rt.uniforms.uT.value += dt;
    SEAS.wt = rt.uniforms.uT.value;

    // Altura: o controle do jogador é a base; o vento (com inércia) aumenta ou reduz
    rt.uniforms.uH.value = SEAS.userAmp * windSeaFactor();
    SEAS.amp = rt.uniforms.uH.value;
    SEAS.chop = rt.uniforms.uC.value;

    // Direção: as ondas giram devagar rumo à direção do vento (CPU e GPU usam o mesmo ângulo)
    SEAS.swellDir = stepSwellHeading(SEAS.swellDir, dt);
    setWaveHeading(SEAS.swellDir);
    const wa = rt.uniforms.uWa.value;
    for (let i = 0; i < wa.length; i++) {
      const base = DEFAULT_WAVE_PARAMS[i].angle + SEAS.swellDir;
      wa[i].x = Math.cos(base);
      wa[i].y = Math.sin(base);
    }
  },
};
