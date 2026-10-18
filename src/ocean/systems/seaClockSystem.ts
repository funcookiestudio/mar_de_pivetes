import { SEAS } from '../../core/state';
import { followWaveHeading } from '../../world/ocean';
import { stepSwellHeading, windSeaFactor } from '../../world/wind';
import { sharedSeaTime, waveTime } from '../../net/seaClock';
import { syncWaveUniforms } from '../OceanMesh';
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
    // Na rede do toro (CPU e GPU leem as mesmas vagas): troca suave de vetor quando o mar gira; ver world/waveLattice.ts
    followWaveHeading(SEAS.swellDir, dt);
    syncWaveUniforms(rt.uniforms);
  },
};
